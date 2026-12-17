# DukaFlow — Development Progress

This file is the running record of what has been completed, what was verified, and what is
still pending. It is updated at the end of every phase. Nothing here claims a result that was
not actually observed.

Last updated: 2026-12-16

---

## Environment snapshot (verified)

| Item | Value |
| --- | --- |
| OS / shell | Windows, Windows PowerShell 5.1 (VS Code terminal) |
| Node / npm | v25.2.1 / 11.12.0 |
| Git | 2.53.0 (user configured) |
| PostgreSQL | Shared PostgreSQL 19 service on `127.0.0.1:5433` — `dukaflow_dev` / `dukaflow_test`, role `dukaflow` (project-local 5440 fallback stopped) |
| Docker | Docker Desktop 29.10.1, Compose v5.8.1 (linux/amd64) — local images built and stack verified 2026-12-13; VM runs 29.10.2 |
| AWS | EC2 `i-0dd240e80ee4a50d5` (Ubuntu 24.04.5, `t3.small`, 20 GB) + EIP `51.21.136.85` in `eu-north-1` — app live on port 8080 since 2026-12-16 |
| API port | 5050 (port 5000 is occupied by TunnelBear on this machine) |
| Web port | 5173 |

## Phase 0 — Project foundation

- [x] Inspected the working directory; `DukaFlow/` existed and was empty
- [x] Initialised Git repository (`main`)
- [x] Root `package.json` with orchestration scripts (npm, no workspace framework)
- [x] `.gitignore` covering `.env`, `.secrets/`, `.devdata/`, `node_modules`, `dist`, generated Prisma client
- [x] Root and backend `.env.example` templates (no real secrets)
- [x] `scripts/setup-env.ps1` (generates JWT secret + demo account passwords)
- [x] `scripts/setup-db.ps1` (creates least-privilege role + dev/test databases on PG19)
- [x] PowerShell scripts parse-checked with the PowerShell AST parser

## Phase 1 — Database and scaffolding

- [x] Backend package.json / tsconfig (NodeNext ESM) / ESLint / Prettier
- [x] Prisma 7 schema (`users`, `categories`, `products`, `stock_movements`)
- [x] `prisma.config.ts` (Prisma 7 config with seed command)
- [x] Backend bootstrap: env validation, structured logging, Prisma client, health endpoint, error envelope
- [x] Frontend Vite + React + TypeScript + Tailwind v4 scaffold (API dev proxy configured)
- [x] Backend dependencies installed (runtime) — 126 packages, exit 0
- [x] Backend dev dependencies installed (TypeScript 5.9.3, Prisma 7.10.1, Vitest, Supertest, ESLint, Prettier)
- [x] Frontend dependencies installed (React 19.3.1, Vite 8.4.2, Tailwind 4.3.5, shadcn CLI 4.24.1)
- [x] shadcn/ui initialised (`radix-nova`, CSS variables) and base components added
- [x] `prisma generate` succeeded (client generated to `src/generated/prisma`)
- [x] Backend type-checks and lints cleanly (`tsc --noEmit`, `eslint`)
- [x] Frontend production build succeeds (`tsc -b && vite build`)
- [x] Initial and CHECK-constraint migrations authored (`prisma/migrations/20261213000000_init`,
      `20261213000100_add_check_constraints`)
- [x] Migrations applied (`prisma migrate deploy`: init + CHECK constraints) to `dukaflow_dev`
- [x] Seed ran: 8 categories, 28 products, 61 movements, 2 users

## Phase 2 — Backend modules

- [x] Auth: bcrypt (cost 12), JWT in HttpOnly SameSite=Lax cookie, `/auth/me`, logout
- [x] RBAC middleware (ADMIN/STAFF), login + API rate limits, Origin check on writes
- [x] Categories (case-insensitive uniqueness, product counts, in-use deletion blocked)
- [x] Products (search/filter/sort/pagination, SKU normalisation, opening-stock movement, archive)
- [x] Inventory service: Serializable transactions, guarded stock-out, signed adjustments,
      movement history with filters — stock can never go negative
- [x] Dashboard aggregates (raw SQL for value and daily series), alerts, reports + CSV export
- [x] Users (create, role change, deactivate, delete-with-history protection, last-admin guard)
- [x] Central error envelope, Pino logging with redaction, `/api/health` with sanitised DB probe
- [x] Type-checks (`tsc --noEmit`), lints (`eslint`) and builds (`tsc`) cleanly

