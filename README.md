# DukaFlow

**Take Control of Your Stock. Run Your Business Better.**

DukaFlow is an inventory and stock management system for small and medium businesses — retail
shops, mini-supermarkets, electronics shops, boutiques, wholesalers and general merchandise
stores. It tracks products, categories, stock levels, movements and stock value, and gives the
owner a dashboard backed entirely by live database data.

This repository is a **modular monolith**: a React single-page app, an Express REST API, and a
PostgreSQL database, prepared for Docker and cloud deployment.

---

## Features

- **Authentication & roles** — HttpOnly-cookie JWT sessions, bcrypt password hashing, ADMIN and
  STAFF roles enforced on the server, login rate limiting.
- **Dashboard** — six KPI cards, 14-day stock-movement chart, products-by-category chart, recent
  movements, low-stock list, recently added products and quick actions. No hardcoded numbers.
- **Products** — create, view, edit, search, filter by category/status, sort, paginate; opening
  stock is recorded as an auditable movement; products with history are archived, not deleted.
- **Categories** — unique names, product counts, safe deletion (blocked while products reference
  the category).
- **Inventory** — stock-in, stock-out and signed adjustments executed inside serializable database
  transactions; stock can never go negative; failures leave nothing half-applied.
- **Stock movements** — immutable history with product, type, quantity, previous/new stock,
  reference, user and timestamp; search and date/product/type filters; detail view.
- **Low-stock alerts** — derived from live quantities and reorder levels (low = in stock but at or
  below reorder level; out = zero).
- **Reports (ADMIN)** — inventory summary, valuation by category, movement report and CSV exports.
- **Users (ADMIN)** — create accounts, change roles, deactivate, delete-with-history protection.

---

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, shadcn/ui (Radix), React Router 7, TanStack Query 5, React Hook Form + Zod, Recharts, Lucide, Sonner |
| Backend | Node.js, Express 5, TypeScript (NodeNext ESM), Zod validation, Pino logging, Helmet, CORS, express-rate-limit |
| Database | PostgreSQL 19, Prisma 7 with the `pg` driver adapter, SQL migrations, database CHECK constraints |
| Testing | Vitest, Supertest, isolated `dukaflow_test` database |
| Delivery | Docker multi-stage images, Nginx reverse proxy, Docker Compose, GitHub Actions |

---

## Repository layout

```
backend/        Express API, Prisma schema & migrations, seed, tests
frontend/       React SPA (pages, components, hooks, services, schemas)
scripts/        PowerShell helpers (environment + database provisioning)
docs/           Architecture, database, API, setup, testing, DevOps documents
infrastructure/ Cloud-deployment notes (nothing provisioned)
```

---

## Prerequisites

- Node.js **24+** (developed on Node 25) and npm 11+
- PostgreSQL **19** running locally (the API does not embed a database)
- Windows PowerShell 5.1+ (macOS/Linux users can run the equivalent SQL/commands by hand)
- Docker Desktop **only** for the container workflow (optional for local development)

## Local setup (Windows PowerShell)

```powershell
# 1. Install dependencies
npm --prefix backend install
npm --prefix frontend install

# 2. Create backend/.env with generated JWT and demo passwords
.\scripts\setup-env.ps1

# 3. Create the DukaFlow role and databases on your PostgreSQL 19 instance
#    (prompts for the postgres superuser password; nothing is written to disk)
.\scripts\setup-db.ps1

# 4. Apply migrations and seed demo data
npm --prefix backend run db:migrate
npm --prefix backend run db:seed

# 5. Run the API (port 5050) and the web app (port 5173) in two terminals
npm --prefix backend run dev
npm --prefix frontend run dev
```

Open <http://localhost:5173> and sign in with the demo accounts stored in `backend/.env`
(`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`, `SEED_STAFF_EMAIL` / `SEED_STAFF_PASSWORD`).

No superuser password? Run `npm run db:local:init` instead of step 3 — it creates an isolated
PostgreSQL 19 cluster on port 5440 and writes both connection strings to `backend/.env`.

Full details, including troubleshooting: [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md).

---

## Common commands

| Command | Purpose |
| --- | --- |
| `npm --prefix backend run dev` | API with watch mode on <http://localhost:5050> |
| `npm --prefix frontend run dev` | Vite dev server on <http://localhost:5173> |
| `npm --prefix backend run build` | Compile TypeScript to `backend/dist` |
| `npm --prefix frontend run build` | Type-check and build the SPA to `frontend/dist` |
| `npm --prefix backend test` | Vitest + Supertest suite against `dukaflow_test` |
| `npm --prefix backend run lint` | ESLint (backend) |
| `npm --prefix frontend run lint` | ESLint (frontend) |
| `npm --prefix backend run db:migrate` | `prisma migrate dev` |
| `npm --prefix backend run db:seed` | Seed demo data (idempotent) |
| `npm --prefix backend run db:studio` | Prisma Studio |

