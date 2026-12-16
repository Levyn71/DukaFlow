# Non-secret deployment values. Credentials come from the [dukaflow] profile.
region        = "eu-north-1"
instance_type = "t3.small"

# CIDRs allowed to reach SSH (22 and 443). The carrier rotates addresses, so run
# `npm run infra:ssh-cidr` to replace stale /32 entries with your current IP.
# Set to [] to disable inbound SSH entirely and rely on SSM Session Manager.
ssh_cidrs = ["197.156.190.0/24"]

http_cidr        = "0.0.0.0/0"
root_volume_size = 20

bucket_name = "dukaflow-assets-792065180212-eu-north-1"
