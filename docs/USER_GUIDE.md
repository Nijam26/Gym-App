# User guide

This guide walks through the screens and everyday workflows in GYMFlow.

## Sign in

After running `npm run seed:demo`, use:

| Role | Username | Password |
| --- | --- | --- |
| Owner | `owner` | `demo1234` |
| Manager | `manager` | `demo1234` |
| Receptionist | `reception` | `demo1234` |
| Accountant | `accounts` | `demo1234` |

The Owner role has full access. Other roles see a reduced menu and fewer action buttons based on their permissions.

Sign-in sessions are kept in the local server's memory. Restarting the server signs everyone out; this is expected.

On a brand-new database with no users, the first launch shows the setup screen instead of the login screen.

## App layout

### Sidebar

The left sidebar contains the screens your role can access:

- Overview
- Members
- Attendance
- Memberships
- Plans
- Payments
- Trainers & staff
- Expenses
- Equipment
- Reports
- Settings — only for roles with administration permissions
- Appearance — in the **System** group below Settings, available to every signed-in user

The bottom of the sidebar shows the signed-in user and the sign-out button. On narrow windows the sidebar becomes a
slide-out menu; open it from the menu button in the top bar and close it by clicking outside, pressing `Esc`, or using
the close button.

### Top bar

From left to right the top bar contains the page menu on narrow windows, the current date, and on the right:

- the **Local data** indicator;
- a quick dark/light mode button;
- the user avatar.

## Appearance

Click **Appearance** in the sidebar's **System** group, below Settings, to open a personal appearance drawer.

### Mode

Choose **Dark** or **Light**. The quick sun/moon button in the top bar also switches the mode.

### Accent colour

Choose Lime, Emerald, Sky, Violet, Rose, Amber or Teal, or use the custom colour picker. The accent is used for buttons,
selected controls, links, focus rings and charts.

### Background

Choose a page background tone: Classic, Ocean, Forest, Sand or Plum. You can also use **Pick a custom background color**
to choose any color. Top bar, page headings, tabs and back links automatically adjust their text contrast for the
backdrop; cards keep their own readable theme.

### Background design

Choose Solid, Soft glow, Grid or Dots. The selected pattern appears in the page backdrop and across the top bar.

### Sidebar color

Choose Classic, Ocean, Forest, Sand, Plum or a custom color. Preset sidebar colors adapt to Dark/Light mode; a custom
color stays the same in both modes. Text, icons, hover states and borders adjust automatically for contrast.

### Saving and resetting

Changes apply immediately. Click **Reset** to return to the default look, or **Done** to close the drawer.

Appearance is personal per user account **on that browser**. If two people use the same computer and browser with
different logins, each keeps their own look. Preferences are not stored in SQLite, so they are not included in database
backups and do not sync to another browser or computer.

## Overview (dashboard)

The dashboard is available to users with dashboard permission. It shows:

- active members;
- today's attendance and how many members are currently checked in;
- today's actual cash collected and the number of payments;
- outstanding dues and the number of members with dues;
- memberships expiring within the configured reminder window;
- a collected-vs-sold revenue trend;
- monthly membership growth;
- upcoming expiries;
- recent payments;
- today's attendance.

Only money actually received is counted in collections. The membership value sold is reported separately.

## Members

The Members page supports:

- search by name, member ID, phone and email;
- status and sorting filters;
- pagination;
- CSV export of the current member list/filter;
- creating and editing members;
- opening a member profile.

Members receive an automatically generated member ID such as `M-0001`.

A member profile contains the current membership, membership actions, payment history, membership history, contact and
emergency details, and attendance history. From the profile — depending on permissions — you can edit the member, upload
or remove a profile photo, start or renew a membership, collect an outstanding payment, suspend or resume a membership,
or cancel a membership.

Profile photos are resized in the browser before being stored in SQLite. They are included in database backups.

## Plans

Create and edit membership plans with:

- plan name and optional description;
- duration in days;
- price in BDT;
- registration fee;
- active or inactive status.

The starter set is Monthly, 3 Months, 6 Months and Annual. The demo seed also adds Student Monthly and Day Pass.

Changing a plan does not rewrite existing memberships. Price, registration fee, discount and total payable are copied
onto each membership when it is sold.

## Memberships

The Memberships page lists membership records with status tabs and filters. From here — and from member profiles — you
can:

- sell a membership with a chosen plan, start date, optional discount and initial payment;
- renew an existing member with a new period;
- suspend a membership with a reason;
- resume a suspended membership;
- cancel a membership with a reason.

Important rules:

- A member cannot hold overlapping non-cancelled memberships.
- Renewals default to the day after the current period ends.
- Suspension takes precedence over expiry.
- A membership with outstanding dues cannot be cancelled.
- Suspended members are not shown as expired.

## Payments

The Payments page lists receipts with search and filters. **Collect payment** records a payment against a member and
allocates it to one or more outstanding memberships.

