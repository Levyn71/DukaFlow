# Non-secret deployment values. Credentials come from the AWS CLI profile.

region        = "eu-north-1"
instance_type = "t3.micro"

# Update this if your public IP changes (mobile connections rotate).
ssh_cidr = "102.214.252.254/32"

http_cidr        = "0.0.0.0/0"
root_volume_size = 8
