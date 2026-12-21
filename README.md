# Trackr: personal finance tracker

[![CI](https://github.com/WebghostX01/finance-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/WebghostX01/finance-tracker/actions/workflows/ci.yml)

Trackr is a full-stack web app for tracking income and expenses. It shows where your money goes each month: your balance, burn rate, savings ratio, a six-month income vs expense trend, a spending breakdown by category, and how you are doing against your monthly budgets.

**Live demo:** [trackr-bright.vercel.app](https://trackr-bright.vercel.app). Click **"Explore the demo"** on the login page to see it with six months of sample data. No sign-up needed. The demo is shared and resets every night, so feel free to change anything.

![Trackr dashboard](docs/dashboard.png)

## Features

- **Accounts:** register and log in. Passwords are hashed with bcrypt and sessions use JWTs.
- **Transactions:** add, edit and delete income and expenses, with a category, a date and an optional note.
- **Filtering:** browse transactions by month and by category, with a running count and income and expense totals for whatever is filtered. Long lists load 50 at a time.
- **Dashboard:**
  - net balance for the month
  - burn rate (share of income already spent)
  - savings ratio
  - month-on-month change for income and expenses
  - six-month income vs expense chart
  - spending breakdown by category
  - **insights in plain English**, for example "You've spent 19% less than at this point last month" or "At this pace, Transport goes over its budget around 24 Dec"
- **Budgets:** set a monthly spending limit per category and track it with progress bars. A bar turns amber at 80% and red at 100%, and the dashboard warns you when a category goes over budget.
- **Statement import (CSV, Excel, PDF):** upload a bank statement and map its columns (dates in any common format, separate debit and credit columns or one signed amount). Account details above the table are skipped automatically, password-protected PDFs can be unlocked, and a preview flags duplicates and invalid rows before anything is saved. The file is read in the browser and never uploaded. Try it with the sample statement as [CSV](docs/sample-bank-statement.csv), [Excel](docs/sample-bank-statement.xlsx) or [PDF](docs/sample-bank-statement.pdf).
- **CSV export:** download the transactions you are viewing, ready for Excel or Google Sheets.
- **Recurring transactions:** set up rent, salary or subscriptions once (weekly, monthly or yearly, with an optional end date) and Trackr records them on each date. Pause, resume, edit or delete a rule at any time, mark any new transaction as repeating straight from the add form, and see what's coming up on the dashboard.
- **Savings goals:** save towards something (a laptop, an emergency fund) with an optional target date. Record money as you set it aside or take it out, and each goal shows its progress, your pace over the last 3 months, when you'll reach it at that pace, how much a month would hit the target date, and whether you're on track, behind or overdue. Reaching a goal is celebrated. Money set aside isn't counted as spending.
- **Categories:** each user has their own and can create them while adding a transaction. Rename them, or delete one by moving its transactions and recurring rules into another, which also merges duplicates. Names are unique per user, ignoring case.
- **Currencies:** amounts are stored in naira and can be shown in USD, GBP, EUR, KES, GHS, ZAR or CAD at daily exchange rates. Every amount field has its own currency picker, so you can enter $10 while viewing naira; it shows the naira value and is saved in naira at today's rate. Imported statements are read in the chosen currency.
- **Settings:** set your name for the dashboard greeting, switch between light, dark or system theme (also from the top bar), choose a currency, change your password (which signs out every other device), sign out other devices on demand, export all your data, or permanently delete your account and everything in it. The shared demo account can't change its password, sign out other devices or be deleted.
- **Look and feel:** Inter font, dark mode with no flash on load, toast notifications, keyboard-friendly dropdowns and dialogs, its own date and month pickers that look the same in every browser, and a layout that works on phones. Logging out asks for confirmation first. Animations respect the device's reduce-motion setting, and the app has its own icon for browser tabs and iPhone home screens.
- **Data isolation:** every query is scoped to the signed-in user, so no one can read or change anyone else's data. Automated tests check this.

## Tech stack

| Layer    | Tools                                                              |
| -------- | ------------------------------------------------------------------ |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Recharts, React Router   |
| Backend  | Node.js, Express 5, TypeScript, Zod                                |
| Database | PostgreSQL (Neon), Prisma ORM 7                                    |
| Auth     | JWT (`jsonwebtoken`), `bcrypt`                                     |
| Import   | PapaParse (CSV), SheetJS (Excel), pdf.js (PDF)                     |
| Testing  | Vitest, Supertest, Playwright (end-to-end), GitHub Actions         |

## Architecture

```
client/  React single-page app  ──HTTP + JSON──▶  server/  Express REST API  ──Prisma──▶  PostgreSQL
```

```
server/
  prisma/schema.prisma      data model: User, Category, Transaction
  prisma/seed.ts            rebuilds the demo account now (the API also does it daily)
  src/app.ts                app setup, CORS, routes
  src/index.ts              starts the server
  src/middleware/auth.ts    checks the JWT and attaches userId to the request
  src/routes/               auth, categories, transactions, summary, budgets, recurring
  src/lib/recurring.ts      date maths and catch-up for recurring transactions
  tests/                    API tests (Vitest + Supertest)
client/
  src/Pages/                Login, Dashboard, Transactions, Budgets, Recurring, Categories, ImportTransactions
  src/components/           cards, charts, transaction modal
  src/hooks/                useApiGet, useSummary, useMonthly (data fetching)
  src/lib/api.ts            axios instance that attaches the token
  src/lib/readStatement.ts  reads CSV / Excel / PDF into rows, finds the header row
  src/lib/pdfTable.ts       rebuilds a statement table from positioned PDF text
  src/lib/importMapping.ts  guesses columns, parses bank dates and amounts
e2e/
  tests/                    end-to-end tests in a real browser (Playwright)
  playwright.config.ts      starts the API and the built web app for the run
```

### API

| Method | Endpoint                        | Description                                          |
| ------ | ------------------------------- | ---------------------------------------------------- |
| POST   | `/auth/register`                | Create an account, returns a token                   |
| POST   | `/auth/login`                   | Log in, returns a token                              |
| PATCH  | `/auth/profile`                 | Set your name (`{ name }`)                           |
| PUT    | `/auth/password`                | Change your password (needs the current one); signs out other devices and returns a fresh token |
| POST   | `/auth/logout-others`           | Sign out every other device; returns a fresh token for this one |
| DELETE | `/auth/account`                 | Delete your account and all its data (needs your password) |
| GET    | `/categories`                   | List your categories, with how many transactions and recurring rules use each |
| POST   | `/categories`                   | Create a category (names are unique, ignoring case)  |
| PATCH  | `/categories/:id`               | Rename (`{ name }`) and/or set (`{ monthlyBudget: 70000 }`) or remove (`null`) a monthly budget |
| DELETE | `/categories/:id?moveTo=<id>`   | Delete a category; one still in use needs `moveTo`, and its transactions and rules move there first |
| GET    | `/budgets?month=YYYY-MM`        | Budgeted categories with spent, remaining, % used and status |
| GET    | `/transactions?month=&categoryId=&cursor=` | List transactions newest first, 50 per page, with `nextCursor` and totals for the filter |
| POST   | `/transactions`                 | Create a transaction                                 |
| PUT    | `/transactions/:id`             | Update a transaction                                 |
| GET    | `/transactions/export?month=&categoryId=` | Download transactions as CSV               |
| POST   | `/transactions/import`          | Import up to 1,000 rows (`dryRun: true` to preview) |
| DELETE | `/transactions/:id`             | Delete a transaction                                 |
| GET    | `/summary?month=YYYY-MM`        | Totals, change vs previous month, spending by category |
| GET    | `/summary/monthly?months=6`     | Income and expenses for each of the last N months    |
| GET    | `/insights?month=YYYY-MM`       | Up to 5 spending insights for the month, most important first |
| GET    | `/rates`                        | Daily exchange rates from naira (public, cached for 12 hours) |
| GET    | `/recurring`                    | List your recurring rules, with status and next date |
| POST   | `/recurring`                    | Create a rule; occurrences up to today are added straight away |
| PUT    | `/recurring/:id`                | Update a rule (applies from tomorrow)                |
| PATCH  | `/recurring/:id`                | Pause (`{ paused: true }`) or resume from today      |
| DELETE | `/recurring/:id`                | Delete a rule; transactions it created are kept      |
| GET    | `/goals`                        | List your savings goals, with progress, pace, projection and status |
| POST   | `/goals`                        | Create a goal (name, target, optional target date)   |
| PATCH  | `/goals/:id`                    | Edit a goal                                          |
| DELETE | `/goals/:id`                    | Delete a goal and its history                        |
| GET    | `/goals/:id/entries`            | A goal's money in and out, newest first              |
| POST   | `/goals/:id/entries`            | Add money (positive) or withdraw it (negative, never below zero) |
| DELETE | `/goals/:id/entries/:entryId`   | Remove an entry                                      |

Every route except `/auth/register`, `/auth/login`, `/rates` and `/health` requires an `Authorization: Bearer <token>` header.

**Rate limits** (per IP address): 10 failed logins per 15 minutes (successful logins don't count), 10 sign-ups per hour, 5 password changes or account deletions per 15 minutes, and 600 requests per 10 minutes overall. Going over returns `429` with a message saying when to try again, plus standard `RateLimit` headers.

## Design decisions

- **Money is stored as `Decimal(12, 2)`, not a float.** Floating-point numbers can't represent values like 0.1 exactly, and the rounding errors build up in totals.
- **All input is validated with Zod** at the API boundary, so a bad request gets a clear 400 before it reaches the database.
- **Ownership is checked on every write.** Updating a transaction, or attaching it to a category, first confirms that the record belongs to the signed-in user.
- **Totals are calculated in the database** with `groupBy` and `_sum`. The server doesn't load every transaction into memory to add them up.
- **An index on `(userId, date)`** matches the main query pattern: one user's transactions for a date range.
- **Imports are previewed by the server, then saved all at once.** The preview is the same endpoint with `dryRun: true`, so validation and duplicate detection live in one tested place. The real import runs in a single database transaction: it saves every row or none.
- **Statements are parsed in the browser, not on the server.** Bank statements are sensitive, so the raw file never leaves the device: CSV, Excel and PDF are all turned into the same rows client-side, and only the mapped transactions are sent. The server stays format-agnostic, and the large Excel and PDF libraries are loaded only when such a file is picked.
- **PDF tables are rebuilt from text positions.** A PDF has no table inside it, only text placed at x/y coordinates. Trackr groups text into lines, finds the header line, assigns each piece to the column whose header sits above it, and joins wrapped descriptions onto their row. It works for text-based statements; scanned (image) PDFs are detected and the user is asked for a CSV or Excel file instead.
- **Exports are safe to open in Excel.** Cells starting with `=`, `+`, `-` or `@` are prefixed with `'`, so a note like `=HYPERLINK(...)` can't run as a formula (CSV injection).
- **Recurring transactions catch up on request instead of using a scheduler.** The API runs on Render's free plan, which sleeps when idle, so a nightly job can't be relied on. Before any request that reads transactions, the server creates the occurrences that have come due since the user's last visit (one indexed query when nothing is due). A unique constraint on (rule, date) makes it impossible for two simultaneous requests to create the same occurrence twice, and dates are always counted from the rule's start date, so "monthly on the 31st" lands on 28/29 Feb and is back on the 31st in March.
- **Logins that can be taken back.** A JWT is valid until it expires, so on its own it can't be revoked. Each user has a `tokenVersion`; every token records the version it was issued under, and the auth check refuses tokens with an older one. Signing out other devices (or changing the password) raises the version, ending every existing login at once, and hands the device that asked a fresh token. The cost is one primary-key lookup per request, which also means a deleted account's token stops working immediately. Tokens from before this feature carry no version, count as 0 and keep working, so deploying it signed no one out.
- **Defence in depth for logins.** Rate limits stop password guessing, the API sends `helmet`'s security headers, and the web app has a strict Content-Security-Policy (`client/vercel.json`): only its own scripts run and it only talks to the API. That matters because the login token lives in `localStorage`, where an injected script could read it; the policy is what stops such a script running. The one inline script is allowed by its hash, not by allowing inline scripts in general. Limits are counted in memory, which suits one server; several would need a shared store such as Redis.
- **Cursor pagination, not page numbers.** The list returns 50 rows and an opaque cursor pointing at the last one; the next request continues straight after it. With `?page=N`, adding or deleting a transaction shifts every later page, so rows repeat or go missing, and the database has to count past all the skipped rows. A cursor avoids both, and the `(userId, date)` index takes the database straight to it. Rows are ordered by date, then ID, so same-day transactions never swap places between pages.
- **A demo that cleans itself up, with no scheduler.** The first demo login of each day (after midnight in Lagos) rebuilds the demo account with fresh sample data, dated relative to today, before logging the visitor in. A nightly job would need a scheduler and the database password stored somewhere else, and the free server is often asleep at night anyway. The account's `createdAt` records when it was last rebuilt, so this needs no extra table, and an in-memory lock means simultaneous first logins rebuild it only once (fine for one server; several would need a database lock).
- **Each page loads its own code.** Pages are split into separate files with React's `lazy`, so the login page downloads 125 kB of compressed JavaScript instead of 291 kB: the charts library, the statement parsers and the other pages arrive only when needed. While a visitor reads the login page, the dashboard's file downloads in the background, so logging in still feels instant. After a deploy, a tab that was already open would ask for files that no longer exist; the app notices and reloads once to pick up the new version instead of showing a blank page.
- **Logs without secrets.** Each request is logged as one JSON line (method, path, status, time, user ID) for Render's log view. Bodies and headers are never logged, so passwords, tokens and statements stay out, and `/health` is skipped so uptime pings don't drown everything else.
- **One stored currency, converted at the edges.** Every amount is saved in naira, so totals, budgets and duplicate detection never mix currencies. The chosen currency only changes how amounts are shown and how typed amounts are read; an edited amount the user didn't touch keeps its exact stored value, so converting back and forth can't nudge it. Rates come from a free daily feed, cached on the server for 12 hours, and the last good rates are kept if a refresh fails.
- **Insights come from rules, not AI.** Each insight is a plain rule (spending pace, the category that moved most, budgets on course to go over, income kept, a category's share, the largest expense), so it's free, private, instant and fully testable. The server returns facts as data and the web app words them, so amounts follow the currency setting. A month in progress is compared with the same number of days of the previous month, not all of it, so the 5th of the month doesn't always look cheap; in a month's first 3 days the card reviews last month instead.
- **A budget is a nullable column on `Category`, not a separate table.** Each category has at most one monthly limit, so a column is the simplest correct model. Spending against it is calculated when requested, never stored, so it can't go stale.

## Running locally

**Prerequisites:** Node.js 20+ and a PostgreSQL database. A local install works, or a free [Neon](https://neon.tech) database.

```bash
git clone <this-repo>
cd finance-tracker

# 1. API
cd server
cp .env.example .env            # then fill in DATABASE_URL and JWT_SECRET
npm install
npx prisma migrate deploy --config prisma7.config.ts
npx prisma generate --config prisma7.config.ts
npm run seed                    # optional: creates demo@trackr.app / demo1234
npm run dev                     # http://localhost:4000

# 2. Web app (in a second terminal)
cd client
cp .env.example .env
npm install
npm run dev                     # http://localhost:5173
```

**Hosting note:** the web app is on Vercel and the API on Render, which only accepts requests from the sites listed in `CLIENT_URL`. Render's free plan sleeps after about 15 minutes idle and takes up to a minute to wake. The login page pings `/health` as soon as it opens, the app shows a "waking up the server" notice whenever a request is slow, and an uptime monitor calls `/health` every 5 minutes to keep it awake.

### Scripts (server)

| Script          | What it does                                     |
| --------------- | ------------------------------------------------ |
| `npm run dev`   | Start the API with hot reload                    |
| `npm run build` | Compile TypeScript to `dist/`                    |
| `npm start`     | Run the compiled API (production)                |
| `npm run check` | Type-check without emitting                      |
| `npm run seed`  | Reset the demo account and its sample data       |
| `npm test`      | Run the API tests (in `client/`: the statement-reading unit tests) |

## Running tests

The API tests (205) send real HTTP requests through Express to a real Postgres database. They cover:

- sign-up and login
- every transaction, category and summary endpoint, including validation
- pagination: pages join up with no gaps or repeats (even when a row is added in between), same-day rows keep their order, totals cover every match, and a tampered cursor is refused
- data isolation: one user can't see, edit or delete another user's data
- security: rate limits on login, sign-up and password changes, helmet's headers, and request logs that leave out passwords and tokens
- budgets: the 80% and 100% thresholds, and that only the month's expenses count
- categories: renaming, duplicate names ignoring case, and deleting by moving transactions and rules into another category
- CSV import and export: escaping, formula protection, duplicate detection, the all-or-nothing import and the 1,000-row limit
- accounts: setting a name, changing the password, deleting an account and everything in it, and the demo account's protections
- sessions: signing out other devices (and changing the password) ends every other login, older tokens without a version, deleted accounts, and forged or expired tokens
- the daily demo reset: it rebuilds a stale demo exactly once even with simultaneous logins, leaves today's alone, never runs on an ordinary login, and changes day at midnight in Lagos
- exchange rates: caching, falling back to the last good rates, and outages (the rates service is faked)
- recurring transactions: month-end and leap-year dates, catching up without duplicates (even with simultaneous requests), pause and resume, end dates, and edits that only change future occurrences
- spending insights: each rule with exact numbers, same-days comparisons, the early-month review, budget projections, and that no other user's data leaks in
- savings goals: pace, projections and status for every case (month ends, no recent saving, a passed target date), exact sums with no floating-point drift, withdrawals that can't go below zero even when sent simultaneously, and that saving doesn't count as spending

The tests empty their database before each test, so they use a **separate** throwaway database, never the one in `DATABASE_URL`. If `TEST_DATABASE_URL` is missing, the same as `DATABASE_URL`, or points at a hosted Neon database, the tests refuse to run.

```bash
docker compose up -d            # from the repo root: starts Postgres on port 5433
cd server
# add TEST_DATABASE_URL to .env (see .env.example), then:
npm test
```

The client has 18 unit tests too (`cd client && npm test`), for the statement readers. They check that the sample statement gives the same 15 transactions whether it's read from CSV, Excel or PDF.

### End-to-end tests

The `e2e/` folder holds 47 [Playwright](https://playwright.dev) tests that drive a real Chromium browser against the built web app and the real API. Each test signs up its own user, so they run in parallel without affecting each other. They cover:

- sign-up with a name, login, a wrong password, logging out (with its confirmation), and an expired login
- signing out other devices, with two browser sessions: the other one is sent to log in again, this one stays signed in
- adding, editing, deleting and filtering transactions, loading long lists 50 at a time, and adding income from the dashboard
- code splitting: every page opens directly, the login page loads no other page's code (except the dashboard's, fetched in the background), and a page whose file fails to download recovers with one reload
- budgets and the dashboard's over-budget alert
- recurring transactions, set up from the add form, plus pausing and resuming
- dashboard insights for a new user, for a month with spending, and for the demo account
- savings goals: creating, adding and withdrawing money, the projection, reaching a goal, editing and deleting, and the demo's goals
- importing the sample statement (15 new, then 15 duplicates on a second import) and exporting a CSV
- dark mode surviving a reload with no white flash, switching currency, and changing your name
- typing an amount in dollars while viewing naira, and the date picker's back-dating and blocked dates
- the demo account and its protections
- at iPhone size: the menu, the login page fitting the screen, the Amount and Date fields lining up, and 16px form text (measured, not guessed)
- security: every page runs under the live site's Content-Security-Policy and **any test fails if the browser blocks something**, so the whole suite proves the policy doesn't break the app; one test also checks that an injected script is blocked, and Excel and PDF import (which load a background worker) work under it

Exchange rates are faked in the browser, so the tests never depend on the outside rates service. Like the API tests, they refuse to run against anything but a local database.

```bash
docker compose up -d            # from the repo root, if it isn't running
cd e2e
npm install
npx playwright install chromium # once
npm test                        # builds and starts the API and web app, then runs the tests
npm run test:ui                 # or watch them run in Playwright's UI
```

GitHub Actions runs all of these on every push and pull request: the API tests and the end-to-end tests each against a fresh Postgres container. It also type-checks and builds the server, and lints and builds the client. When an end-to-end test fails, the run keeps Playwright's report, with a screenshot and a step-by-step trace of the failure.

## Roadmap

- [x] Monthly budgets per category with progress and alerts
- [x] Statement import (CSV, Excel, PDF) and CSV export
- [x] Recurring transactions (rent, salary, subscriptions)
- [x] Rename and delete categories
- [x] Automated API tests and CI
- [x] Dark mode, Settings page and a redesigned login
- [x] Multiple currencies with daily exchange rates
- [x] Sign out other devices, also after a password change
- [x] Savings goals with a projected completion date
- [x] Spending insights: month-over-month changes in plain English

## License

MIT
