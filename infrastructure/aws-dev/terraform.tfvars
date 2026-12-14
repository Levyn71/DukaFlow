# Non-secret deployment values. Credentials come from the AWS CLI profile.

region        = "eu-north-1"
instance_type = "t3.micro"

# Admin IPs allowed to reach SSH (22 and 443). Mobile carriers rotate addresses,
# so this is the current NAT range; tighten to a single /32 on a stable connection.
ssh_cidr = "197.156.190.0/24"

http_cidr        = "0.0.0.0/0"
root_volume_size = 8
