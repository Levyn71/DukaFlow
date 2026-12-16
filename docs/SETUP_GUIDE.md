# Setup Guide (Windows PowerShell)

This guide takes a clean Windows machine to a running DukaFlow instance. Commands are written for
Windows PowerShell and were exercised on the development machine (except the Docker section, which
requires Docker Desktop — see the note at the end).

## 1. Prerequisites

| Requirement | Check |
| --- | --- |
| Node.js 24+ | `node --version` |
| npm 11+ | `npm --version` |
| PostgreSQL 19 running | `Get-Service *postgre*` |
| Git (optional) | `git --version` |

The project targets **PostgreSQL 19**. The development machine runs PG19 on port **5433** and PG18
on 5432, which is why the examples use 5433. If your PG19 listens on 5432, pass `-Port 5432` to
`setup-db.ps1`; nothing else changes.

## 2. Install dependencies

```powershell
cd C:\Users\levyn\Documents\DukaFlow
npm --prefix backend install
npm --prefix frontend install
```

## 3. Create `backend/.env`

```powershell
.\scripts\setup-env.ps1
```

This copies `backend/.env.example` to `backend/.env` and replaces the placeholders with random
values for `JWT_SECRET`, `SEED_ADMIN_PASSWORD` and `SEED_STAFF_PASSWORD`. The file is gitignored.
Re-running with `-Force` rotates the secrets.

## 4. Create the role and databases

```powershell
.\scripts\setup-db.ps1
```

You are prompted once for the **postgres superuser password** (hidden input). The script:

1. verifies the server reports PostgreSQL 19;
2. creates/updates the role `dukaflow` (LOGIN, CREATEDB for Prisma's shadow database) with a random
   password;
3. creates `dukaflow_dev` and `dukaflow_test` owned by that role (idempotent);
4. verifies the role can connect to both;
5. writes `DATABASE_URL` and `DATABASE_URL_TEST` into `backend/.env` and the role password into
   `.secrets/db-credentials.txt` (both gitignored).

If you prefer to provision manually:

```sql
CREATE ROLE dukaflow LOGIN PASSWORD '<strong-password>' CREATEDB;
CREATE DATABASE dukaflow_dev OWNER dukaflow;
CREATE DATABASE dukaflow_test OWNER dukaflow;
```

Then set `DATABASE_URL=postgresql://dukaflow:<password>@127.0.0.1:5433/dukaflow_dev?schema=public`
and the matching test URL in `backend/.env`.

### If the postgres superuser password is unavailable

Use the project-local cluster instead — PostgreSQL 19 binaries, no superuser prompt, port 5440:

```powershell
npm run db:local:init   # initdb + start + create both databases + update backend/.env
npm run db:local        # status (script also supports start/stop)
```

Data lives in `.devdata/pg` (gitignored); existing PostgreSQL services are untouched. Use this only
when the shared service's password is unavailable — the development machine currently uses the shared
PG19 service on 5433.

## 5. Migrate and seed

```powershell
npm --prefix backend run db:migrate   # applies prisma/migrations
npm --prefix backend run db:seed      # 8 categories, 28 products, demo movements, 2 users
```

Seed accounts come from `backend/.env`:

- `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` — administrator
- `SEED_STAFF_EMAIL` / `SEED_STAFF_PASSWORD` — staff

Read them with `Get-Content backend\.env | Select-String SEED_` (do not paste secrets into chat or
commit them).

## 6. Run the application

Terminal 1:

```powershell
npm --prefix backend run dev
# DukaFlow API listening on http://localhost:5050
```

Terminal 2:

```powershell
npm --prefix frontend run dev
# Vite on http://localhost:5173
```

The Vite dev server proxies `/api` to port 5050, so the browser uses one origin and the HttpOnly
session cookie works. Open <http://localhost:5173>, sign in, and the dashboard should show seeded
data.

## 7. Verify quickly

```powershell
# Health (no auth required)
Invoke-RestMethod http://localhost:5050/api/health

# Login and keep the session cookie in a variable
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$body = @{ email = $env:ADMIN_EMAIL; password = $env:ADMIN_PASSWORD } | ConvertTo-Json
Invoke-RestMethod -Uri http://localhost:5050/api/auth/login -Method Post -Body $body `
  -ContentType 'application/json' -WebSession $session

# Authenticated call
Invoke-RestMethod http://localhost:5050/api/dashboard/overview -WebSession $session
```

Set `$env:ADMIN_EMAIL` and `$env:ADMIN_PASSWORD` from `backend/.env` first, or use the demo values
you read in step 5.

## 8. Tests

```powershell
npm --prefix backend test
```

The suite refuses to run unless `DATABASE_URL_TEST` contains `dukaflow_test`. It applies migrations
to that database and truncates tables between tests — never against development or production data.

## 9. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `EADDRINUSE :5050` | Another process holds the port (on this machine TunnelBear uses 5000; 5050 is free). Change `PORT` in `backend/.env` and the Vite proxy target. |
| `P1001: Can't reach database server` | PostgreSQL not running, wrong port, or wrong password. Test with `psql -h 127.0.0.1 -p 5433 -U dukaflow -d dukaflow_dev`. |
| `password authentication failed` | Re-run `scripts/setup-db.ps1` (rotates the role password and updates `.env`). |
| `Database "dukaflow_dev" does not exist` | Run the setup script; it creates both databases. |
| Prisma client import errors | `npm --prefix backend run db:generate` (happens automatically on install/migrate). |
| Login succeeds but API calls return 401 | Cookies blocked or requests sent cross-origin without credentials. Use the Vite proxy (default) instead of calling 5050 from the browser. |
| `JWT_SECRET must be at least 32 characters` | `backend/.env` was hand-edited; re-run `scripts/setup-env.ps1 -Force`. |
| Tests report "Refusing to run" | `DATABASE_URL_TEST` missing or not pointing at `dukaflow_test`. |

## 10. Docker

Docker Desktop is installed on the development machine (start it before running Compose) and the flow
below has been run end-to-end — see `DEVOPS_DEPLOYMENT.md` for the recorded output.

```powershell
Copy-Item .env.example .env    # fill in POSTGRES_PASSWORD, JWT_SECRET, SEED_* values
docker compose up -d --build
docker compose --profile seed run --rm seed
docker compose ps
docker compose logs -f backend
docker compose down            # keep the volume; add -v to delete data
```

The UI is exposed on <http://localhost:8080>; PostgreSQL is not published to the host.