## Phase 3 — Frontend

- [x] App shell: navy sidebar, mobile sheet, breadcrumbs, global search, alert notifications, user menu
- [x] Login page with brand panel, validation and server-error handling
- [x] Dashboard: six KPI cards, movement area chart, category bar chart, recent movements,
      low-stock and recently-added lists, quick actions
- [x] Products list (filters/sort/pagination/archive), detail page with movement history,
      create/edit form with Zod validation
- [x] Categories (search, create/edit dialog, safe delete), Inventory (stock-in/out/adjustment tabs
      with live stock context), Movements (filters + detail dialog), Low stock (low/out tabs),
      Reports (inventory, valuation, movements, CSV), Users (create, role/active actions),
      Settings
- [x] Loading, empty and error states; toasts; confirmation dialogs; responsive layout
- [x] `tsc -b && vite build` and `eslint` pass

## Phase 4 — Integration and QA

- [x] Vitest/Supertest suites executed against `dukaflow_test`: **6 files, 40 tests passed**
- [x] API verified end-to-end: `/api/health` up, login returns ADMIN, dashboard 28 products / 800 units / KES 144,125.00
- [ ] Browser click-through of every page against the seeded dev database
- [x] Test suites authored: auth, products, categories, inventory, RBAC, dashboard/alerts/reports

## Phase 5 — Delivery configuration

- [x] Backend multi-stage Dockerfile (build → migrate → non-root runtime)
- [x] Frontend Dockerfile (Vite build → Nginx with `/api` proxy and SPA fallback)
- [x] `docker-compose.yml`: postgres (internal), one-off migrate, API health check, Nginx, seed profile
- [x] GitHub Actions workflow (Postgres service, lint/build/test, image builds)
- [x] Docker build/run verified: 3 images built, stack healthy, SPA + `/api` accessible on 8080

## Phase 6 — Cloud VM (task 3)

- [x] Terraform stack (first flat, later modular) — VPC, subnet, IGW, route table, SG, key pair, EC2,
      Elastic IP, SSM instance profile
- [x] cloud-init bootstrap: nginx + branded landing page, UFW (22/80/443), fail2ban, SSH hardening
- [x] `terraform init` / `fmt -check` / `validate` / `plan` / `apply` — 13 resources, exit 0
- [x] Instance `i-0bb1a9a6c1da0bc32` (Ubuntu 24.04.5, `t3.micro`, `eu-north-1a`), EIP `51.21.136.85`
      — replaced twice during Phase 10 (see there); the EIP is unchanged
- [x] SSH verified from this host on port 443 (`ssh -p 443 … whoami` → `ubuntu`, exit 0)
- [x] HTTP landing page verified: `200`, 5239 bytes, `<title>DukaFlow — Deployed on AWS</title>`
- [x] UFW active (deny inbound, allow 22/80/443) and fail2ban `sshd` jail running
- [x] `cloud-init status --long` → `done`, `errors: []`
- [x] SSM agent `Online` (keyless fallback via `aws ssm send-command`)
- [x] Multi-CIDR allow-list (`ssh_cidrs`) rendered as dynamic rules for ports 22 and 443
- [x] `npm run infra:ssh-cidr` verified (`-Show` lists rules, dry run detects an already-allowed IP)
- [x] `aws ssm send-command` returned `Success` (`port 22`, `port 443`, nginx `active`)
- [x] Scoped IAM user `dukaflow-deployer` + `deployer-policy.json`, keys stored in the `[dukaflow]`
      profile (never printed); `terraform plan` with that profile → **No changes**

## Phase 7 — Cloud storage and networking (task 4)

- [x] Private, versioned S3 bucket `dukaflow-assets-792065180212-eu-north-1` (SSE-S3, TLS-only policy)
- [x] Block Public Access 4/4, `BucketOwnerEnforced`, lifecycle rules (abort 7 d, noncurrent 30 d)
- [x] S3 gateway VPC endpoint `vpce-0de3187c6fae77cb3` on the public route table, scoped to the bucket
      — **removed in Phase 10**: it starved ECR layer downloads (`403` on the AWS-owned layer bucket)
- [x] IAM moved from inline policy to managed `dukaflow-deploy` (inline exceeded the 2 KB limit)
- [x] `npm run infra:s3-demo` — upload, metadata, presign, anonymous 403, versions, CLI download: all PASS

