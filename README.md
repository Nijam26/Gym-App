# GYMFlow

GYMFlow is an offline-first gym management desktop application built from the specification in
[`Gym App Planning.pdf`](Gym%20App%20Planning.pdf). It is designed for a **single gym on one Windows PC**, with the
database and all business logic running locally through Electron and SQLite.

There are no demo accounts and no hard-coded production statistics. The first launch walks through setup, creates the
owner account, and optionally adds four editable starter plans.

## What is included

| Area | Implemented |
| --- | --- |
| Dashboard | Active members, today's attendance, today's actual cash collection, outstanding dues, collected-vs-sold trend, membership growth, upcoming expiries, recent payments and today's attendance — all from SQLite queries |
| Members | Registration, editing, member ID generation, search by name / ID / phone / email, status and sort filters, pagination, CSV export, profile photo, emergency contact, notes, and member history |
| Membership plans | Monthly, quarterly, half-yearly, annual and custom-day durations; prices; registration fees; active/inactive plans; sale-time discounts |
| Subscriptions | Start, renew, suspend, resume and cancel; overlapping-date protection; price snapshots; separate upcoming periods; complete history |
| Payments | Partial payments, installments, outstanding dues, multiple allocation support in the data model, cash/card/bank/mobile methods, references, idempotent submissions, printable receipts |
| Attendance | Fast member lookup, check-in, optional check-out, one visit per member per day, validity warnings for expired/suspended/upcoming/no-plan members, date-range history |
| Trainers | Profiles, weekly schedules, assigned members, member unassignment |
| Staff | Staff records, monthly salary payments, duplicate-month protection, automatic salary expense |
| Expenses | Categories with activate/deactivate, manual expenses, linked salary and equipment-maintenance expenses, filters, totals |
| Equipment | Asset registry, condition, purchase details, maintenance interval, service history, automatic maintenance expense |
| Reports | Cash flow, collections, membership value sold, expenses, profit/loss (net cash flow), payment-method and expense-category breakdowns, membership growth, upcoming expiries, outstanding dues, attendance — over selectable date ranges and presets |
| Settings | Gym information, receipt prefix/footer, expiry reminder window, user accounts, roles and permissions, database backup, restore with safety copy, audit log |
| Auth & security | First-run owner setup, bcrypt password hashing, session-aware role permissions enforced in the main process, Zod validation on every IPC input, CSP, navigation restrictions, context isolation with renderer sandboxing |

The visual language follows the blueprint: charcoal surfaces, restrained lime accent, Inter typography, Lucide icons,
flat surfaces, consistent cards, tables, drawers and empty/loading/error states. Dark is the default; a light theme is
available from the top bar and is remembered per installation.

## Architecture

```text
React renderer (src/renderer)
  React Router · React Hook Form + Zod · Recharts · CSS
            │
            │  window.gymflow (typed, restricted methods only)
            ▼
Electron preload (src/preload/index.ts)
  contextBridge · no Node.js or raw IPC exposed
            │
            ▼
Electron main process (src/main)
  IPC handlers → Zod validation → permission check → services → better-sqlite3
            │
            ▼
gymflow.db (WAL mode, foreign keys, migrations, backup API)
```

- `src/shared` holds domain types, permissions, money/date helpers, membership calculation rules and Zod request
  schemas shared by main and renderer.
- `src/main/database` owns the connection, versioned migrations, seeding of default roles/categories/settings and the
  audit helper.
- `src/main/services` contains the business logic and SQL. Renderer components never calculate money outcomes or
  access SQLite directly.
- The main process keeps the current session in memory; the renderer only receives a plain user object and calls
  allow-listed preload methods.

### Data model highlights

- Memberships and payments are normalized and separated. A payment is linked to one or more membership allocations.
- Money is stored as integer **paisa**; the UI displays BDT with the `৳` symbol.
- Business dates are `YYYY-MM-DD`; timestamps are ISO 8601 UTC.
- Plan price, registration fee, discount and total payable are snapshotted at sale time. Later plan edits do not
  rewrite history.
- Subscription effective status is derived, not faked: `cancelled` → `suspended` → `upcoming` → `expired` → `active`.
  Suspension deliberately takes precedence over expiry.
- Member lifecycle is derived from their subscriptions and is never stored as a stale column.
- Member photos are resized in the main process and stored as BLOBs in the database, so database backups include them.
- Payment submissions and membership sales with an initial payment use idempotency keys and database transactions.
- Payroll and equipment maintenance create matching `expenses` rows in the same transaction, labeled with a link to
  their source so the same cost cannot be edited or deleted in two places.

### Membership rules implemented

- A 30-day plan starting on 1 January covers 1–30 January inclusive. Duration and start date decide the end date.
- A member cannot hold overlapping non-cancelled memberships. Renewals default to the day after the current period.
- Memberships with outstanding dues cannot be cancelled. Dues can be settled first; history is kept afterwards.
- A suspended membership cannot be treated as expired, even after its original end date.
- Initial payments and membership sales commit atomically: if payment creation fails, the membership is not created.
- Only **cash actually received** counts toward today's collection. The value sold is tracked separately in reports.
- Check-in is allowed once per member per day. Expired/suspended/upcoming/no-plan members can still be checked in with
  a clear warning; the warning is also returned by the API.

