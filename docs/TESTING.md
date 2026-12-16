# Testing

DukaFlow uses **Vitest** and **Supertest** for backend integration tests. Tests exercise the real
Express app against a real PostgreSQL database — the same Prisma client, migrations, transactions
and constraints used in production — because the riskiest behaviour (stock arithmetic, transaction
safety, role enforcement) lives in the database interaction.

## Safety rails (why tests cannot hurt your data)

1. `tests/setup.ts` (runs in every worker, before app imports) replaces `DATABASE_URL` with
   `DATABASE_URL_TEST` and sets `NODE_ENV=test`, `LOG_LEVEL=silent`.
2. Both `tests/setup.ts` and `tests/globalSetup.ts` refuse to run unless `DATABASE_URL_TEST`
   contains `dukaflow_test`.
3. `globalSetup` applies `prisma migrate deploy` to that database only.
4. `resetDatabase()` truncates `stock_movements`, `products`, `categories` and `users` between tests.
5. Suites run with `fileParallelism: false` because they share one schema.

If `dukaflow_test` is missing, the run stops with a clear error instead of guessing.

## Running

```powershell
# One-time: create dev + test databases and fill backend/.env
.\scripts\setup-db.ps1

npm --prefix backend test          # single run
npm --prefix backend run test:watch  # watch mode
npm --prefix backend run lint      # static checks
npm --prefix backend run build     # TypeScript compile (also type-checks tests indirectly)
```

## What is covered

| File | Focus |
| --- | --- |
| `tests/auth.test.ts` | HttpOnly cookie on login, generic invalid-credential message, unknown email, inactive account, validation, `/auth/me` protection, logout |
| `tests/products.test.ts` | Create with opening movement, duplicate SKU (case-insensitive), negative price/missing fields, staff forbidden, PATCH cannot change quantity, pagination/search/status filter, archive preserves movements |
| `tests/categories.test.ts` | Create/list with counts, duplicate names, update, delete blocked while in use (`CATEGORY_IN_USE`), delete empty, staff forbidden |
| `tests/inventory.test.ts` | Stock-in/out arithmetic, insufficient stock leaves stock and history untouched, signed adjustment, no-op adjustment, archived product blocked, movement filters, two concurrent stock-outs never oversell |
| `tests/rbac.test.ts` | 401 for anonymous, staff read-only access, admin reports/users, self-role change blocked, delete-with-history deactivates |
| `tests/dashboard.test.ts` | KPI maths against fixtures, zero-filled movement series, low/out-of-stock separation, category distribution, inventory/valuation totals, CSV content |

The concurrency test is the one to read first: it fires two stock-out requests for 4 units against
5 units of stock and asserts exactly one `201`, one `409`, final stock `1` and one movement row.
That is the behaviour Serializable isolation plus the guarded update is designed to guarantee.

## Interpreting results

- `✓` — assertion passed.
- `× expected 409 to be 201` style failures usually mean seed/fixture drift or a business rule
  changed; read the diff before editing the test.
- `PrismaClientKnownRequestError P2034` inside a test means a serialisation conflict escaped the
  retry loop; increase `MAX_ATTEMPTS` only with evidence, do not silence it.
- A migration error before any test runs means the schema and `prisma/migrations` disagree. Run
  `npm --prefix backend run db:migrate` against the development database, review the SQL, then
  re-run tests.

## Current results (verified 2026-12-13)

`npx vitest run` → **6 files, 40 tests passed** (~34s) against the project-local
`dukaflow_test` cluster on port 5440. The concurrency test exercises the serialization retry path;
Prisma is silent in test mode so only real failures surface.

Tests import application modules with extensionless relative paths (`../src/app`, `./helpers/db`)
because Vitest transpiles them, while `src/` keeps NodeNext `.js` specifiers for the compiled server.

## Adding a test

1. Create `tests/<area>.test.ts`.
2. `beforeEach(resetDatabase)`.
3. Build fixtures with `tests/helpers/db.ts` (`createTestUser`, `createTestCategory`,
   `createTestProduct`).
4. Authenticate with `loginAgent(app, email)` from `tests/helpers/http.ts` so the session cookie is
   reused.
5. Assert both the HTTP response and the database state — the second assertion is what catches
   "responded 201 but wrote nothing" bugs.

## Frontend tests

Vitest is configured for the frontend (`jsdom`), but the MVP relies on API integration tests plus a
`tsc -b` build for the SPA. Component tests for the forms (validation messages, disabled states) are
the highest-value next addition, listed in the outstanding tasks.

## CI

`.github/workflows/ci.yml` starts a `postgres:19` service, runs backend install → generate → lint →
build → test, then frontend install → lint → build, and finally builds both Docker images. It runs on
every push to `main` and on pull requests, and has passed on GitHub. Deployment is a separate workflow
(`deploy.yml`, documented in [CICD.md](CICD.md)).
