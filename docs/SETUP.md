# Setup guide

This guide covers installing GYMFlow from GitHub, running it, creating demo data and fixing common local setup problems.
For a quick overview, see the [main README](../README.md).

## Requirements

| Requirement | Notes |
| --- | --- |
| Node.js 22.12 or newer | Node.js 22 LTS or newer is recommended. Check with `node --version`. |
| npm | Included with Node.js. Check with `npm --version`. |
| Modern browser | Chrome, Edge, Firefox or Safari. |
| Windows, macOS or Linux | Scripts are npm based and work on all three. Browser auto-open uses the platform default. |

GYMFlow is an npm project. Do not use `pnpm`, `yarn` or the old Electron commands.

## Get the project

On a new computer, clone the repository:

```powershell
git clone https://github.com/Nijam26/Gym-App.git
cd Gym-App
npm install
```

On an existing local copy:

```powershell
cd "path\to\Gym App"
npm install
```

`npm install` downloads the JavaScript dependencies and installs the SQLite native module. It only needs to be run after
cloning the project or when dependencies change.

## Start the app

With demo data:

```powershell
npm run seed:demo
npm run dev
```

Without demo data:

```powershell
npm run dev
```

`npm run dev` does three things in sequence:

1. Type-checks and builds the React client into `dist/`.
2. Builds the local server into `server-dist/`.
3. Starts the server at `http://localhost:5173/` and opens the browser.

If the browser does not open, visit <http://localhost:5173/> manually.

Keep the terminal window open while using GYMFlow. Press `Ctrl+C` to stop the server.

### This is not a hot-reload development server

The default `dev` command builds a production-style bundle and serves it from the local Node server. Unlike a
traditional Vite development server, editing source files does not live-reload the open page. After changing source
code, stop the server, rerun `npm run dev`, and hard-refresh the browser.

## Demo data and first-run setup

The repository does not include a database. The database is created locally.

### Demo database

`npm run seed:demo` creates the sample dataset on an empty database:

- 43 members: 36 active, 2 suspended, 3 expired and 2 without a plan;
- 42 memberships including an upcoming renewal;
- 61 payments with partial and full payment examples;
- 192 attendance records across recent weeks;
- 3 trainers with monthly salaries, 3 staff members, 6 equipment items and 27 expenses including trainer and staff
  salary payments;
- the four starter plans plus Student Monthly and Day Pass;
- audit history and the sample user accounts.

Demo logins:

| Role | Username | Password |
| --- | --- | --- |
| Owner | `owner` | `demo1234` |
| Manager | `manager` | `demo1234` |
| Receptionist | `reception` | `demo1234` |
| Accountant | `accounts` | `demo1234` |

The Owner role is required for user management, roles, backup and restore.

### Resetting demo data

```powershell
npm run seed:demo:reset
```

This deletes the current local database and creates a fresh demo database. **It erases current members, payments and
other business records.** Stop the app before running it. Backups in `data/backups/` are not deleted automatically.

`npm run seed:demo` will not add data to a database that already has business records. It can preserve an existing owner
account when the database only has users/plans and no business data.

### Fresh database without demo data

If `data/gymflow.db` does not exist and no old Electron database is imported, the first browser launch shows a setup
screen. You choose the gym name, owner full name, username and password there. You can enable the four starter plans.

There is no built-in login on a brand-new database until that setup is completed.

## Where the data lives

The default database path is:

```text
data/gymflow.db
```

It is created automatically. Backups created from the Settings page go to `data/backups/`.

The whole `data/` folder is excluded by `.gitignore`. It contains real member and financial information. Do not force-add
it to Git.

### Optional environment variables

Set these in the same terminal before running the app:

```powershell
$env:GYMFLOW_DATA_DIR = "D:\Gym Data"
$env:PORT = "5174"
npm run dev
```

| Variable | Effect |
| --- | --- |
| `GYMFLOW_DATA_DIR` | Stores the SQLite database and backups in this folder |
| `GYMFLOW_DB_PATH` | Uses an exact SQLite file path instead of the default |
| `PORT` | Changes the server port (default `5173`) |
| `GYMFLOW_NO_OPEN=1` | Starts the server without opening a browser |

These variables apply to the current terminal session. Open a new terminal to use the defaults again.

### Old Electron data

