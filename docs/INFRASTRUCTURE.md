# Infrastructure as Code

Terraform defines every AWS resource DukaFlow uses. This document records the layout, the module
contracts, how resources depend on each other, and how state is stored.

- Terraform 1.17.3, AWS provider 6.75.0, region `eu-north-1`
- Entry point: `infrastructure/envs/dev`
- State: `s3://dukaflow-tfstate-792065180212-eu-north-1/envs/dev/terraform.tfstate` + DynamoDB lock

## 1. Layout

```
infrastructure/
├── modules/
│   ├── network/    vpc · subnet · igw · route table · association
│   ├── security/   security group with dynamic SSH CIDRs
│   ├── compute/    ami lookup · key pair · iam role/profile · instance · eip · cloud-init
│   └── storage/    bucket · PAB · ownership · SSE · versioning · lifecycle · TLS policy
├── envs/dev/       main.tf (wiring + moved blocks), ecr.tf, ci-oidc.tf, artifacts.tf, variables, tfvars, backend
├── bootstrap/      state bucket + DynamoDB lock table
└── policies/       dukaflow-deploy and dukaflow-state managed policies
```

## 2. Module contracts

| Module | Inputs | Outputs |
| --- | --- | --- |
| `network` | `project`, `vpc_cidr`, `subnet_cidr`, `availability_zone_index` | `vpc_id`, `subnet_id`, `route_table_id`, `availability_zone` |
| `security` | `project`, `vpc_id`, `ssh_cidrs` (validated), `http_cidr` | `security_group_id`, `ssh_port_cidrs` |
| `compute` | `project`, `instance_type`, `subnet_id`, `security_group_id`, `root_volume_size`, `public_key_path` | `instance_id`, `public_ip`, `eip_allocation_id`, `ssh_command` |
| `storage` | `project`, `bucket_name` | `bucket_name`, `bucket_arn` |

Modules never read each other; `envs/dev` passes outputs to inputs. That keeps the graph acyclic and
makes each module independently testable.

## 3. Resource inventory (from `terraform state list`)

| Module | Resources |
| --- | --- |
| `network` | `aws_vpc.main`, `aws_subnet.public`, `aws_internet_gateway.igw`, `aws_route_table.public`, `aws_route_table_association.public` (+ AZ data source) |
| `security` | `aws_security_group.web` |
| `compute` | `aws_key_pair.vm`, `aws_iam_role.vm`, `aws_iam_role_policy_attachment.ssm`, `aws_iam_instance_profile.vm`, `aws_instance.vm`, `aws_eip.vm` (+ AMI data source) |
| `storage` | `aws_s3_bucket.assets` plus ownership, public access block, encryption, versioning, lifecycle and policy |
| `envs/dev` | `aws_ecr_repository.app` ×3 + lifecycle policies, `aws_s3_bucket.artifacts` (with PAB, ownership, SSE, versioning, lifecycle, policy), `aws_iam_openid_connect_provider.github`, `aws_iam_role.ci` + managed policy attachments, ECR/artifact permissions on the instance role |

43 state entries (40 managed resources plus 3 data sources). The
`aws_vpc_endpoint.s3` created in task 4 was **destroyed in task 6**: its bucket-scoped policy returned
`403` for ECR's AWS-owned layer bucket, breaking `docker pull`.

## 4. Dependencies

```mermaid
graph TD
  VPC[aws_vpc.main] --> SUBNET[aws_subnet.public]
  VPC --> IGW[aws_internet_gateway.igw]
  VPC --> SG[aws_security_group.web]
  VPC --> RT[aws_route_table.public]
  IGW --> RT
  RT --> RTA[route_table_association]
  SUBNET --> RTA
  SUBNET --> EC2[aws_instance.vm]
  SG --> EC2
  AMI[data.aws_ami.ubuntu] --> EC2
  KEY[aws_key_pair.vm] --> EC2
  ROLE[aws_iam_role.vm] --> ATTACH[role_policy_attachment.ssm]
  ROLE --> PROFILE[aws_iam_instance_profile.vm]
  PROFILE --> EC2
  EC2 --> EIP[aws_eip.vm]
  BUCKET[aws_s3_bucket.assets] --> PAB[public_access_block]
  BUCKET --> OWN[ownership_controls]
  BUCKET --> SSE[encryption_config]
  BUCKET --> VER[versioning]
  BUCKET --> LIFE[lifecycle]
  PAB --> POLICY[bucket_policy]
```

