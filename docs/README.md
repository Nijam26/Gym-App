# GYMFlow documentation

This folder contains the guides for running, using and extending GYMFlow.

| Guide | Use it for |
| --- | --- |
| [Setup guide](SETUP.md) | Installing from GitHub, running the app, demo data, data location, environment variables and troubleshooting |
| [User guide](USER_GUIDE.md) | Walking through the dashboard, members, memberships, payments, attendance, reports, appearance, backups and administration |
| [Developer guide](DEVELOPER.md) | Architecture, API protocol, database model, business rules, testing, CSP configuration and Git workflow |

## Start here

If you are opening the project for the first time, follow these steps:

```powershell
git clone https://github.com/Nijam26/Gym-App.git
cd Gym-App
npm install
npm run seed:demo
npm run dev
```

Then open <http://localhost:5173/> and sign in with `owner` / `demo1234`.

The [main README](../README.md) is the project overview. The guides above go into more detail. The original planning
document is [Gym App Planning.pdf](../Gym%20App%20Planning.pdf).

## Important about data

GYMFlow is local-first. The SQLite database (`data/gymflow.db`), backups, member photos and generated build files are
not part of this repository. The demo database is created locally with `npm run seed:demo`; to create a fresh demo
database that replaces the current one, use `npm run seed:demo:reset` (this erases the current local database).
