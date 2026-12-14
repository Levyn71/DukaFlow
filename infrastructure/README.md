# Infrastructure

## `aws-dev/` — deployed 2026-12-14 (verified)

A single Ubuntu VM behind an Elastic IP, provisioned with Terraform and configured by cloud-init.
This stack exists to satisfy the cloud-engineering task (VM + SSH + firewall + cloud-init + static
IP + web server). It serves a branding landing page; the DukaFlow application itself still runs via
Docker Compose locally.

| Item | Value |
| --- | --- |
| Region / AZ | `eu-north-1` / `eu-north-1a` |
| Instance | `i-0bb1a9a6c1da0bc32` — `t3.micro`, Ubuntu 24.04.5 LTS (`ami-0c493332ee719c860`) |
| Elastic IP | `51.21.136.85` (`eipalloc-0340f8239da6fe5ce`) |
| Security group | `sg-04ac153791594ae70` — 22 + 443 from every `ssh_cidrs` entry (`197.156.190.0/24` carrier NAT), 80 from `0.0.0.0/0` |
| Access | `ssh -p 443 -i ~/.ssh/dukaflow-vm ubuntu@51.21.136.85` (or `-p 22` on networks that allow it) |
| Keyless shell | `aws ssm start-session --target i-0bb1a9a6c1da0bc32` |
| Landing page | <http://51.21.136.85> |
| Instance profile | `dukaflow-vm-profile` (SSM core) for keyless command execution |

Why SSH also listens on 443: this network blocks outbound TCP 22 (verified — `github.com:22`
unreachable while `:443` works). Both ports are restricted to `ssh_cidrs`, so neither is public SSH.
When the carrier rotates the address, refresh the allow-list in one step:

```powershell
npm run infra:ssh-cidr            # current IP -> ssh_cidrs, then apply the security group
npm run infra:ssh-cidr -- -Show   # print the live rules
npm run infra:ssh-cidr -- -Cidr 203.0.113.10/32   # allow a reviewer as well
```

```powershell
cd infrastructure/aws-dev
terraform init
terraform plan
terraform apply        # creates ~13 resources, ~€8-14/month
terraform output
terraform destroy      # removes the instance and releases the Elastic IP
```

Files:

```
aws-dev/
├── versions.tf        provider + default tags
├── variables.tf       region, sizes, CIDRs, key path
├── terraform.tfvars   non-secret values (region eu-north-1, admin /32)
├── network.tf         VPC 10.20.0.0/16, public subnet, IGW, route table
├── security.tf        security group (22/443 admin-only, 80 public)
├── ec2.tf             AMI lookup, key pair, instance, cloud-init user data
├── eip.tf             Elastic IP attached to the instance
├── iam.tf             instance role + SSM core policy + instance profile
├── cloud-init.yaml.tpl  Nginx, landing page, UFW, fail2ban, SSH hardening
├── landing/index.html   branded page served by Nginx
└── outputs.tf         instance id, public IP, SSH command, URL
```

State stays local (`terraform.tfstate`, git-ignored). Before any shared/production use, move state
to S3 with DynamoDB locking.

## Credentials

`scripts/setup-aws-profile.ps1` creates IAM user `dukaflow-deployer`, attaches
`deployer-policy.json` (EC2/VPC/EIP, the `dukaflow-*` instance role, SSM operations,
`sts:GetCallerIdentity`), and stores the key in the `[dukaflow]` profile without printing it.

```powershell
npm run infra:aws-profile
$env:AWS_PROFILE = 'dukaflow'; Remove-Item Env:\AWS_ACCESS_KEY_ID, Env:\AWS_SECRET_ACCESS_KEY, Env:\AWS_SESSION_TOKEN
terraform plan     # verified: No changes
```

Environment credentials win over `--profile`, so clear them first. `aws login` (console session) is
only needed to bootstrap the user or as break-glass.


## Storage and networking

| Item | Value |
| --- | --- |
| Bucket | `dukaflow-assets-792065180212-eu-north-1` (`s3.tf`) |
| Access | private: Block Public Access (4/4), `BucketOwnerEnforced`, TLS-only bucket policy |
| Encryption | SSE-S3 `AES256`, bucket key enabled |
| Versioning / lifecycle | enabled; abort incomplete multipart 7 d, expire noncurrent versions 30 d |
| VPC endpoint | `vpce-0de3187c6fae77cb3` — S3 gateway on `rtb-0ff58eabcec0165ec`, policy limited to the bucket |
| Demo | `npm run infra:s3-demo` (upload → head → presign → anonymous 403 → versions → CLI download) |

```powershell
aws s3 ls s3://dukaflow-assets-792065180212-eu-north-1/demo/ --profile dukaflow
aws s3 presign s3://dukaflow-assets-792065180212-eu-north-1/demo/sample.txt --expires-in 300 --profile dukaflow
```

## Not built

No ECR, RDS, S3, ALB, DNS, Prometheus or Grafana resources exist. `docs/DEVOPS_DEPLOYMENT.md`
describes the intended path for those and marks them as not deployed.