## Phase 8 — Infrastructure as code (task 5)

- [x] Stack split into `modules/{network,security,compute,storage}` with `envs/dev` composing them
- [x] 19 resources relocated with `moved` blocks — plan showed `0 to add, 0 to change, 0 to destroy`
- [x] Remote state: `bootstrap/` created `dukaflow-tfstate-…` (versioned, SSE, TLS-only) and the
      `dukaflow-tfstate-lock` DynamoDB table; state migrated and local file removed
- [x] IAM split into two managed policies (`dukaflow-deploy`, `dukaflow-state`) to stay under limits
- [x] `terraform plan` with the S3 backend → **No changes**; state object 57 KB in S3
- [x] `terraform graph` committed as `docs/diagrams/infrastructure.dot`; contracts in
      `docs/INFRASTRUCTURE.md`

## Phase 9 — Documentation

- [x] README, PROJECT_OVERVIEW, ARCHITECTURE, DATABASE_DESIGN, API_DOCUMENTATION, SETUP_GUIDE,
      TESTING, DEVOPS_DEPLOYMENT, infrastructure/README
- [x] Final test results recorded above (40 passing) and in `docs/TESTING.md`

## Phase 10 — CI/CD pipeline with cloud integration (task 6)

- [x] `.github/workflows/deploy.yml`: `test` → `build` (OIDC → ECR → S3 bundle) → `deploy` → `smoke`
- [x] OIDC role `dukaflow-ci` trusted on the immutable subject
      `repo:Levyn71@155788670/DukaFlow@1495149826` for `refs/heads/main` and `environment:production`
- [x] Three images published per commit (`backend`, `frontend`, `migrate`, tag `sha-<sha>`) and a
      self-contained bundle at `s3://dukaflow-artifacts-…/releases/<sha>/bundle.tgz`
- [x] Deploy through SSM `send-command` only — no inbound SSH key in CI. The command hands the work to
      `systemd-run --unit=dukaflow-deploy --collect --no-block` so the SSM invocation returns instead
      of being cut off by the 1-hour document limit
- [x] VM runtime (Docker 29.10.2, Compose 5.8.1, 4 GB swap, `/opt/dukaflow/.env` from SSM
      Parameter Store) provisioned by `deploy/vm-bootstrap.sh` via SSM
- [x] Disk sizing root-caused: 8 GB volume → `no space left on device` extracting layers; raised to
      20 GB (`root_volume_size`) and verified with `df -h`
- [x] Instance right-sized `t3.micro` → `t3.small` after the SSM worker was OOM-killed mid-pull
- [x] Run `49821853789` — **success**, 5 m 23 s: build, push, deploy, migration, health check
- [x] Second run `49864713995` — **success**, 4 m 08 s; confirmed over SSM that the host runs
      `sha-3017e684…` for backend and frontend and logged `health ok after 2 attempt(s)`
- [x] Live: <http://51.21.136.85:8080> serves the SPA; `/api/health` →
      `{"data":{"status":"ok","uptimeSeconds":75,"database":"up","databaseLatencyMs":1}}`
- [x] Pipeline contract documented in `docs/CICD.md` (including the SSH-free deploy and rollback path)

## Phase 11 — Site reliability engineering (task 7)

- [x] `prom-client` in the API: `GET /metrics` on the compose network only, bounded route labels,
      `dukaflow_db_up` / `dukaflow_db_query_duration_seconds` / `dukaflow_build_info` + 2 tests
      (**42 tests passing**, 7 files)
- [x] Prometheus 2.55 (7 d / 1.5 GB retention), Alertmanager 0.27, Grafana 11.3, node-exporter,
      cAdvisor and blackbox-exporter in a separate `dukaflow-monitoring` Compose project
- [x] Six scrape targets verified `up` (backend, node, cadvisor, prometheus, blackbox ×2)
- [x] 18 alert rules with severity, impact description and runbook link; SLO burn-rate recording
      rules; `Watchdog` heartbeat routed to a null receiver
- [x] Inhibition proven in drill 2: a database outage produced **one** alert, not three
- [x] Dashboards provisioned as code (`Service Overview`, `Infrastructure & Containers`)
- [x] Nothing exposed publicly: Grafana `127.0.0.1:3000` behind `npm run monitor:tunnel` (SSM);
      Alertmanager config rendered from a `.tpl` with the Slack URL from SSM only
