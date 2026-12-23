# Developer guide

This guide explains how GYMFlow is structured and how to extend it safely. It assumes you have read
[docs/SETUP.md](SETUP.md) and can run the application locally.

## Tech stack

| Layer | Technology |
| --- | --- |
| Client | React 19, TypeScript, Vite 8, React Router, react-hook-form, Recharts, Lucide icons |
| Shared domain code | TypeScript types, Zod 4 schemas, permissions, money/date helpers and membership rules |
| Server | Node.js, Express 5, TypeScript, Vite SSR build |
| Database | SQLite through better-sqlite3, WAL mode and foreign keys |
| Auth | bcryptjs password hashes, HttpOnly session cookie, per-request permission checks |
| Tests | Vitest |

The engine requirement is Node.js **22.12 or newer**.

## Local development

```powershell
npm install
npm run dev
```

`npm run dev` runs `npm run build` first, then starts `server-dist/index.mjs`. It serves the built React client and the
local API from the same Express process. It is not the Vite hot-module-reload server; after changing source files,
rebuild/restart and refresh the browser.

Useful commands:

| Command | Description |
| --- | --- |
| `npm run dev` | Build and run at `http://localhost:5173` |
| `npm run build` | Type-check, build client to `dist/` and server to `server-dist/` |
| `npm start` | Serve the existing build |
| `npm run preview` | Build, then serve |
| `npm run typecheck` | Check client and server/test TypeScript projects |
| `npm test` | Run Vitest |
| `npm run test:watch` | Watch mode |
| `npm run seed:demo` | Seed an empty local database |
| `npm run seed:demo:reset` | Delete and reseed the local database |

## Repository layout

```text
index.html                 Vite client entry and CSP meta tag
vite.config.mts            Client build, React plugin, shared alias, dev CSP helper
vite.server.config.mts     Server build to server-dist/index.mjs
vitest.config.mts          Test runner and shared alias
public/                    Static assets copied into the client build

src/
  main.tsx                 Client bootstrap
  App.tsx                  Auth boot, route table and providers
  components/              AppShell, feature drawers, dialogs and UI primitives
  context/                 Auth, theme, appearance and toast providers
  hooks/                   Async loading and debounce helpers
  lib/                     API bridge, formatting, charts, appearance and Zod config
  pages/                   One page component per module
  styles/                  Design tokens and layered CSS

server/
  index.ts                 Server entry, static hosting, seeding mode and browser launch
  api.ts                   RPC handlers, permissions, sessions, CSV and backup routes
  errors.ts                Typed application errors and safe public messages
  database/                Connection, migrations, seed data and SQL helpers
  services/                Business logic and SQL for every module
  demo.ts                  Optional demo-data generator

shared/
  types.ts                 Shared API/domain types
  schemas.ts               Zod input schemas
  permissions.ts           Permission definitions, role seeds and helpers
  dates.ts                 Date-only and timestamp helpers
  money.ts                 Paisa/BDT formatting helpers
  membership.ts            Membership period and renewal calculations
  constants.ts             Status and method labels
  api.ts                   Typed client API contract

tests/                     Vitest unit and database integration tests
docs/                      Setup, user and developer documentation
data/                      Local runtime database and backups (Git-ignored)
```

## Application architecture

```text
React client (built by Vite)
  App.tsx
    setup status → login/setup → permission-gated routes
    ThemeProvider for login/setup screens
    AppearanceProvider for signed-in screens
  src/lib/api.ts implements GymFlowApi over fetch
        │
        │  POST /api/rpc
        ▼
Express API (server/api.ts)
  session cookie
    → current user
    → permission check
    → Zod payload validation
    → service function
    → audit log where applicable
        │
        ▼
SQLite (server/database/connection.ts)
```

### Why there is a server

A browser cannot open the SQLite file directly, so the Node process exposes a small HTTP API on `127.0.0.1`. The React
client never accesses the database file. The API owns authentication, validation, permissions and transactional business
logic.

### Server entry

`server/index.ts` resolves:

- the project root;
- the port (`PORT`, default `5173`);
- the data directory (`GYMFLOW_DATA_DIR`, default `data/`);
- the database path (`GYMFLOW_DB_PATH`, default `data/gymflow.db`).

It can run in three modes:

1. Normal server mode — imports the old Electron database on Windows when applicable, opens the database, mounts
   `/api`, serves `dist/`, and listens on `127.0.0.1`.
