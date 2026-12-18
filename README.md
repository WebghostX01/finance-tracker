# Trackr: personal finance tracker

[![CI](https://github.com/WebghostX01/finance-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/WebghostX01/finance-tracker/actions/workflows/ci.yml)

Trackr is a full-stack web app for tracking income and expenses. It shows where your money goes each month: your balance, burn rate, savings ratio, a six-month income vs expense trend, a spending breakdown by category, and how you are doing against your monthly budgets.

**Live demo:** _add your deployed URL here_. Click **"Explore with a demo account"** on the login page to see it with six months of sample data. No sign-up needed.

![Trackr dashboard](docs/dashboard.png)

## Features

- **Accounts:** register and log in. Passwords are hashed with bcrypt and sessions use JWTs.
- **Transactions:** add, edit and delete income and expenses, with a category, a date and an optional note.
- **Filtering:** browse transactions by month and by category.
- **Dashboard:**
  - net balance for the month
  - burn rate (share of income already spent)
  - savings ratio
  - month-on-month change for income and expenses
  - six-month income vs expense chart
  - spending breakdown by category
- **Budgets:** set a monthly spending limit per category and track it with progress bars. A bar turns amber at 80% and red at 100%, and the dashboard warns you when a category goes over budget.
- **CSV import:** upload a bank statement and map its columns (dates in any common format, separate debit and credit columns or one signed amount). A preview flags duplicates and invalid rows before anything is saved. Try it with the [sample bank statement](docs/sample-bank-statement.csv).
- **CSV export:** download the transactions you are viewing, ready for Excel or Google Sheets.
- **Categories:** each user has their own and can create them while adding a transaction.
- **Data isolation:** every query is scoped to the signed-in user, so no one can read or change anyone else's data. Automated tests check this.

## Tech stack

| Layer    | Tools                                                              |
| -------- | ------------------------------------------------------------------ |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Recharts, React Router   |
| Backend  | Node.js, Express 5, TypeScript, Zod                                |
| Database | PostgreSQL (Neon), Prisma ORM 7                                    |
| Auth     | JWT (`jsonwebtoken`), `bcrypt`                                     |
| Testing  | Vitest, Supertest, GitHub Actions                                  |

## Architecture

```
client/  React single-page app  ──HTTP + JSON──▶  server/  Express REST API  ──Prisma──▶  PostgreSQL
```

```
server/
  prisma/schema.prisma      data model: User, Category, Transaction
  prisma/seed.ts            creates the demo account
  src/app.ts                app setup, CORS, routes
  src/index.ts              starts the server
  src/middleware/auth.ts    checks the JWT and attaches userId to the request
  src/routes/               auth, categories, transactions, summary
  tests/                    API tests (Vitest + Supertest)
client/
  src/Pages/                Login, Dashboard, Transactions, Budgets, ImportTransactions
  src/components/           cards, charts, transaction modal
  src/hooks/                useApiGet, useSummary, useMonthly (data fetching)
  src/lib/api.ts            axios instance that attaches the token
  src/lib/importMapping.ts  guesses CSV columns, parses bank dates and amounts
```

### API

| Method | Endpoint                        | Description                                          |
| ------ | ------------------------------- | ---------------------------------------------------- |
| POST   | `/auth/register`                | Create an account, returns a token                   |
| POST   | `/auth/login`                   | Log in, returns a token                              |
| GET    | `/categories`                   | List your categories                                 |
| POST   | `/categories`                   | Create a category                                    |
| PATCH  | `/categories/:id`               | Set (`{ monthlyBudget: 70000 }`) or remove (`null`) a monthly budget |
| GET    | `/budgets?month=YYYY-MM`        | Budgeted categories with spent, remaining, % used and status |
| GET    | `/transactions?month=&categoryId=` | List transactions, filtered optionally            |
| POST   | `/transactions`                 | Create a transaction                                 |
| PUT    | `/transactions/:id`             | Update a transaction                                 |
| GET    | `/transactions/export?month=&categoryId=` | Download transactions as CSV               |
| POST   | `/transactions/import`          | Import up to 1,000 rows (`dryRun: true` to preview) |
| DELETE | `/transactions/:id`             | Delete a transaction                                 |
| GET    | `/summary?month=YYYY-MM`        | Totals, change vs previous month, spending by category |
| GET    | `/summary/monthly?months=6`     | Income and expenses for each of the last N months    |

Every route except `/auth/*` and `/health` requires an `Authorization: Bearer <token>` header.

## Design decisions

- **Money is stored as `Decimal(12, 2)`, not a float.** Floating-point numbers can't represent values like 0.1 exactly, and the rounding errors build up in totals.
- **All input is validated with Zod** at the API boundary, so a bad request gets a clear 400 before it reaches the database.
- **Ownership is checked on every write.** Updating a transaction, or attaching it to a category, first confirms that the record belongs to the signed-in user.
- **Totals are calculated in the database** with `groupBy` and `_sum`. The server doesn't load every transaction into memory to add them up.
- **An index on `(userId, date)`** matches the main query pattern: one user's transactions for a date range.
- **Imports are previewed by the server, then saved all at once.** The preview is the same endpoint with `dryRun: true`, so validation and duplicate detection live in one tested place. The real import runs in a single database transaction: it saves every row or none.
- **Exports are safe to open in Excel.** Cells starting with `=`, `+`, `-` or `@` are prefixed with `'`, so a note like `=HYPERLINK(...)` can't run as a formula (CSV injection).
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

### Scripts (server)

| Script          | What it does                                     |
| --------------- | ------------------------------------------------ |
| `npm run dev`   | Start the API with hot reload                    |
| `npm run build` | Compile TypeScript to `dist/`                    |
| `npm start`     | Run the compiled API (production)                |
| `npm run check` | Type-check without emitting                      |
| `npm run seed`  | Reset the demo account and its sample data       |
| `npm test`      | Run the API tests                                |

## Running tests

The API tests send real HTTP requests through Express to a real Postgres database. They cover:

- sign-up and login
- every transaction, category and summary endpoint, including validation
- data isolation: one user can't see, edit or delete another user's data

The tests empty their database before each test, so they use a **separate** throwaway database, never the one in `DATABASE_URL`. If `TEST_DATABASE_URL` is missing, the same as `DATABASE_URL`, or points at a hosted Neon database, the tests refuse to run.

```bash
docker compose up -d            # from the repo root: starts Postgres on port 5433
cd server
# add TEST_DATABASE_URL to .env (see .env.example), then:
npm test
```

GitHub Actions runs the same tests on every push and pull request against a fresh Postgres container. It also type-checks and builds the server, and lints and builds the client.

## Roadmap

- [x] Monthly budgets per category with progress and alerts
- [x] CSV import (bank statements) and export
- [ ] Recurring transactions (rent, salary, subscriptions)
- [ ] Rename and delete categories
- [x] Automated API tests and CI

## License

MIT