If `%APPDATA%\GYMFlow\gymflow.db` exists on Windows and the new `data/gymflow.db` does not exist, the server imports the
old desktop database on first launch. If the new database already exists, no import is attempted. The old database file
is left in place.

## Backups, moving and restoring

- **Backup:** open **Settings → Backup & restore** while signed in as an Owner (or another role with backup permission).
  The browser downloads a `.db` file, and a server-side copy is also stored in `data/backups/`.
- **Restore:** choose a `.db` backup from the same Settings page. The current database is copied into `data/backups/`
  first, then replaced. Everyone must sign in again.
- **Move the app to another computer:** install GYMFlow on the new computer, then either restore a downloaded backup or
  copy the whole `data/` folder while the app is stopped. Do not copy `node_modules`; run `npm install` on the new
  computer.
- **Move within the same computer:** copy `data/` while the server is stopped, or use `GYMFLOW_DATA_DIR`.

The backup contains member records, photos, payments, attendance, plans, staff, expenses, equipment, users, roles,
settings and the audit log. It does not contain per-browser appearance preferences.

## Other commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Build and start the app, then open the browser |
| `npm run build` | Type-check and build the client and server without starting it |
| `npm start` | Start the already-built app; run `npm run build` first |
| `npm run preview` | Build, then start |
| `npm run typecheck` | Type-check client, server, shared code and tests |
| `npm test` | Run the test suite |
| `npm run test:watch` | Run tests in watch mode |
| `npm run seed:demo` | Add demo data to an empty database |
| `npm run seed:demo:reset` | Erase the current local database and create fresh demo data |

## Common problems

### `npm` is not recognized

Install Node.js 22.12 or newer from <https://nodejs.org/>, close the terminal, reopen it and check:

```powershell
node --version
npm --version
```

If `node` works but `npm` does not, repair or reinstall Node.js.

### The browser says `localhost` refused to connect

- Make sure `npm run dev` is still running in the terminal.
- Keep the terminal open. Closing it stops the server.
- Check the printed URL. If you set `PORT`, use that port instead of `5173`.
- Restart the app if the server stopped or the terminal was closed.

Opening `http://localhost:5173/` without starting the server will always fail.

### Port 5173 is already in use

Stop the other process, or choose another port in the same terminal:

```powershell
$env:PORT = "5174"
npm run dev
```

The correct address is printed by the server. Do not open the old port.

### `npm start` says no production build was found

`npm start` serves an existing build. Run `npm run build` first, or simply use `npm run dev`, which builds automatically.

### The page is blank or an old UI is showing

1. Stop the server and rerun `npm run dev`.
2. Hard-refresh with `Ctrl+F5` (or `Cmd+Shift+R` on macOS).
3. If the browser still shows old code, clear the site cache for `localhost`.

### A Content Security Policy warning appears

The browser bundle does not use `eval`, `new Function` or unsafe string timers. Zod runs in eval-free interpreter mode
and the CSP retains `script-src 'self'`. If an old warning appears in Chrome/Edge DevTools:

1. Restart the app and hard-refresh.
2. Clear old entries from the browser's Issues panel.
3. Check whether a browser extension is injecting scripts and causing its own CSP report.

Do not add `'unsafe-eval'` to fix a stale warning.

### `better-sqlite3` fails to install or load

- Use a supported Node.js version (22.12 or newer) and npm.
- Delete `node_modules` and run `npm install` again.
- Try `npm rebuild better-sqlite3`.
- On Windows, if no prebuilt binary is available for your Node version, install Node.js 22 LTS. Building from source may
  require the Visual Studio Build Tools.
- Do not mix pnpm-installed `node_modules` with npm commands.

### The app signs me out after a restart

Sessions are held in the local server's memory. Restarting the server signs everyone out. This is expected; sign in
again. Sign-in sessions are separate from the local database.

### The demo login does not work

- A fresh clone has no demo users. Run `npm run seed:demo` first.
- If the database was used before, the Owner account may have a different password. Use the credentials created in
  setup, reset demo data with `npm run seed:demo:reset` (erases current data), or create another user from an owner
  account.

### Data appears locked or cannot be deleted

Stop the server first (`Ctrl+C`) before copying or removing the `data/` folder. Close any other terminal running
GYMFlow.