2. `--seed-demo` — opens the database, runs the demo generator, prints a summary and exits.
3. `--seed-demo --force` — deletes the database file and its WAL/SHM companions first, then reseeds.

The server prints the browser URL and opens the default browser when `--open` is passed. `GYMFLOW_NO_OPEN=1` suppresses
the browser in automated or sandboxed environments.

## API protocol

All ordinary app calls use:

```http
POST /api/rpc
Content-Type: application/json
```

Request:

```json
{
  "channel": "members:list",
  "payload": { "q": "ayesha" }
}
```

Response:

```json
{
  "ok": true,
  "data": []
}
```

or:

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A human-readable message"
  }
}
```

`channel` maps to a handler registered in `server/api.ts`. Channels are grouped by domain:

- `auth:*`
- `members:*`
- `plans:*`
- `subscriptions:*`
- `payments:*`
- `attendance:*`
- `trainers:*`
- `staff:*`
- `expenses:*`
- `equipment:*`
- `reports:*`
- `settings:*`
- `users:*`
- `roles:*`
- `audit:*`

The full typed client contract is `shared/api.ts`. `src/lib/api.ts` adapts that contract to the local Web API and browser
features.

### Special HTTP routes

Three operations are not ordinary JSON RPC calls:

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/members/export-csv` | GET | Download the current filtered member list as CSV; filename is returned in `X-Filename` |
| `/api/settings/backup` | GET | Create a SQLite backup and send the `.db` file as an attachment |
| `/api/settings/restore` | POST | Accept raw `application/octet-stream` `.db` bytes and restore the database |

These routes enforce sessions and the same permissions as their corresponding UI actions.

## Authentication and permissions

- Passwords are hashed with bcryptjs.
- Successful setup/login creates a random session token stored in the server process's in-memory `sessions` map.
- The `gymflow_session` cookie is HttpOnly, SameSite=Strict, path `/`, with a 7-day lifetime. `secure` is false because
  the local server uses plain HTTP on localhost.
- Sessions do not survive a server restart. The Settings restore flow also clears all sessions.
- Every RPC re-loads the user and re-checks the required permission on the server. Client-side route hiding is not the
  security boundary.
- Public endpoints are setup status, setup, login, logout and current-user lookup.
- Roles are stored in SQLite with a JSON permission list. The Owner role has wildcard `*` access and is protected.
- The last active full-access account cannot be removed or deactivated.
- Security headers centered around `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy` are set at the
  server level.

Because the API is local-only, CSRF is mitigated by binding to localhost and using SameSite=Strict. Do not expose this
server directly to the public internet without adding TLS, a reverse proxy, stronger session/CSRF handling and deployment
hardening.

## Database

The schema is created and upgraded by versioned migrations in `server/database/migrations.ts`. Current migrations create:

- `roles`, `users`;
- `members` (including photo BLOB columns added in migration 2);
- `membership_plans`, `member_subscriptions`;
- `payments`, `payment_allocations`;
- `attendance`;
- `trainers`, `trainer_schedules`, `trainer_assignments`, `trainer_salary_payments`;
- `staff`, `salary_payments`;
- `expense_categories`, `expenses`;
- `equipment`, `equipment_maintenance`;
- `audit_logs`;
- `app_settings`;
- `counters`;
- `schema_migrations`.

Important data conventions:

- Money is stored as integer **paisa** (1 BDT = 100 paisa).
- Date-only values are `YYYY-MM-DD` strings; timestamps are ISO-8601 UTC strings.
- Subscriptions are separate from payments; `payment_allocations` joins a payment to one or more subscriptions.
- Plan values are snapshotted on `member_subscriptions` at sale time.
- Member photos are BLOBs with a MIME type.
- Foreign keys and WAL mode are enabled in `server/database/connection.ts`.

The database connection is opened once per server process and closed during shutdown. Services use better-sqlite3
transactions for multi-row operations. The demo generator wraps its entire seed in one outer transaction.

### Backups

Backup/restore code lives in `server/services/backup.service.ts`:

- backups use SQLite's backup API into `data/backups/`;
- restore validates the upload, creates a safety backup, replaces the live database and clears sessions;
- backup directory/path information is exposed only through permitted settings endpoints.

## Shared domain layer

`shared/` is used by both client and server.

