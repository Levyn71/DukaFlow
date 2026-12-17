# DevOps and Deployment

## Status first (no fabrication)

| Area | State |
| --- | --- |
| Container images | **Verified 2026-12-13** — both images build and the full stack runs: `docker compose ps` shows db/backend/frontend healthy and migrate exited 0; SPA and `/api` work through Nginx. |
| CI pipeline | `.github/workflows/ci.yml` runs lint/build/test plus image builds on every push; it has run green on GitHub. |
| CD pipeline | **Verified 2026-12-16** — `.github/workflows/deploy.yml` (test → build → deploy → smoke) pushed images to ECR and deployed through SSM. Run `49821853789` finished `success` in 5 m 23 s; `/api/health` reports `status: ok`, `database: up`. Contract and constraints: `docs/CICD.md`. |
| AWS | **Verified 2026-12-16** — one Ubuntu 24.04 EC2 instance (`i-0dd240e80ee4a50d5`, `t3.small`, 20 GB root volume, `eu-north-1a`) with an Elastic IP, provisioned by Terraform from `infrastructure/envs/dev`. Branding page on port 80, containerised app on 8080; SSH on 22/443 from the admin CIDR only. |
| Terraform | Modular stack (`modules/{network,security,compute,storage}` + `envs/dev`): 43 resources in state, `terraform plan` → No changes. State lives in S3 (`dukaflow-tfstate-…`) with DynamoDB locking. |
| Monitoring | Not deployed. Prometheus/Grafana are a documented next step, not a current capability. |

Everything below is the intended path, written so it can be executed deliberately and verified at
each step.

## Container topology

```
frontend (nginx:alpine)  :80   ── published as ${FRONTEND_PORT:-8080}
  ├─ serves the built SPA
  └─ proxies /api/ → backend:5050

backend (node:24-alpine, non-root)  :5050   ── internal only
  └─ connects to db:5432 with the app role

migrate (one-off, build stage)  ── prisma migrate deploy, exits 0

db (postgres:19-alpine)  :5432   ── internal only, volume `db-data`
```

Why this shape:

- **Only the frontend is published.** PostgreSQL and the API are reachable only inside the Compose
  network, so the database is never exposed to the host or the internet.
- **Migrations are a separate one-off service** (`migrate`), not baked into API startup. The API
  image ships without Prisma CLI/dev tooling, and ordering is explicit:
  `db healthy → migrate completed → backend healthy → frontend`.
- **Health checks everywhere.** `pg_isready`, the API's `/api/health` (which probes the database),
  and an Nginx HTTP check. Compose uses `service_healthy` / `service_completed_successfully`
  conditions instead of sleeps.
- **Runtime user is `node`**, not root; Nginx runs with its own unprivileged worker processes.

## Docker commands

```powershell
Copy-Item .env.example .env      # set POSTGRES_PASSWORD, JWT_SECRET, SEED_* (never commit .env)

docker compose build
docker compose up -d
docker compose ps
docker compose logs -f migrate backend
docker compose --profile seed run --rm seed   # optional demo data
docker compose down            # keeps the volume; `down -v` deletes data
```

Verification once Docker is available:

```powershell
docker compose ps                                  # db/backend/frontend healthy, migrate exited 0
Invoke-RestMethod http://localhost:8080/api/health # database: up (through the Nginx proxy)
docker compose exec db psql -U dukaflow -d dukaflow -c '\dt'
```

Container-level checks (prove the app serves from inside the image):

```powershell
docker compose exec frontend wget -qO- http://127.0.0.1/ | Select-Object -First 5
docker compose exec backend  wget -qO- http://127.0.0.1:5050/api/health
docker compose --profile seed run --rm seed
```

Expected: Nginx returns the SPA `index.html`; the API returns `"status":"ok","database":"up"`; the seed
exits with `Seed complete: 8 categories, 28 products, 61 movements, 2 users.` Then sign in at
<http://localhost:8080> and confirm the dashboard KPIs.

Verified 2026-12-13 (Docker 29.10.1, Compose v5.8.1, linux/amd64):

