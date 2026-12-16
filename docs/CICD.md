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
| `/opt/dukaflow/remote-deploy.sh` | pull → migrate → up → health check → prune |

Docker Engine, the Compose plugin, a 2 GB swap file and the `.env` are provisioned once by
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

## Known constraints (observed)

- **S3 gateway endpoint policy must stay open** for ECR layer downloads: the layers live in an
  AWS-owned bucket (`prod-<region>-starport-layer-bucket`), so restricting the endpoint to our own
  buckets breaks `docker pull` with `403 Forbidden`. This cost one failed deploy to discover.
- The VM is `t3.micro` (909 MB RAM) with a 2 GB swap file; four containers fit, but there is no
  headroom for a second stack.
- First deploy pulls ~2.3 GB of images; later deploys pull only changed layers and prune after
  success.