## Getting started

The prebuilt app does not need Node or pnpm — run `release\win-unpacked\GYMFlow.exe`.

For development you need:

- Node.js 22.12 or newer (the bundled runtime here was Node 24)
- pnpm 10/11 (or use `npm run …`, which works with the installed npm)
- Windows for the NSIS installer build

If `pnpm` is not recognised in PowerShell, install it once with:

```powershell
npm install -g pnpm
```

Then close and reopen PowerShell. The dependency tree is already installed in this workspace, so `npm run dev`,
`npm run build` and `npm run package` also work directly with npm.

```powershell
pnpm install
pnpm dev          # start Electron with the Vite renderer
pnpm build        # type-check and build main, preload and renderer
pnpm start        # run the built app
```

If a native dependency was skipped by pnpm's build approval policy, run `pnpm approve-builds` once or reinstall with
`pnpm install`. The repository's `pnpm-workspace.yaml` already allows the build scripts needed by Electron,
better-sqlite3, esbuild and electron-winstaller.

### First run

1. Enter the gym name, owner name, username and a password.
2. Leave “Start with four editable membership plans” enabled to get starter monthly, 3-month, 6-month and annual plans,
   or disable it and build plans from scratch.
3. Sign in. From there, add a member, open their profile and use **Start membership**.

The first-run flow creates the Owner role's account. There is no built-in default password.

## Data, backup and restore

On a normal installed copy the database lives under Electron's user-data folder, typically:

```text
%APPDATA%\GYMFlow\gymflow.db
```

The app writes WAL files next to the database. The **Settings → Backup & restore** page shows the live path and size.
Backups are complete SQLite copies created through better-sqlite3's backup API. Restoring validates the file,
keeps a safety copy of the current database in the `backups` folder, replaces the live database, then requires a fresh
sign-in.

Environment overrides useful for testing or advanced deployments:

| Variable | Purpose |
| --- | --- |
| `GYMFLOW_DATA_DIR` | Override Electron's user-data directory |
| `GYMFLOW_DB_PATH` | Override the SQLite file path |

## Security notes

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` for the renderer.
- Preload exposes a narrow typed API; it does not expose `ipcRenderer`, Node modules or filesystem access.
- Every business IPC channel checks the sign-in session and the required permission. Permissions are re-read from the
  database on each call, so role changes take effect without a restart.
- All request payloads are parsed with Zod in the main process.
- A Content-Security-Policy is set in `index.html`; new windows are denied and navigation is restricted.
- Payments and allocations use database transactions, idempotency keys and due-amount checks.
- Deactivation of the last active full-access account and self-deactivation are blocked.
- Passwords are hashed with bcrypt. No password is written to audit details.

## Testing

```powershell
pnpm test
pnpm typecheck
pnpm build
```

The Vitest suite covers:

- membership date math, lifecycle states, renewal dates, discounts, balances and money parsing;
- sales with initial payments, retries/idempotency, overlapping memberships, renewals, allocation across memberships,
  due limits, suspension/resume/cancel and price snapshots;
- attendance duplicate protection, check-out and expired-member warnings;
- actual-cash versus value-sold reporting;
- database persistence across restarts;
- member photos, permissions, role/user management, last-owner protection;
- expense, payroll and equipment-maintenance linkage;
- database backup and restore.

An end-to-end script is included for a real desktop session:

```powershell
pnpm test:e2e
```

It launches the built Electron app with an isolated data directory under `.e2e/` and walks through setup, a member,
membership with a partial payment, receipt, attendance, expense, equipment maintenance, trainer assignment, salary,
reports, users/roles, sign-out and an app restart. In a restricted CI/sandbox that cannot start Electron's own sandbox,
set `GYMFLOW_E2E_NO_SANDBOX=1` for that test run only.

## Packaging

```powershell
pnpm package      # Windows NSIS installer in release/
pnpm package:dir  # unpacked app directory for inspection
```

The Electron Builder configuration includes the app icon (`build/icon.ico`), NSIS options, and unpacks
better-sqlite3's native binary from the ASAR. The app's icon is generated by `scripts/make-icon.py`.

## Scope and deferred items

This version deliberately chooses the blueprint's **single-computer, local-first** architecture. It does not attempt
multi-computer sharing, a member mobile app or an online payment gateway. The following blueprint items are left for a
later phase:

- payment refund / adjustment UI (payments themselves are append-only and never deleted);
- QR-code attendance;
- SMS/WhatsApp reminders and email notifications;
- trainer appointments and optional trainer commissions;
- multi-branch support and a central synchronization API;
- member self-service portal and online payments.

If the gym later needs multiple reception computers sharing data, add a central API server instead of sharing the
SQLite file over a network.