Supported methods are cash, card, bank and mobile financial services. The payment form accepts an optional reference
number and notes. Receipt numbers follow the prefix configured in Settings.

Payments cannot be deleted. They are append-only records intended for auditability. Every payment and allocation is
validated so that the amount does not exceed the outstanding dues.

## Attendance

The Attendance page supports fast member lookup, check-in, check-out and history filters.

- A member can check in once per day.
- Expired, suspended or no-plan members can still be checked in, but the app shows a clear warning.
- Check-out records the leaving time; an open check-in is shown as currently inside.
- History can be filtered by date range and member search.
- The dashboard shows today's visits and currently checked-in members.

## Trainers & staff

The **Trainers & staff** page contains trainer and staff management.

### Trainers

Maintain trainer profiles with contact details, specialization, monthly salary, hire date and status. Add weekly
schedule slots and assign members to trainers. Members can be unassigned from a trainer.

Use **Pay salary** on an active trainer card to record a monthly salary payment. Trainer salary payments appear in the
**Trainer salary payments** card under the Trainers tab, create linked **Trainer Salaries** expenses, and cannot be
duplicated for the same trainer and month.

### Staff

Maintain staff records with position, contact details, salary and hire date. Pay a salary for a selected month and
record the payment method. Salary payments create linked expense records automatically.

The same staff/month combination cannot be paid twice. Trainer salary payments follow the same rule.

## Expenses

Record manual operating expenses against active categories and filter them by date and category.

Some expenses are created automatically by the app:

- staff and trainer salary payments create linked salary expenses;
- equipment maintenance records create linked maintenance expenses.

Linked expenses cannot be edited or deleted directly in the expense screen. Change the salary or maintenance record at
its source instead. Manual expenses can be edited or deleted.

## Equipment

Maintain the equipment registry:

- name, category, brand and serial number;
- purchase date and cost;
- condition: new, good, fair, needs repair or out of service;
- location;
- maintenance interval in days;
- notes.

Adding a maintenance record stores the service date, description, cost and person who performed it. It updates the last
and next maintenance dates, creates a linked expense when a cost is entered, and makes equipment due/overdue visible in
the list.

## Reports

Reports are available to roles with report permission. The tabs are:

- Overview
- Collections
- Expenses
- Outstanding dues
- Upcoming expiries
- Attendance

The date range applies to all report tabs.

### Choosing a date range

Use the **Date range** button. It shows the current range, for example:

`01 Dec 2026 – 31 Dec 2026`

Clicking it opens **one calendar**:

1. Use the left/right arrows to move between months.
2. Click a start date.
3. Hover to preview the range.
4. Click an end date. The range is applied and the report refreshes.
5. To select a single day, click that date, then click it again.
6. If the second clicked date is before the first, the earlier date becomes the start automatically.

A range longer than two years is rejected with a message. The quick presets **This month**, **Last month**,
**Last 30 days** and **This year** update the same date picker. Any custom range that matches a preset highlights the
preset; otherwise the preset selection is cleared.

## Settings and administration

The Settings page is visible only to roles with administration permissions. Tabs are shown according to your role:

- **Gym & receipts** — gym name, address, phone, email, receipt prefix, receipt footer and expiry reminder window.
- **Users** — create, edit and deactivate sign-in accounts.
- **Roles & permissions** — create roles and choose which actions they can perform. The Owner role always has full
  access and is protected.
- **Backup & restore** — create a database backup and restore from a `.db` backup.
- **Audit log** — search recent sign-ins, sales, payments, member changes and admin actions.

### Backup and restore safety

- A backup includes the whole local SQLite database.
- Creating a backup downloads a copy to the browser and also keeps a copy in `data/backups/`.
- Restoring first saves a safety copy of the current database.
- Restoring replaces current data and requires everyone to sign in again.
- The app will not allow the last active full-access account to be deactivated or lose full access.

## Demo data

Leave demo data in place while exploring, or recreate it at any time:

```powershell
# Stop the app first
npm run seed:demo:reset
npm run dev
```

`seed:demo:reset` erases current members, payments, attendance and other business records. Use it only on a demo
database.

For a brand-new commit, the repository contains no database. Run `npm run seed:demo` to create one.

## Business rules at a glance

- Money is stored as integer paisa and displayed in BDT (`৳`).
- Memberships and payments are separate normalised tables. Payments are allocated to memberships.
- Prices, fees, discounts and total payable are snapshotted at sale time.
- A 30-day plan starting on 1 January covers 1–30 January inclusive.
- One check-in per member per day.
- Payments and check-ins use validation and idempotency protections.
- Only cash actually received counts toward collection; membership value sold is reported separately.
- Salary and maintenance costs create linked expenses rather than duplicate free-standing records.

## Not included yet

- refund/adjustment UI;
- QR-code attendance;
- SMS, WhatsApp or email reminders;
- trainer appointments and commissions;
- multi-branch support;
- member self-service and online payments.