Three dependency styles are in use:

1. **Implicit references** (most edges). Terraform creates the VPC before the subnet because the
   subnet interpolates `aws_vpc.main.id`.
2. **Explicit `depends_on`** where no attribute is referenced but order still matters:
   `aws_instance.vm` waits for the instance profile; `aws_s3_bucket_policy` waits for the public
   access block (AWS rejects a policy that could widen access while the PAB is absent).
3. **Cross-module wiring** in `envs/dev`. The security group id flows into `compute`, and the storage
   bucket ARN into both the S3 demo script and the instance role policy — each one proves a module
   boundary that a flat root would have hidden.

The graph is committed as `docs/diagrams/infrastructure.dot` (`terraform graph`); render with
`dot -Tsvg infrastructure.dot -o infrastructure.svg`.

## 5. State

`bootstrap/` creates:

| Resource | Purpose |
| --- | --- |
| `dukaflow-tfstate-792065180212-eu-north-1` | versioned, AES256, PAB 4/4, TLS-only |
| `dukaflow-tfstate-lock` (DynamoDB) | lock table, SSE, point-in-time recovery |

`envs/dev/backend.tf` declares `backend "s3" {}`; `backend.hcl` supplies bucket, key, region, table
and encryption, so no account values live in HCL.

Migration actually performed:

```powershell
cd infrastructure/envs/dev
terraform init -migrate-state -force-copy -backend-config=backend.hcl
terraform plan      # → No changes. Your infrastructure matches the configuration.
aws s3 ls s3://dukaflow-tfstate-792065180212-eu-north-1/envs/dev/
# 2026-12-14 23:38:28   57097   terraform.tfstate
```

The local `terraform.tfstate` was deleted afterwards; the pre-refactor copy is in
`.secrets/state-backup-*.tfstate` (git-ignored).

**Recovery if state is lost:** the bucket is versioned, so restore a previous object version with
`aws s3api copy-object` from that `VersionId`. Never `apply` against an empty state — it would try to
recreate live resources.

## 6. Refactor safety

The stack was originally one flat root module. Relocating resources used `moved` blocks instead of
destroy/recreate:

```text
Plan: 0 to add, 0 to change, 0 to destroy.
# aws_eip.vm has moved to module.compute.aws_eip.vm
# aws_instance.vm has moved to module.compute.aws_instance.vm
# aws_vpc.main has moved to module.network.aws_vpc.main
… 19 moves in total
```

Because the plan contained no `forces replacement`, the instance, Elastic IP, bucket and security
group kept their identities (instance id and `51.21.136.85` unchanged).

## 7. Verification commands

```powershell
cd infrastructure/envs/dev
terraform fmt -check -recursive
terraform validate
terraform plan           # No changes
terraform state list     # 43 entries
terraform output         # instance, IP, app_url, buckets, ECR URLs, ci_role_arn
terraform graph          # DOT graph
```

## 8. Cost and teardown

Roughly €14–18/month (`t3.small`, 20 GB gp3, Elastic IP); the state bucket/table, artifacts bucket and
ECR storage cost cents at this size.

```powershell
cd infrastructure/envs/dev
aws s3 rm s3://dukaflow-assets-792065180212-eu-north-1/demo --recursive
terraform destroy
cd ../bootstrap && terraform destroy   # only when the state is no longer needed
```

## 9. Known limitations

- Terraform flags `dynamodb_table` as deprecated in 1.17 (S3-native `use_lockfile` is newer). DynamoDB
  locking works and is kept for readability; switching is a one-line backend change.
- One environment (`dev`). A `staging` root would reuse the same modules with different tfvars and its
  own state key.
- `apply` is manual with an approved plan; CI only lints, tests and builds images.
- No scheduled drift detection; `terraform plan` is the manual equivalent.