- `permissions.ts`: permission keys, role descriptions, normalisation helpers.
- `schemas.ts`: Zod input schemas used by the server; several are reused by client forms.
- `dates.ts`: date-only conversions, range helpers, formatting.
- `money.ts`: paisa parsing/formatting.
- `membership.ts`: inclusive period calculation, renewal start date and status helpers.
- `types.ts`: view models and API payload types.
- `api.ts`: typed front-end contract for the bridge.

Keep business rules in shared helpers/services rather than duplicating them in page components.

## Business and data rules

- A 30-day membership starting 1 January ends 30 January inclusive.
- A member cannot have overlapping non-cancelled memberships.
- Renewals default to the day after the current membership ends.
- Suspension takes precedence over expiry.
- Cancelling a membership with unpaid dues is rejected.
- Sale + initial payment commit atomically.
- Payments and memberships use idempotency keys so retried submissions do not double-record.
- Payment allocations cannot exceed outstanding dues.
- Attendance is unique per member per day.
- Payroll and equipment maintenance create linked expense rows; those linked rows cannot be edited from the manual
  expense screen.
- Audit entries are written for important mutating actions.

These rules are enforced in the service layer and covered by tests.

## React client internals

### Boot and route structure

`src/App.tsx` calls setup status and then `auth.me()`:

- boot screen while checking session state;
- setup screen when no users exist;
- login screen when signed out;
- authenticated shell when signed in.

The authenticated route tree is wrapped in `AuthContext.Provider`, `AppearanceProvider` and the app error boundary.
Routes are gated by `PermissionGate`, but server-side checks remain authoritative.

The app uses `HashRouter`, so client routes look like `/#/members`. This avoids server-side route fallback complexity for
the local static build.

### Client API bridge

`src/lib/api.ts` implements the typed contract by sending `POST /api/rpc` with `credentials: 'same-origin'`. There is no
desktop bridge or `window.gymflow` object anymore.

Browser-only operations:

- member photo selection/resizing uses a file input and canvas, then sends base64 through RPC;
- CSV/backup downloads use the dedicated HTTP routes;
- restore uploads raw bytes to `/api/settings/restore`.

### Date range picker

Reports uses `src/components/ui/DateRangePicker.tsx`. It is a single-calendar range picker:

- first click chooses the start date;
- hover previews the range;
- second click chooses and applies the end date;
- clicking the same date twice selects one day;
- a reversed second click is normalised;
- the maximum span is 731 days (`daysBetween > 731` is rejected), matching the server's report limit.

The reports page keeps the shared `ReportRange`, applies presets into the same picker, and clears/activates the matching
preset chip when a custom range is chosen.

### Theme and personal appearance

There are two related providers:

1. `ThemeProvider` — used on boot, setup and login screens. It reads/writes the base theme key `gymflow.theme`.
2. `AppearanceProvider` — active only for authenticated users. It applies a per-user appearance preference from
   `localStorage` under `gymflow.appearance.<userId>`.

The appearance drawer opens from the **Appearance** item in the sidebar's System group, below Settings.

The per-user appearance includes:

- mode (`dark` / `light`);
- accent preset or custom accent;
- background tone (`data-bg`) or custom background color;
- background design (`data-design`).
- sidebar tone preset or custom sidebar color.

`src/lib/appearance.ts` contains the presets, storage normalisation, accent-derived CSS variables, and application/restore
helpers. Accent presets other than the baseline Lime are applied as inline CSS variables on the document root. The base
Lime accent uses the design tokens in `src/styles/tokens.css`.

Sidebar presets provide separate dark and light values. `applyAppearance` sets the sidebar background plus contrast-aware
sidebar text, muted, hover, active, border and avatar variables. Custom sidebar colors are checked for contrast
automatically. The supporting fallback values live in `src/styles/tokens.css`.

Custom page backgrounds are applied as inline `--bg` and `--bg-subtle` variables. Their backdrop text, secondary text,
borders and pattern line colors are computed automatically and applied as `--page-text`, `--page-text-2`,
`--page-text-3`, `--page-border` and `--bg-pattern-line`. Page headers, tabs, the top bar and back links use those page
variables; cards continue to use the normal theme variables.

When the authenticated provider unmounts (sign-out or navigation to the login branch), it removes per-user accents and
background attributes and restores the base theme. `useChartColors` reads the active appearance theme/accent so charts
follow the selected accent.

Appearance is intentionally browser-local. To make it account-synced later, add a server table/API, load it after login,
and keep this client storage as a fallback/cache.

### CSP-safe Zod

