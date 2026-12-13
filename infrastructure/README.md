# Infrastructure

This directory deliberately contains **no provisioned infrastructure**.

Dockerfiles and `docker-compose.yml` at the repository root are the only delivery assets. No AWS
resources, Terraform state, DNS records or monitoring stacks exist. Do not treat these notes as a
claim that anything has been deployed.

## Intended Terraform layout (when authorised)

```
infrastructure/
├── modules/
│   ├── network/     VPC, public subnet, security groups (80/443 public, 22 restricted)
│   ├── compute/     EC2 instance, IAM instance profile, user data installing Docker
│   └── storage/     S3 bucket for backups/uploads, lifecycle rules, EBS snapshots
├── envs/
│   ├── dev/
│   └── prod/
└── README.md
```

Guidelines:

1. Remote state in S3 with DynamoDB locking; state files are never committed.
2. `terraform fmt`, `terraform validate` and a reviewed `terraform plan` before any `apply`.
3. No credentials in `.tf`/`.tfvars`; use environment variables or an OIDC-assumed role.
4. Separate environments, separate state, separate secrets.
5. No paid resources without explicit owner approval.

## Deployment sequence (documented, not executed)

1. Build and push images to ECR.
2. Provision network and compute with Terraform.
3. Install Docker + Compose on the host.
4. Copy `.env` (never committed) and `docker-compose.yml`, then `docker compose up -d`.
5. Run the one-off `migrate` service, then optionally seed demo data.
6. Put TLS in front (Caddy/ALB) and set `COOKIE_SECURE=true`, `FRONTEND_URL=https://…`.
7. Verify `/api/health`, sign in, record a stock-in, confirm the movement row appears.
8. Schedule backups and test a restore.

See `docs/DEVOPS_DEPLOYMENT.md` for the full explanation and current status.
