# GYMFlow

GYMFlow is a **local-first gym management web application** for memberships, payments, attendance, staff, expenses,
equipment and reports. It combines a React/Vite browser interface with a small Node.js + Express API and a SQLite
database that stays on your computer.

The GitHub repository contains the source code. GYMFlow is **not a hosted website** — run it locally with Node.js as
shown below.

> **Your data stays local.** The SQLite database, uploaded member photos, backups and generated build output are not
> committed to Git. The demo database is optional and is created with a command.

## Quick start

### Requirements

- Node.js **22.12 or newer**
- npm (included with Node.js)
- A modern browser (Chrome, Edge, Firefox or Safari)

### Run from a fresh clone

In PowerShell:

```powershell
git clone https://github.com/Nijam26/Gym-App.git
cd Gym-App
npm install
npm run seed:demo
npm run dev
```

`npm run dev` builds the React client and local API, starts the app at
[http://localhost:5173/](http://localhost:5173/), and opens your default browser.

If the browser does not open automatically, open `http://localhost:5173/` yourself.

**Keep the terminal window open while using GYMFlow.** Press `Ctrl+C` to stop it.

If you already have a local copy:

```powershell
cd "path\to\Gym App"
npm install
npm run dev
```

For step-by-step setup, port options, environment variables and troubleshooting, see
[docs/SETUP.md](docs/SETUP.md).

## Demo data

`npm run seed:demo` adds a realistic sample dataset to an empty database: 43 members (36 active, 2 suspended,
3 expired, 2 without a plan), memberships, partial and full payments, attendance history, trainers with salary
payments, staff with salary payments, expenses, equipment, maintenance records and audit history. It also creates the
plan set and these logins:

| Role | Username | Password | Best for |
| --- | --- | --- | --- |
| Owner | `owner` | `demo1234` | Full access, users, roles, backup and restore |
| Manager | `manager` | `demo1234` | Day-to-day operations and reports |
| Receptionist | `reception` | `demo1234` | Front-desk workflows |
| Accountant | `accounts` | `demo1234` | Payments, expenses and financial reports |

The Owner account is required to create other users and change roles. Each account is a real application user with
permission checks, not a cosmetic switcher.

Useful commands:

```powershell
# Add demo data to an empty database, preserving an existing owner account
npm run seed:demo

# Erase the current database and rebuild a fresh demo database
npm run seed:demo:reset
```

Stop the app before running either seeding command. **`seed:demo:reset` deletes the current local database.**

If you start with an empty database and skip the demo seed, the first launch shows the in-browser setup screen where
you create the gym and owner account. There is no hard-coded login until you create one.

## Features

| Area | What it does |
| --- | --- |
| Dashboard | Active members, today's attendance, actual cash collected today, outstanding dues, collected-vs-sold trend, membership growth, expiring memberships, recent payments and today's visits |
| Members | Registration, editing, generated member IDs, search by name / ID / phone / email, filters, pagination, photos, emergency contacts, notes, membership/payment/attendance history and CSV export |
| Membership plans | Editable durations, prices and registration fees; active/inactive plans; sale-time discounts |
| Memberships | Start, renew, suspend, resume and cancel; overlap protection; price snapshots; upcoming periods and history |
| Payments | Partial payments, installments, allocations across memberships, cash/card/bank/mobile methods, references, idempotent submissions and printable receipts |
| Attendance | Fast check-in/check-out, one visit per member per day, membership warnings and date-range history |
| Trainers | Profiles, weekly schedules, assigned members, monthly salary and trainer salary payments |
| Staff | Staff records, salary payments, duplicate-month protection and automatic linked expenses |
| Expenses | Categories, manual expenses, linked payroll/maintenance costs, filters and totals |
| Equipment | Asset registry, condition, purchase details, service intervals, maintenance history and linked expenses |
| Reports | Cash flow, collections, membership value sold, expenses, profit/loss, methods, categories, growth, expiries, dues and attendance |
| Reports date range | Single-calendar range picker with quick presets, month navigation, single-day selection and a two-year limit |
| Appearance | Open **Appearance** in the sidebar under **System** (below Settings) to choose dark/light mode, a preset or custom accent colour, a preset or custom page background, a background design and a sidebar colour. Saved per user in the browser. |
| Settings | Gym details, receipt prefix/footer, reminder window, users, roles/permissions, backup/restore and audit log |
| Security | First-run owner setup, bcrypt passwords, HttpOnly session cookies, permission checks in the API, Zod validation, audit logging, strict CSP and localhost-only binding |

The Reports date picker uses **one calendar** for both the From and To dates. Click a start date, then an end date;
hover to preview the range. Clicking the same date twice selects one day.

## Architecture

A browser cannot open a SQLite database file directly, so GYMFlow runs a small API on the same computer:

```text
Browser: React 19 + Vite build
  └─ fetch("/api/rpc")
        │
        ▼
Node.js: Express 5 API (server/)
  └─ session cookie → permission check → Zod validation → services
        │
        ▼
SQLite: data/gymflow.db (better-sqlite3, WAL mode, foreign keys, migrations)
```

- The API is the only code that touches SQLite.
- Every RPC checks the signed-in user's permissions on the server.
- The server listens only on `127.0.0.1`.
- No external network services, fonts or CDNs are required at runtime.
- The browser bundle uses a strict Content Security Policy without `'unsafe-eval'`. Zod runs in eval-free interpreter
  mode so form validation works under that policy.

See [docs/DEVELOPER.md](docs/DEVELOPER.md) for the detailed architecture, API protocol, database model and testing
strategy.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Build the client and server, serve at `http://localhost:5173`, and open the browser |
| `npm run build` | Type-check, build the React client into `dist/`, and build the server into `server-dist/` |
| `npm start` | Start the already-built app and open the browser |
| `npm run preview` | Build, then start the production build |
| `npm run typecheck` | Type-check client, server, shared code and tests |
| `npm test` | Run the Vitest suite |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run seed:demo` | Add demo data to an empty database |
| `npm run seed:demo:reset` | Delete the current database and create fresh demo data |

If port `5173` is already in use, stop the other process or choose another port:

```powershell
$env:PORT=5174
npm run dev
```

## Data and backups

The default database is:

```text
data/gymflow.db
```

The `data/` folder is created on first run and is ignored by Git. Runtime environment options:

| Variable | Purpose |
| --- | --- |
| `GYMFLOW_DATA_DIR` | Folder for the SQLite database and backups |
| `GYMFLOW_DB_PATH` | Exact path for the SQLite file |
| `GYMFLOW_NO_OPEN=1` | Do not open a browser automatically |

Backups are created from **Settings → Backup & restore**. The browser downloads a complete `.db` backup file. Restoring
asks for a `.db` backup, keeps a safety copy of the current database in `data/backups/`, restores the file, and requires
a fresh sign-in.

If an old GYMFlow Electron database exists at `%APPDATA%\GYMFlow\gymflow.db` and the new local database does not, the
server imports it on first launch.

Member photos are uploaded from the browser, resized there, stored as SQLite BLOBs and therefore included in database
backups.

## Project structure

```text
index.html                 Vite HTML entry and CSP policy
public/                    favicon and static assets
src/                       React client
  components/              reusable UI plus feature drawers and dialogs
  context/                 auth, theme, appearance and toast providers
  hooks/                   async loading and debounce helpers
  lib/                     API bridge, formatting, charts, appearance and Zod config
  pages/                   Dashboard, Members, Plans, Memberships, Attendance,
                           Payments, Trainers & Staff, Expenses, Equipment, Reports, Settings
  styles/                  tokens and layered CSS
server/                    Node/Express API and SQLite services
  database/                connection, migrations and seed helpers
  services/                business logic and SQL
  api.ts                   RPC endpoints, sessions, CSV/backup routes
  index.ts                 server entry, static hosting and browser launch
  demo.ts                  optional demo-data generator
shared/                    types, permissions, money/date logic, business rules, Zod schemas
tests/                     Vitest unit and database integration tests
docs/                      setup, user and developer guides
data/                      runtime database and backups (ignored by Git)
```

## Documentation

Start at [docs/README.md](docs/README.md):

- [Setup guide](docs/SETUP.md) — install, first run, demo data, data folder, environment options, troubleshooting
- [User guide](docs/USER_GUIDE.md) — every screen, workflow, permissions, reports, appearance and backups
- [Developer guide](docs/DEVELOPER.md) — architecture, API, database, shared rules, testing, CSP and Git workflow

The original planning document is [Gym App Planning.pdf](Gym%20App%20Planning.pdf).

## Testing

```powershell
npm run typecheck
npm test
npm run build
```

The 40 tests cover membership date math and lifecycle, sales with partial payments, payment allocation and due limits,
idempotency, renewals, suspension/cancellation, attendance, actual-cash reporting, persistence, backup/restore, member
photos, users/roles, last-owner protection, staff and trainer salary linkage, maintenance expenses, personal appearance
preferences and CSP-safe Zod validation.

## Known limitations and roadmap

This version is intentionally single-computer and local-first. Not included yet:

- refund/adjustment UI (payments are append-only and never deleted);
- QR-code attendance;
- SMS/WhatsApp/email reminders;
- trainer appointments and commission tracking;
- multi-branch support and central synchronization;
- member self-service portal and online payments;
- server-side synchronization of appearance preferences across browsers.

For multiple reception computers, use a central API server instead of sharing the SQLite file over a network. The local
API is designed for `127.0.0.1` and is not hardened as a public internet service.

## Repository

GitHub: <https://github.com/Nijam26/Gym-App>

The database and build output are excluded from the repository. After cloning, run `npm install` and either
`npm run seed:demo` for the sample dataset or `npm run dev` to start with the first-run setup screen.