Zod 4 can probe `new Function` and compile some object validators with eval-based code generation. That conflicts with
the strict CSP in `index.html`.

- `src/lib/zod.ts` configures `z.config({ jitless: true })` and re-exports Zod.
- `vite.config.mts` aliases bare `zod` imports to that module for the client bundle.
- Client code should continue importing from `'zod'` (not a deep path) so the alias and jitless configuration apply.
- Server-side Zod can use the default JIT path; there is no browser CSP there.
- Do not add `'unsafe-eval'` to the CSP to silence dependency warnings.

See `tests/zod-csp.test.ts` for the regression check.

### Styling

CSS is split by purpose:

- `tokens.css` — dark/light variables, personal background tones and design variables;
- `base.css` — resets and base elements;
- `layout.css` — app shell, sidebar, topbar;
- `components.css` — reusable controls, drawers, dialogs, toasts and the appearance drawer;
- `pages.css` — page-specific layouts.

Prefer the existing tokens/variables rather than hard-coded colours so dark mode, light mode and custom accents stay
consistent.

## Demo data generator

`server/demo.ts` is optional and only runs through the seed commands. It:

- requires that members, subscriptions, payments, attendance, trainers, staff, expenses and equipment are empty;
- preserves an existing owner if users already exist, otherwise creates the demo Owner;
- adds Manager, Receptionist and Accountant demo users if their usernames do not already exist;
- creates 43 members, 42 subscriptions, 61 payments, 192 attendance records, 3 trainers, 6 trainer salary payments,
  3 staff, 6 equipment items and 27 expenses;
- backdates memberships/payments/attendance relative to the current date so dashboard charts and reports have useful
  history;
- writes the complete seed inside one transaction.

Because dates are relative to seed time, rerun `npm run seed:demo:reset` to refresh a demo dataset after time passes.

## Testing

```powershell
npm run typecheck
npm test
npm run build
```

The automated suite covers service/unit and database behavior:

- membership date math and lifecycle;
- sales, initial payments, dues and allocations;
- idempotency, renewals, suspension and cancellation;
- attendance and actual-cash reporting;
- persistence, backup and restore;
- member photos;
- users, roles and last-owner protection;
- staff/trainer payroll and maintenance expense linkage;
- appearance normalization and CSS-variable application;
- eval-free Zod validation.

There is currently no browser/E2E test suite. Browser UI changes should be checked manually after the build by running
the app and refreshing.

## Adding a feature

A typical module change involves:

1. Add/extend types in `shared/types.ts`.
2. Add input validation in `shared/schemas.ts`.
3. Implement business logic in a service under `server/services/`.
4. Register RPC handlers and permission checks in `server/api.ts`.
5. Add the typed method to `shared/api.ts`, then implement its fetch mapping in `src/lib/api.ts`.
6. Build the UI page/drawer using existing UI primitives.
7. Add a test for the service or rule, then run type-check, tests and build.

Keep sensitive/transactional logic out of React pages. If a client-only preference is added, decide explicitly whether it
belongs in localStorage (per browser) or SQLite (account-synced and included in backups).

## Git workflow

The repository is configured with:

```text
origin  https://github.com/Nijam26/Gym-App.git
```

The main branch is expected to be `main`. Typical workflow after cloning:

```powershell
git checkout main
git pull --ff-only
npm install
# make changes
npm run typecheck
npm test
npm run build
git status
git add -A
git commit -m "Describe the change"
git push -u origin main
```

Never commit:

- `data/` (database, backups, real member data);
- `node_modules/`;
- `dist/` or `server-dist/`;
- `.env` files or credentials.

The `.gitignore` intentionally excludes those paths. Demo data is regenerated locally with the seed commands.

### First push of an empty repository

If the GitHub repository has no commits and your local branch is still named `master`:

```powershell
git branch -M main
git push -u origin main
```

GitHub authentication is handled by Git Credential Manager, a personal access token, SSH keys or the GitHub CLI. Do not
paste tokens into project files.

## Security notes

- Keep the API bound to `127.0.0.1`; it is not intended to be a public web service.
- Do not commit real data or backups.
- Treat the local computer and the app's owner account as the security boundary.
- Do not add `'unsafe-eval'` to the CSP.
- Review any new dependency for eval/string-timer usage if it runs in the browser.
- Backups should be stored somewhere safe; they contain full member and financial data.
- The app has no license file yet; `package.json` currently marks it as private/UNLICENSED. Add an explicit license before
  distributing or accepting outside contributions.