---

## Environment configuration

Two templates exist, and neither contains secrets:

- **`backend/.env.example`** → copied to `backend/.env` for local development. Holds `DATABASE_URL`,
  `DATABASE_URL_TEST`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `PORT`, `FRONTEND_URL`, `COOKIE_SECURE`,
  `LOG_LEVEL` and the seed account values.
- **`.env.example`** (root) → copied to `.env` for Docker Compose. Holds PostgreSQL container
  credentials, JWT secret, ports, `COOKIE_SECURE` and seed values.

`backend/.env`, `.env`, `.secrets/` and `backend/src/generated/` are gitignored.

---

## API

All endpoints live under `/api` and share one envelope:

```json
{ "data": {}, "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 } }
```

Errors always return `{ "error": { "code": "…", "message": "…", "details": … } }`.
Full reference: [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md).
Health probe: `GET /api/health`.

---

## Docker

```powershell
Copy-Item .env.example .env      # fill in the CHANGE_ME values
docker compose up -d --build
docker compose --profile seed run --rm seed   # optional demo data
```

The app is served at <http://localhost:8080>; PostgreSQL is only reachable inside the Compose
network. Verified on this machine (Docker 29.10.1, Compose v5.8.1): db/backend/frontend healthy,
migrate exited 0, SPA served inside the frontend container, `/api/health` reports `database: up`
through the Nginx proxy, and login/dashboard work with seeded data. See
[docs/DEVOPS_DEPLOYMENT.md](docs/DEVOPS_DEPLOYMENT.md) for the recorded output.

## Cloud VM (assessment task)

A single Ubuntu 24.04 VM with an Elastic IP serves a branding page; it is separate from the Docker
stack above.

| Item | Value |
| --- | --- |
| Instance | `i-0bb1a9a6c1da0bc32` — `t3.micro`, Ubuntu 24.04.5 LTS, `eu-north-1a` |
| Elastic IP | `51.21.136.85` → <http://51.21.136.85> |
| SSH | `ssh -p 443 -i ~/.ssh/dukaflow-vm ubuntu@51.21.136.85` (this ISP blocks outbound 22; use `-p 22` elsewhere) |
| Provisioning | Terraform in [`infrastructure/envs/dev`](infrastructure/envs/dev) (modules + S3 backend) + cloud-init |
| Rotating IP | `npm run infra:ssh-cidr` refreshes the allow-list with your current public IP |

`terraform destroy` in `infrastructure/envs/dev` removes the instance and releases the IP.

## Cloud storage (assessment task)

A private, versioned S3 bucket plus an S3 gateway VPC endpoint:

| Item | Value |
| --- | --- |
| Bucket | `dukaflow-assets-792065180212-eu-north-1` |
| Access | private (public access blocked, ACLs disabled, TLS-only policy); reads via IAM or a 300 s presigned URL |
| Encryption | SSE-S3 AES256, bucket key enabled |
| Features | versioning, lifecycle (abort 7 d / expire noncurrent 30 d), gateway endpoint `vpce-0de3187c6fae77cb3` |
| Demo | `npm run infra:s3-demo` — uploads, reads metadata, presigns, proves anonymous 403, shows versions, downloads |

---

## Project status

- Backend type-checks, lints and builds cleanly; frontend type-checks, lints and builds cleanly.
- Automated tests: **6 files / 40 tests passing** against the isolated `dukaflow_test` database
  (`npm --prefix backend test`), covering auth, products, categories, inventory concurrency, RBAC
  and dashboard/reports.
- Development and tests run against the shared PostgreSQL 19 service on 5433
  (`dukaflow_dev` / `dukaflow_test`, role `dukaflow`); `npm run db:local:init` offers an isolated
  5440 fallback if that password is unavailable.
- Docker: both images build and the full Compose stack runs (verified 2026-12-13 — db/backend/frontend
  healthy, migrate exit 0, SPA + proxied API accessible on port 8080).
- AWS: one VM deployed 2026-12-14 (`eu-north-1`) with nginx, UFW and cloud-init; verified over SSH and
  HTTP. No monitoring stack, RDS or S3 resources exist.