```text
dukaflow-db-1        postgres:19-alpine  Up (healthy)
dukaflow-migrate-1   dukaflow-migrate    Exited (0)
dukaflow-backend-1   dukaflow-backend    Up (healthy)   5050/tcp (internal)
dukaflow-frontend-1  dukaflow-frontend   Up (healthy)   0.0.0.0:8080->80/tcp

frontend image 94.7 MB · backend 767 MB · migrate 1.22 GB
inside frontend: wget http://127.0.0.1/ → index.html
inside backend:  wget http://127.0.0.1:5050/api/health → {"status":"ok","database":"up"}
host:            GET http://localhost:8080/ → 200 (DukaFlow SPA)
host:            GET http://localhost:8080/api/health → status ok, database up
seed:            8 categories, 28 products, 61 movements, 2 users
login (via 8080): ADMIN; dashboard 28 products, 800 units, KES 144,125.00
```

PostgreSQL 18+ images store data under `/var/lib/postgresql/<major>/docker`, so the named volume
must mount at `/var/lib/postgresql` (not `/var/lib/postgresql/data`). This was corrected after the
first startup attempt.

Rebuild after code changes: `docker compose up -d --build backend frontend`.

## Environment variables (Compose)

| Variable | Purpose |
| --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Database bootstrap inside the container |
| `JWT_SECRET` | ≥32 characters; generated locally, stored only in `.env` |
| `FRONTEND_URL` | Allowed browser origin for CORS/origin checks (e.g. `https://dukaflow.example.com`) |
| `COOKIE_SECURE` | `true` when served over HTTPS |
| `FRONTEND_PORT` | Host port for Nginx (default 8080) |
| `SEED_*` | Demo accounts for the optional seed profile |

Compose fails fast if `POSTGRES_PASSWORD` or `JWT_SECRET` is missing (`:?` interpolation), which is
preferable to silently starting with defaults.

## Cloud VM (task 3) — deployed and verified 2026-12-14

Scope: a Linux VM with SSH, a firewall, a cloud-init bootstrap, a static IP and a running web
server. Port 80 keeps the branding page; the same host now runs the containerised DukaFlow stack on
port 8080 (deployed by CI — see `docs/CICD.md`).

| Requirement | Implementation | Evidence observed |
| --- | --- | --- |
| Linux VM | Ubuntu 24.04.5 LTS, `t3.small` (2 GB RAM, 20 GB gp3), `eu-north-1a` | `uname -a` → `Linux ip-10-20-1-45 7.0.0-1021-aws … x86_64`; instance replaced twice during task 6, see `docs/CICD.md` |
| SSH access | ed25519 key `~/.ssh/dukaflow-vm`, password auth disabled, root login disabled | `ssh -p 443 … ubuntu@51.21.136.85 "whoami"` → `ubuntu`, exit 0 |
| Security group | `sg-04ac153791594ae70`: 22 and 443 from every entry in `ssh_cidrs` (currently the carrier NAT range `197.156.190.0/24`), 80 from `0.0.0.0/0`, egress open | `describe-security-groups` output |
| Firewall | UFW active, default deny inbound, allow 22/80/443; fail2ban `sshd` jail enabled | `ufw status verbose`, `fail2ban-client status sshd` |
| cloud-init | `cloud-init.yaml.tpl` installs nginx/ufw/fail2ban/unattended-upgrades, writes the page, hardens SSH | `cloud-init status --long` → `done`, `errors: []`, marker `dukaflow cloud-init complete 2026-12-14T14:17:34Z` |
| Static IP | Elastic IP `51.21.136.85` (`eipalloc-0340f8239da6fe5ce`) associated with the instance | `describe-addresses` shows instance `i-0dd240e80ee4a50d5` |
| Web server | nginx 1.24.0 serving `/var/www/html/index.html` | `curl http://51.21.136.85` → `200`, 5239 bytes, `<title>DukaFlow — Deployed on AWS</title>` |

Two findings worth recording:

1. **Outbound port 22 is blocked by the local ISP.** `github.com:22` is unreachable while `:443`
   works, so SSH on 22 could never succeed from this network. sshd therefore listens on 22 **and**
   443, and the security group allows 443 from the admin CIDR only. On Ubuntu 24.04 the default
   socket activation ignores extra `Port` directives, so cloud-init disables `ssh.socket` and
   enables `ssh.service`.
