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
infrastructure/ Terraform: VM, network, security group, buckets, ECR, CI OIDC role
deploy/         VM bootstrap and the deploy script that runs on the instance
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

A single Ubuntu 24.04 VM with an Elastic IP serves the branding page on port 80 and the containerised
application on port 8080.

| Item | Value |
| --- | --- |
| Instance | `i-0dd240e80ee4a50d5` — `t3.small`, 20 GB root volume, Ubuntu 24.04.5 LTS, `eu-north-1a` |
| Elastic IP | `51.21.136.85` → app on <http://51.21.136.85:8080>, branding page on <http://51.21.136.85> |
| SSH | `ssh -p 443 -i ~/.ssh/dukaflow-vm ubuntu@51.21.136.85` (this ISP blocks outbound 22; use `-p 22` elsewhere) |
| Provisioning | Terraform in [`infrastructure/envs/dev`](infrastructure/envs/dev) (modules + S3 backend) + cloud-init |
| Runtime | Docker 29.10.2 + Compose 5.8.1, 4 GB swap, `/opt/dukaflow/.env` from SSM Parameter Store |
| Rotating IP | `npm run infra:ssh-cidr` refreshes the allow-list with your current public IP |

`terraform destroy` in `infrastructure/envs/dev` removes the instance and releases the IP.

## Cloud storage (assessment task)

A private, versioned S3 bucket for uploads, plus a second bucket that stores deploy bundles:

| Item | Value |
| --- | --- |
| Bucket | `dukaflow-assets-792065180212-eu-north-1` |
| Access | private (public access blocked, ACLs disabled, TLS-only policy); reads via IAM or a 300 s presigned URL |
| Encryption | SSE-S3 AES256, bucket key enabled |
| Features | versioning, lifecycle (abort 7 d / expire noncurrent 30 d) |
| Demo | `npm run infra:s3-demo` — uploads, reads metadata, presigns, proves anonymous 403, shows versions, downloads |

Deploy bundles live in `dukaflow-artifacts-792065180212-eu-north-1` (private, versioned, objects
expire after 30 days). The S3 gateway VPC endpoint that once fronted these buckets was **removed**:
ECR pulls its layers from an AWS-owned bucket, so an endpoint scoped to our own buckets broke
`docker pull` with `403 Forbidden`.

## CI/CD (assessment task)

`push` to `main` (or a manual dispatch) runs `.github/workflows/deploy.yml`:

```
test  →  build  →  deploy  →  smoke
```

- **build** assumes the `dukaflow-ci` IAM role through GitHub OIDC — no AWS keys are stored in the
  repo — then builds three images, pushes them to ECR with tag `sha-<sha>`, and uploads a
  self-contained bundle (compose file, `release.env`, `remote-deploy.sh`) to S3.
- **deploy** sends an SSM command to the VM; the host pulls from ECR, runs migrations, restarts the
  stack and prunes. No inbound SSH is required from CI.
- **smoke** requests `/api/health` on the Elastic IP and fails the workflow if it is not healthy.

Verified: run [`49821853789`](https://github.com/Levyn71/DukaFlow/actions/runs/49821853789) —
**success**, 5 m 23 s. The live app is at <http://51.21.136.85:8080> where `/api/health` reports
`status: ok` and `database: up`. Full contract, IAM matrix and constraints:
[docs/CICD.md](docs/CICD.md).

## Observability (assessment task)

`push` to `main` also refreshes a monitoring stack that runs beside the app on the same VM:

| Piece | What it does |
| --- | --- |
| `/metrics` (prom-client) | request rate/latency/errors by route template, `dukaflow_db_up`, release SHA |
| Prometheus | scrapes the API, node-exporter, cAdvisor and blackbox probes; 7 days / 1.5 GB; SLO burn-rate rules |
| Alertmanager | severity routing, grouping, inhibition, `Watchdog` heartbeat, Slack receiver |
| Grafana | provisioned `Service Overview` and `Infrastructure & Containers` dashboards |
| GitHub canary | 15-minute probe from outside AWS; opens and closes an `incident` issue |

```powershell
npm run monitor:tunnel      # SSM port-forward → http://localhost:3000
npm run monitor:secrets     # store the Slack webhook + Grafana password in SSM
```

Nothing is exposed publicly: Prometheus and Alertmanager have no host ports and Grafana binds
`127.0.0.1` only. Objectives, the alert catalogue, runbooks, incident process and the recorded game
day (two injected SEV1 incidents) are in [docs/SRE.md](docs/SRE.md).

## Lab VM — Hyper-V (assessment task)

A local Linux VM built with **Hyper-V**, provisioned unattended with cloud-init and reached over SSH:

| Item | Value |
| --- | --- |
| Hypervisor | Hyper‑V, **Generation 1 (BIOS)**, internal NAT switch `dukaflow-nat` |
| Guest | Ubuntu 24.04.5 LTS cloud image on its 3.5 GB VHD |
| Resources | **2 vCPU**, **dynamic memory 2–4 GB**, `qemu-guest-agent`, `openssh-server` |
| Network | `192.168.100.10/24` static via `New-NetNat`; no inbound exposure |
| SSH | `npm run vm:ssh` → `ssh -i ~/.ssh/dukaflow-vm ubuntu@192.168.100.10` |

```powershell
npm run vm:preflight      # read-only capability/space check
npm run vm:provision      # elevated: convert image, create switch/NAT/seed, create + boot VM
npm run vm:status         # state, vCPU, memory range, IP, disks, checkpoints
npm run vm:ssh            # shell
```

Design, resource rationale, cloud-init seeding, troubleshooting and teardown:
[docs/VIRTUALIZATION.md](docs/VIRTUALIZATION.md).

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
- AWS (`eu-north-1`, dev environment only): one VM, three ECR repositories, two S3 buckets, a GitHub
  OIDC role and 15 SSM parameters. `push` to `main` builds, publishes and deploys automatically, and
  the pipeline was verified end-to-end on 2026-12-16 (run `49821853789`, **success**); the app answers
  on <http://51.21.136.85:8080>. No monitoring stack, RDS instance or autoscaling: the stack is a
  single VM with no headroom, and `terraform apply` is run manually (no drift detection).