- [x] Deploy integration is non-fatal and idempotent (`monitoring-setup.sh` after the health check;
      its own Compose project; `promtool`/`amtool` validation before start)
- [x] `canary.yml` external probe (15 min) opening/closing a GitHub `incident` issue
- [x] Memory budget measured with all six containers: **~238 MB**, ~1.0 GB still available
- [x] Game day executed: **BackendDown** at +2 m 13 s, **DatabaseDown** at +1 m 12 s, both resolved
      without manual intervention; full timeline in `docs/SRE.md#9-game-day--2026-12-17-executed`
- [x] `docs/SRE.md`: SLOs (99 % availability, 7 h 12 m budget), severity matrix, runbooks per alert,
      rollback procedure, blameless postmortem template + a sample
- [ ] Slack delivery: waiting for the webhook (`npm run monitor:secrets`) — the only untested link

## Phase 12 — Linux virtualization (task 8)

- [x] Hyper-V confirmed as the host hypervisor: `vmms` running, `HypervisorPresent=True`, VBS active;
      no feature install or reboot needed
- [x] Guest built from the Ubuntu 24.04.5 cloud image (qcow2 → VHD via VirtualBox, which reads qcow2
      offline), seeded by cloud-init through a **CIDATA** VHD — no console interaction
- [x] Internal switch `dukaflow-nat` + `New-NetNat`; guest static `192.168.100.10/24`
- [x] **2 vCPU**, **dynamic memory 2048 MB floor / 4096 MB ceiling**, `openssh-server`,
      `qemu-guest-agent`, checkpoint `baseline`
- [x] SSH verified: `ubuntu@dukaflow-lab`, Ubuntu 24.04.5 LTS, kernel 6.8.0-155, `nproc`=2,
      `free -m` = 1902 MB, `systemd-detect-virt` = **microsoft**
- [x] Two host-specific failures diagnosed from the Hyper-V VMMS log and worked around:
      `New-VM -VHDPath` was rolled back (create diskless + `Add-VMHardDiskDrive`), and Generation 2
      power-cycled at boot (build as Generation 1 — the image is hybrid)
- [x] Disk pressure handled honestly: `pagefile.sys` grew to 12 GB, so the VM keeps the image's
      3.5 GB disk; growing it to 12 GB is documented in `docs/VIRTUALIZATION.md`
- [x] Scripts: `hyperv-preflight`, `disk-reclaim`, `invoke-provision`, `provision-elevated`,
      `vm-status`, `vm-ssh`, `vm-teardown`; docs in `docs/VIRTUALIZATION.md`

## Commands verified on this machine

