# Infrastructure

Terraform stack for the DukaFlow assessment: a Linux VM behind a static IP, its network, security
group, storage bucket and the state backend that manages them.

## Layout

```
infrastructure/
├── modules/
│   ├── network/    VPC 10.20.0.0/16, public subnet, IGW, route table + association
│   ├── security/   security group (dynamic SSH CIDRs on 22/443, HTTP 80)
│   ├── compute/    AMI lookup, key pair, IAM role/profile + SSM, EC2, Elastic IP, cloud-init
│   └── storage/    assets bucket, PAB, ownership, SSE, versioning, lifecycle, TLS policy
├── envs/dev/       module wiring, S3 gateway endpoint, outputs, backend config, tfvars
├── bootstrap/      state bucket + DynamoDB lock table (local state, run once)
└── policies/       managed IAM policies for the dukaflow-deployer user
```

## Deployed state (verified 2026-12-14)

| Item | Value |
| --- | --- |
| Instance | `i-0bb1a9a6c1da0bc32` — `t3.micro`, Ubuntu 24.04.5 LTS, `eu-north-1a` |
| Elastic IP | `51.21.136.85` → <http://51.21.136.85> |
| Security group | `sg-04ac153791594ae70` — 22 + 443 from `ssh_cidrs`, 80 from `0.0.0.0/0` |
| VPC / subnet | `vpc-07ee4f2ef561f3588` / `subnet-02882cf073d611157` (`rtb-0ff58eabcec0165ec`) |
| Assets bucket | `dukaflow-assets-792065180212-eu-north-1` (private, versioned, AES256) |
| S3 endpoint | `vpce-0de3187c6fae77cb3` — gateway, policy limited to the bucket |
| State | `s3://dukaflow-tfstate-792065180212-eu-north-1/envs/dev/terraform.tfstate` + DynamoDB `dukaflow-tfstate-lock` |

## Commands

```powershell
# one-time: state backend
cd infrastructure/bootstrap
terraform init
terraform apply

# daily work
cd infrastructure/envs/dev
terraform init -backend-config=backend.hcl
terraform plan
terraform apply
terraform output

# teardown (VM + EIP + bucket + endpoint). Empty the bucket first.
terraform destroy
```

Credentials: `AWS_PROFILE=dukaflow` (created by `npm run infra:aws-profile`). Environment variables
such as `AWS_ACCESS_KEY_ID` override a profile, so unset them first.

## Notable decisions

- **Modules with contracts.** Every module exposes only what the parent needs (`vpc_id`, `subnet_id`,
  `route_table_id`, `security_group_id`, `instance_id`, `public_ip`, `bucket_arn`). The gateway
  endpoint lives in `envs/dev` so its three inputs are visibly cross-module.
- **`moved` blocks, not recreation.** The stack started as a flat root; 19 resources were relocated
  with `moved {}` and the preceding plan showed `0 to destroy`.
- **SSH on 22 and 443.** This ISP blocks outbound 22, so both ports are open to `ssh_cidrs` and
  refreshed by `npm run infra:ssh-cidr` when the carrier rotates the address.
- **Remote state with locking.** Local state was migrated to S3 with DynamoDB locking; the local
  file was removed after the S3 object was confirmed.

Details and dependency explanations: [`../docs/INFRASTRUCTURE.md`](../docs/INFRASTRUCTURE.md).

## Not built

No ECR, RDS, ALB, DNS, Prometheus or Grafana resources exist. `docs/DEVOPS_DEPLOYMENT.md` describes
the intended path and marks those as not deployed.
