# CI/CD pipeline

Two GitHub Actions workflows deploy DukaFlow to the AWS VM provisioned in `infrastructure/`.

## `deploy.yml` — build, publish, deploy

```
push to main / workflow_dispatch
  │
  ├── test      lint · typecheck · 40 tests (Postgres 19 service)
  ├── build     OIDC → assume dukaflow-ci → docker buildx → ECR (tag sha-<sha>)
  │             bundle (compose + release.env + remote-deploy.sh) → S3 releases/<sha>/bundle.tgz
  ├── deploy    environment: production → SSM send-command on the EC2 instance
  │               aws s3 cp bundle → tar → remote-deploy.sh
  │               (ECR login → compose pull → migrate → up -d → health check)
  └── smoke     curl http://<eip>:8080/api/health
```

`ci.yml` is unchanged and still runs lint/build/test plus image builds on every push.

## Why OIDC instead of stored keys

The workflow requests a short-lived GitHub OIDC token and exchanges it for temporary AWS
credentials (`aws-actions/configure-aws-credentials`). No long-lived AWS secret lives in the repo.

Trust policy (`envs/dev/ci-oidc.tf`) pins the immutable subject GitHub now emits:

```
repo:Levyn71@155788670/DukaFlow@1495149826:ref:refs/heads/main
repo:Levyn71@155788670/DukaFlow@1495149826:environment:production
```

Verified by a diagnostic step that decodes `ACTIONS_ID_TOKEN_REQUEST` and prints the `sub` claim —
if the repository is renamed or transferred, the IDs stay valid while the name changes.

## Deploy contract on the VM

| Path | Purpose |
| --- | --- |
| `/opt/dukaflow/docker-compose.prod.yml` | services from ECR images (`backend`, `frontend`, `migrate`, `db`) |
| `/opt/dukaflow/release.env` | `BACKEND_IMAGE`, `FRONTEND_IMAGE`, `MIGRATE_IMAGE`, `RELEASE_SHA` |
| `/opt/dukaflow/.env` | secrets from SSM Parameter Store (`/dukaflow/dev/*`), written by `deploy/vm-bootstrap.sh` |
| `/opt/dukaflow/remote-deploy.sh` | pull → migrate → up → health check → monitoring → prune |
| `/opt/dukaflow/monitoring/` | monitoring project: compose file, Prometheus rules, Alertmanager template, Grafana provisioning, dashboards |
| `/opt/dukaflow/monitoring-setup.sh` | renders the Alertmanager config, validates it, starts `dukaflow-monitoring` and asserts every target is up |
| `/var/log/dukaflow-deploy.log` | combined deploy log, including the monitoring section |

The monitoring step runs **after** the health check and is **non-fatal**: if it fails, the deploy
still reports success and the log says `WARNING: monitoring setup failed; the application is
unaffected`. Monitoring is a separate Compose project (`dukaflow-monitoring`) so app restarts never
touch it.

The deploy command hands the work to `systemd-run` (so the SSM invocation is not cut off by the
1-hour document limit), then **waits for the unit and returns its exit code**. Without that wait the
job reported `success` even when the detached deploy failed on a full disk (2026-12-17) — the
previous release kept serving, so the smoke test passed and the failure was invisible in CI.
The unit is named `dukaflow-deploy-<sha>`: a fixed name cannot be recreated without `--collect`,
and `--collect` removes the unit before its exit status can be read.

Docker Engine, the Compose plugin, a 4 GB swap file and the `.env` are provisioned once by
`deploy/vm-bootstrap.sh`, executed through SSM (so the instance is never replaced).

Rollback: every release is tagged `sha-<commit>` and stored as `releases/<sha>/bundle.tgz`, so a
previous bundle can be re-deployed by dispatching the workflow at that commit, or on the host by
sourcing an older `release.env`.

## IAM

| Principal | Permissions |
| --- | --- |
| `dukaflow-ci` (OIDC) | `AmazonEC2ContainerRegistryPowerUser` + `s3:PutObject` on artifacts + `ssm:SendCommand`/`GetCommandInvocation` |
| `dukaflow-vm-role` (instance) | `AmazonSSMManagedInstanceCore`, `AmazonEC2ContainerRegistryReadOnly`, `s3:GetObject` on artifacts, `ssm:GetParameter(s)` on `/dukaflow/*` |
| `dukaflow-deployer` (operator) | EC2/VPC/ECR/IAM/SSM/S3 scope in `infrastructure/policies/` |