| Command | Result |
| --- | --- |
| `npm --prefix backend install` | 126 runtime + dev packages installed |
| `npx prisma generate` | Client generated (Prisma 7.10.1) |
| `npx tsc --noEmit` / `tsc` | Exit 0 |
| `npm --prefix backend run lint` | Exit 0 |
| `npm --prefix frontend run build` | Exit 0 (1.22 MB JS bundle, 357 kB gzip) |
| `npm --prefix frontend run lint` | Exit 0 |
| `.\scripts\setup-env.ps1` | `backend/.env` created with random secrets |
| `.\scripts\setup-db.ps1` (5433) | Role `dukaflow` + both databases created, ownership verified |
| `npm run db:local:init` (fallback) | PG19 cluster on 5440; both databases created |
| `npx prisma migrate deploy` | Both migrations applied |
| `npm --prefix backend run db:seed` | 8 categories, 28 products, 61 movements, 2 users |
| `npx vitest run` | 6 files, 40 tests passed (~34s) |
| `GET /api/health` (5050) | `status=ok, database=up` |
| Login + `/dashboard/overview` | ADMIN session; 28 products, 800 units, KES 144,125.00 |
| `docker compose build --no-cache` | 3 images built (frontend 94.7 MB, backend 767 MB, migrate 1.22 GB) |
| `docker compose up -d` | db/backend/frontend healthy, migrate exit 0 |
| Frontend container + host checks | `index.html` served; `/api/health` ok via Nginx proxy; login ADMIN |
| `terraform init` (envs/dev) | Provider `v6.75.0` reused from lock file |
| `terraform validate` / `fmt -check` | Valid configuration, no formatting changes |
| `terraform apply` (first stack) | 13 resources; instance `i-0bb1a9a6c1da0bc32`, EIP `51.21.136.85` |
| `terraform plan` after module refactor | 19 `has moved to` lines, `0 to add, 0 to change, 0 to destroy` |
| `terraform init -migrate-state` | S3 backend active; state object 57 KB, local tfstate removed |
| `terraform plan` (S3 backend) | `No changes. Your infrastructure matches the configuration.` |
| `terraform state list` | 22 entries (20 managed + 2 data sources) |
| `ssh -p 443 … ubuntu@51.21.136.85` | `whoami` → `ubuntu`, exit 0; sshd listening on 22 and 443 |
| `GET http://51.21.136.85` | `200`, 5239 bytes, title `DukaFlow — Deployed on AWS` |
| `npm run infra:ssh-cidr -- -Show` | Lists `ssh_cidrs` plus live rules for 22 and 443 |
| `npm run infra:ssh-cidr -- -DryRun` | Detects the IP is already covered; no tfvars change |
| `aws ssm send-command` (RunShellScript) | `Success`; `port 22`, `port 443`, UFW 22/443/80, nginx `active` |
| `npm run infra:aws-profile` | User `dukaflow-deployer`, policy attached, profile `[dukaflow]` written |
| `aws sts get-caller-identity --profile dukaflow` | `arn:aws:iam::792065180212:user/dukaflow-deployer` |
| `terraform plan` (`AWS_PROFILE=dukaflow`) | `No changes. Your infrastructure matches the configuration.` |
| `terraform apply` (S3 + endpoint) | `8 added` — bucket, 6 config resources, gateway endpoint |
| `npm run infra:s3-demo` | 6 PASS: upload, AES256, metadata, presign checksum, anonymous 403, CLI download |
| `get-public-access-block` / `get-bucket-encryption` | 4× `true`; `AES256`, `BucketKeyEnabled: true` |
| `get-bucket-versioning` / `list-object-versions` | `Enabled`; 3 versions after overwrites |
| PowerShell AST parse of both scripts | No syntax errors |
| `gh workflow run deploy.yml` → `gh run list` | Run `49821853789`, `completed` / `success`, 5 m 23 s |
| `gh run view 49821853789 --json jobs` | All four jobs `success`: Lint/build/test, Build images and publish bundle, Deploy to EC2, Smoke test |
| `gh run view 49864713995 --json jobs` | Second run (docs commit) also all four jobs `success`, 4 m 08 s |
| `docker ps` on the VM (via SSM) | backend and frontend run `…:sha-3017e684e4ac…` — the commit being documented |
| `/var/log/dukaflow-deploy.log` | `health ok after 2 attempt(s)`; `{"status":"ok","database":"up","uptimeSeconds":10}` |
| `GET http://51.21.136.85:8080` | `200`; `<title>DukaFlow — Take Control of Your Stock</title>` |
| `GET http://51.21.136.85:8080/api/health` | `status: ok`, `database: up` (`databaseLatencyMs: 1`) |
| `terraform state list` (after task 6) | 43 entries (40 managed + 3 data sources) |
| `gh run view` head SHA | `8e2f676` — the commit currently on `main` |

## Known constraints

- **Database:** development and tests use the shared PostgreSQL 19 service on 5433
  (`dukaflow_dev` / `dukaflow_test`, role `dukaflow`). `npm run db:local:init` remains available as
  an isolated 5440 fallback if those credentials are ever unavailable.
- Containers verified on this machine; PostgreSQL 18+ images require the volume at
  `/var/lib/postgresql` (documented in DEVOPS_DEPLOYMENT.md).
- **Cloud:** one AWS VM in `eu-north-1` exists (see Phases 6 and 10), running the Docker stack behind
  the Elastic IP. It is a demo/assessment resource with **no headroom**: a single `t3.small`, a 20 GB
  root volume and no second node, so a heavier workload or a full re-pull can still exhaust it.
  `terraform apply` is manual (no drift detection in the pipeline). AWS CLI credentials came from
  `aws login` (root console session), so switch to IAM Identity Center before repeatable use. Run
  `terraform destroy` in `infrastructure/envs/dev` to stop the charges.

- **Rotating admin IP:** the carrier changed the public address several times in one session. The
  allow-list accepts multiple CIDRs and `npm run infra:ssh-cidr` refreshes it with the current IP;
  without that, SSH (22/443) is blocked while HTTP keeps working.
- Password self-service is not implemented; an admin creates accounts with temporary passwords.
- The frontend bundle includes Recharts in the main chunk; route-level code splitting is a
  recommended improvement, not a defect.