2. **The admin IP rotates.** The carrier reassigned the address three times in one session
   (`102.214.252.254` → `197.156.190.x`), which silently broke SSH while HTTP kept working.
   `ssh_cidrs` is a list, so several networks can be allowed at once, and
   `npm run infra:ssh-cidr` refreshes it: it detects the current IP, rewrites `terraform.tfvars`,
   and applies only the security group (`terraform apply -target=aws_security_group.web`).
   Use `-Cidr 203.0.113.10/32` to add a reviewer's address and `-Show` to inspect the live rules.
3. **Credentials are scoped, not root.** `npm run infra:aws-profile` creates IAM user
   `dukaflow-deployer`, attaches the managed policies in `infrastructure/policies/`
   (`deployer-policy.json` for EC2/VPC/IAM/SSM, `state-policy.json` for the state bucket and lock
   table), writes the access key straight into the `[dukaflow]` profile and prints only the key id
   prefix. Verified: `aws sts get-caller-identity --profile dukaflow` returns
   `arn:aws:iam::792065180212:user/dukaflow-deployer`, and `terraform plan` with
   `AWS_PROFILE=dukaflow` reports **No changes**.
   Environment variables (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`) override
   a profile, so the scripts clear them first; `aws login` stays the bootstrap path and break-glass
   access. Use `-Rotate` to replace the key.

```powershell
npm run infra:aws-profile                       # create user, policy, profile (idempotent)
aws sts get-caller-identity --profile dukaflow  # expect user/dukaflow-deployer
npm run infra:aws-profile -- -Rotate            # new key, old key deactivated and deleted
```

## Access matrix

| Path | Command | Works from |
| --- | --- | --- |
| SSH, port 22 | `ssh -i ~/.ssh/dukaflow-vm ubuntu@51.21.136.85` | networks that allow outbound 22 |
| SSH, port 443 | `ssh -p 443 -i ~/.ssh/dukaflow-vm ubuntu@51.21.136.85` | carriers that block 22 (this machine) |
| SSM shell (no inbound port) | `aws ssm start-session --target i-0dd240e80ee4a50d5` | any network with HTTPS to AWS |
| SSM one-off command | `aws ssm send-command --instance-ids i-0dd240e80ee4a50d5 --document-name AWS-RunShellScript --parameters 'commands=["uname -a"]'` | any network with HTTPS to AWS |

`SessionManagerPlugin` is installed locally and the agent reports `Online`. Interactive
`start-session` needs a real terminal (it hung when driven from a piped shell), so automated
verification uses `send-command`, which returned `Success` with `port 22` / `port 443` and
`systemctl is-active nginx` → `active`.

If your address changes and SSH times out while HTTP still answers, run:

```powershell
npm run infra:ssh-cidr          # refresh with the current public IP
npm run infra:ssh-cidr -- -Show # inspect the rules without changing anything
```

```powershell
# verify
ssh -p 443 -i ~/.ssh/dukaflow-vm ubuntu@51.21.136.85 "uname -a; systemctl is-active nginx; sudo ufw status"
Invoke-WebRequest http://51.21.136.85 -UseBasicParsing | Select-Object StatusCode

# tear down (removes the instance and releases the Elastic IP)
cd infrastructure/envs/dev; terraform destroy
```

## Cloud storage and networking (task 4) — deployed and verified 2026-12-14

| Requirement | Implementation | Evidence observed |
| --- | --- | --- |
| Storage created | `s3://dukaflow-assets-792065180212-eu-north-1` (`eu-north-1`), provisioned by `infrastructure/modules/storage` via `envs/dev` | `terraform apply` → 8 added (bucket + 6 config resources + endpoint) |
| File upload | `aws s3api put-object` with `ContentType` and custom metadata `sha256` | `PASS put-object`, `size=89`, `version=v8pMHX…`, metadata round-trips |
| Access permissions | All four Block Public Access flags, `BucketOwnerEnforced` (ACLs disabled), TLS-only bucket policy, IAM managed policy scoped to this bucket | `get-public-access-block` → all `true`; `get-bucket-policy` → `DenyInsecureTransport`; anonymous GET → **403**; presigned GET (300 s) → 200 with matching checksum |
| Retrieval via CLI | `aws s3 cp s3://… demo/sample.txt` and `aws s3 presign` | `PASS aws s3 cp download matches the latest content`; `PASS presigned download matches the source checksum` |
| Encryption | SSE-S3 `AES256`, bucket key enabled, SSE-C blocked | `head-object` → `sse=AES256`; `get-bucket-encryption` → `BucketKeyEnabled: true` |
| Versioning | Enabled; overwrite produces a new version | `versions=3` after two demo runs (`list-object-versions`) |
| Lifecycle | Abort incomplete multipart after 7 days, expire noncurrent versions after 30 | `get-bucket-lifecycle-configuration` shows both rules `Enabled` |
| Networking | Instance reaches S3 through the internet gateway; the bucket-scoped gateway endpoint created in task 4 was **removed in task 6** because it blocked ECR layer downloads | `docker pull` failed with `403` from the AWS-owned `prod-eu-north-1-starport-layer-bucket` until the endpoint was deleted |

```powershell
npm run infra:s3-demo        # upload → head → presign → anonymous 403 → versions → CLI download
npm run infra:s3-demo -- -Key demo/other.txt
```

Full observed run:

```text
== Upload to s3://dukaflow-assets-792065180212-eu-north-1/demo/sample.txt
  PASS put-object returned exit 0
== Object metadata (encryption + custom metadata)
  size=89 type=text/plain; charset=utf-8 sse=AES256 version=v8pMHXsROUV10N6JMEpxBYWjBSpDc6gd
  PASS object is encrypted with AES256
  PASS custom sha256 metadata round-trips
== Presigned GET (300 s)
  PASS presigned download matches the source checksum
== Anonymous GET (must be denied)
  status=403
  PASS anonymous access is refused with 403
== Versioning after overwrite
  versions=3
  PASS overwrite created a second version
== Download with the CLI
  PASS aws s3 cp download matches the latest content
All storage checks passed.
```

Notes:

- Access is **never public**: objects are read through IAM or a time-limited presigned URL. Anonymous access returning 403 is the intended result, not a failure.
- The gateway endpoint documented above no longer exists: ECR serves image layers from an AWS-owned bucket, so an endpoint scoped to our bucket produced `403 Forbidden` on every layer. Traffic now uses the internet gateway (see `docs/CICD.md`).
- Cost: a few KB of storage plus a handful of requests — well under $0.01/month.

## AWS deployment as built (task 6)

This outline was written before implementation. Steps 1–3 and 5 are live today: one instance running
the Compose stack from ECR, deployed by CI over SSM. TLS, CloudFront and scheduled backups remain
unimplemented — the app is served over plain HTTP on port 8080.

Target: a single EC2 instance running Docker Compose, PostgreSQL on a volume (or RDS when budget
allows), the SPA served by Nginx, and HTTPS terminated in front of the instance.

1. **Network** — VPC with a public subnet for the instance/ALB; security group allowing 80/443 from
   the internet and 22 only from an administrator IP. No inbound 5432/5050.
2. **Compute** — Ubuntu 24.04 LTS EC2 instance (t3.small is sufficient for the MVP), Docker Engine
   and Compose plugin, release bundle written to `/opt/dukaflow`, `.env` from SSM Parameter Store.
3. **Database** — either the Postgres container with an EBS-backed volume (simplest) or RDS
   PostgreSQL 19 with automated backups and a restricted security group. The app only needs
   `DATABASE_URL`.
4. **TLS** — Caddy or Nginx + Certbot on the instance, or an ALB with ACM. Set `COOKIE_SECURE=true`
   and `FRONTEND_URL` to the HTTPS origin.
5. **Images** — pushed to Amazon ECR by `.github/workflows/deploy.yml` (OIDC, no static keys) and
   pulled on the instance by `deploy/remote-deploy.sh`, which runs the `migrate` service before
   starting the API so the two never race the schema.
6. **S3** — optional; the MVP stores only image URLs. A private bucket plus CloudFront would replace
   the current `imageUrl` text field if uploads become a requirement.
7. **Backups** — nightly `pg_dump` to S3 with a lifecycle policy, plus EBS snapshots. Restore must be
   rehearsed, not assumed.

## Terraform layout (implemented)

```
infrastructure/
├── modules/
│   ├── network/    VPC, public subnet, IGW, route table + association
│   ├── security/   security group (dynamic SSH CIDRs, HTTP)
│   ├── compute/    AMI lookup, key pair, IAM role/profile, EC2, EIP, cloud-init
│   └── storage/    assets bucket and its six configuration resources
├── envs/dev/       module wiring, outputs, backend config, CI OIDC role, ECR
├── bootstrap/      state bucket + DynamoDB lock table (local state, run once)
└── policies/       managed IAM policies for the deploy user
```

Remote state is active: bucket `dukaflow-tfstate-792065180212-eu-north-1`, key
`envs/dev/terraform.tfstate`, DynamoDB table `dukaflow-tfstate-lock`, encryption on. The migration is
documented in `docs/INFRASTRUCTURE.md`, including the `moved` blocks that relocated 19 resources into
modules without recreating them.

Rules still enforced: reviewed `plan` before `apply`, no credentials in `.tf`/`.tfvars`, no `apply`
without explicit approval.

## GitHub Actions

`.github/workflows/ci.yml` currently:

1. starts `postgres:19` as a service container with a health check;
2. installs backend dependencies, generates the Prisma client, lints, builds, and runs Vitest
   against `dukaflow_test`;
3. installs frontend dependencies, lints and builds;
4. builds both Docker images (no push).

A second workflow, `.github/workflows/deploy.yml`, does the deployment. It assumes a GitHub OIDC role
(no stored AWS keys), pushes three images to ECR, uploads a release bundle to S3, sends an SSM command
to the instance, and finally probes `/api/health` from the runner. First verified end-to-end on
2026-12-16: run `49821853789`, `success`, 5 m 23 s. Full walkthrough, IAM matrix, rollback and the
failure modes found on the way: `docs/CICD.md`.

## Observability

**Deployed** (verified 2026-12-17 on `i-0dd240e80ee4a50d5`):

| layer | what runs | where |
| --- | --- | --- |
| Application metrics | `GET /metrics` (prom-client): request counter/histogram by route template, `dukaflow_db_up`, `dukaflow_db_query_duration_seconds`, `dukaflow_build_info`, `process_*` | `dukaflow-monitoring` scrapes `backend:5050/metrics` |
| Host/container | node-exporter (CPU, memory, disk, swap, load), cAdvisor (per-container working set, restarts) | same project |
| Availability probes | blackbox-exporter hitting `http://frontend/` and `http://frontend/api/health` through Nginx | same project |
| Time series | Prometheus 2.55, 7-day retention capped at 1.5 GB, rules in `deploy/monitoring/prometheus/rules/` | `127.0.0.1` only |
| Alerting | Alertmanager 0.27 with severity routing, inhibition and a `Watchdog` heartbeat | `127.0.0.1` only |
| Dashboards | Grafana 11.3 with provisioned datasources and two dashboards (`Service Overview`, `Infrastructure & Containers`) | `127.0.0.1:3000`, reached via `npm run monitor:tunnel` (SSM port-forward) |
| External check | GitHub Actions `canary.yml` every 15 min from outside AWS; opens/closes an `incident` issue | GitHub |

Footprint measured with all six containers up: **~238 MB** (prometheus 93, grafana 56,
alertmanager 46, cadvisor 23, node-exporter 11, blackbox 8), leaving ~1.0 GB available on the
2 GB instance. Every service has a `mem_limit`; logs rotate at 10 MB × 3.

Still application-side only: structured JSON logs (Pino) with redaction, `GET /api/health` for
liveness plus a database probe, Docker health checks, Nginx access logs. Log aggregation (Loki) is
deliberately **not** deployed — it does not fit the memory budget.

Operational contract (SLOs, alert catalogue, runbooks, incident process, game-day record):
[`docs/SRE.md`](SRE.md). Slack delivery needs one secret — see `docs/SRE.md#5-enabling-slack`.

## Security checklist before a public deployment

- [ ] `COOKIE_SECURE=true` and HTTPS only.
- [ ] `FRONTEND_URL` set to the real origin (CORS + CSRF origin check).
- [ ] Unique `JWT_SECRET` and database password per environment.
- [ ] PostgreSQL not reachable from the internet; the app role is not a superuser.
- [ ] Backups scheduled and a restore tested.
- [ ] Rate limits reviewed for expected traffic (the login limiter is per IP).
- [ ] Logs aggregated with retention; no secrets in logs.
- [ ] Dependency updates (`npm audit`, Dependabot/Renovate) on a schedule.

## Rollback strategy

Images are tagged per deploy; rollback is `docker compose up -d` with the previous tag. Migrations
are forward-only in this project: prefer additive changes (new nullable columns, backfill, then
tighten) so the previous application version keeps working during a rollback window.