## Health contract

```
GET http://51.21.136.85:8080/api/health
{"data":{"status":"ok","uptimeSeconds":75,"database":"up","databaseLatencyMs":1}}
```

The deploy script and the smoke job treat any 2xx through the frontend proxy as reachable; the
payload's `database` field is what distinguishes "API up" from "API can reach Postgres". The
authoritative per-release check is the one on the host — `remote-deploy.sh` waits for health after
`up -d` and writes the result to `/var/log/dukaflow-deploy.log`, e.g. `health ok after 2 attempt(s)`
followed by `{"status":"ok","database":"up","uptimeSeconds":10}`. The `smoke` job that follows the
`deploy` job can reach a container that is still being replaced, so treat it as a liveness probe, not
as proof that the new tag is serving.

## Verified run

| Item | Value |
| --- | --- |
| Workflow run | `49821853789` — `completed` / `success`, 5 m 23 s (2026-12-16) |
| Second run | `49864713995` — `success`, 4 m 08 s, after the docs commit; `docker ps` on the host showed both app containers on `sha-3017e684…` |
| Images | `dukaflow-backend`, `dukaflow-frontend`, `dukaflow-migrate` tagged `sha-<sha>` in ECR |
| Bundle | `s3://dukaflow-artifacts-792065180212-eu-north-1/releases/<sha>/bundle.tgz` |
| Instance | `i-0dd240e80ee4a50d5` — `t3.small`, 20 GB root volume, EIP `51.21.136.85` |
| Result | SPA on <http://51.21.136.85:8080> (`<title>DukaFlow — Take Control of Your Stock</title>`), `/api/health` → `status: ok`, `database: up` |

`INSTANCE_ID` is a repository **variable**, not a hard-coded string: replacing the instance only
requires updating the variable, no workflow edit.

## Known constraints (observed)

- **S3 gateway endpoint policy must stay open** for ECR layer downloads: the layers live in an
  AWS-owned bucket (`prod-<region>-starport-layer-bucket`), so restricting the endpoint to our own
  buckets breaks `docker pull` with `403 Forbidden`. This cost one failed deploy to discover; the
  gateway endpoint was removed from this stack as a result.
- **Memory:** the VM is `t3.small` (1.9 GB). On `t3.micro` (909 MB) the SSM document worker was
  OOM-killed mid-pull. `deploy/vm-bootstrap.sh` adds a 4 GB swap file; four containers fit, but
  there is no headroom for a second stack.
- **Disk:** images need ~2.5 GB on top of the OS. An 8 GB root volume fails layer extraction with
  `no space left on device`, so `root_volume_size = 20` in `terraform.tfvars`. Growing an EBS volume
  in place also requires extending the filesystem on the host:

  ```bash
  sudo growpart /dev/nvme0n1 1 && sudo resize2fs /dev/nvme0n1p1
  ```

  On 2026-12-17 repeated deploys plus the monitoring images filled that 20 GB volume; the
  `HostDiskWillFillIn4h` alert predicted it ~1 h 40 m early (see `docs/SRE.md#9-game-day--2026-12-17-executed`).
  `remote-deploy.sh` now prunes unused images after every healthy deploy, prunes before pulling
  when free space is under 4 GB, and refuses to deploy under 2 GB. A 30 GB volume is the sensible
  next step.
- **Do not edit `cloud-init.yaml.tpl` casually:** `user_data_replace_on_change` is enabled, so any
  edit replaces the instance (new id, `/opt/dukaflow` wiped, SSM target stale). Runtime changes
  belong in `deploy/vm-bootstrap.sh` and are applied through SSM.
- **Exported console credentials override the profile:** clear `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN` before running Terraform with the `dukaflow`
  profile, otherwise every call fails with `ExpiredToken`.
- First deploy pulls ~1.5 GB of images; later deploys pull only changed layers and prune after
  success.
- **Path filters behave as expected, with one consequence to remember:** a docs-only push skips
  `deploy.yml` (commits `6d4915e` and `9bca2a7` produced CI runs only), but run `49864713995` did
  deploy because that push also carried `e77baf0` (`terraform.tfvars`, `deployer-policy.json`). The
  pipeline never runs Terraform, so an infra commit in a push with app changes still triggers a build
  and deploy of the app — deploy `infrastructure/` separately, before or after.

