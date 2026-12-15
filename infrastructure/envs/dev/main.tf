module "network" {
  source = "../../modules/network"

  project     = var.project
  vpc_cidr    = "10.20.0.0/16"
  subnet_cidr = "10.20.1.0/24"
}

module "security" {
  source = "../../modules/security"

  project   = var.project
  vpc_id    = module.network.vpc_id
  ssh_cidrs = var.ssh_cidrs
  http_cidr = var.http_cidr
  app_port  = 8080
  app_cidr  = "0.0.0.0/0"
}

module "compute" {
  source = "../../modules/compute"

  project           = var.project
  instance_type     = var.instance_type
  subnet_id         = module.network.subnet_id
  security_group_id = module.security.security_group_id
  root_volume_size  = var.root_volume_size
  public_key_path   = var.public_key_path

  # ECR pull for image deploys; inline policy below covers artifacts + SSM parameters.
  extra_policy_arns = ["arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly"]

  extra_inline_policy_json = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ReadReleaseBundles"
        Effect   = "Allow"
        Action   = ["s3:GetObject"]
        Resource = "${aws_s3_bucket.artifacts.arn}/*"
      },
      {
        Sid      = "ReadAppParameters"
        Effect   = "Allow"
        Action   = ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"]
        Resource = "arn:aws:ssm:${var.region}:${data.aws_caller_identity.current.account_id}:parameter/${var.project}/*"
      }
    ]
  })
}

module "storage" {
  source = "../../modules/storage"

  project     = var.project
  bucket_name = var.bucket_name
}

# Gateway endpoint: the instance reaches S3 over the AWS backbone instead of the IGW.
# Consumes three module outputs, which is what makes the cross-module wiring explicit.
resource "aws_vpc_endpoint" "s3" {
  vpc_id            = module.network.vpc_id
  service_name      = "com.amazonaws.${var.region}.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = [module.network.route_table_id]

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "AllowDukaflowAssetsOnly"
      Effect    = "Allow"
      Principal = "*"
      Action    = "s3:*"
      Resource = [
        module.storage.bucket_arn,
        "${module.storage.bucket_arn}/*",
        aws_s3_bucket.artifacts.arn,
        "${aws_s3_bucket.artifacts.arn}/*",
      ]
    }]
  })

  tags = { Name = "${var.project}-s3-endpoint" }
}

# Address moves: the stack was originally a flat root module. These blocks let
# Terraform re-associate the existing resources instead of replacing them.
moved {
  from = aws_vpc.main
  to   = module.network.aws_vpc.main
}

moved {
  from = aws_subnet.public
  to   = module.network.aws_subnet.public
}

moved {
  from = aws_internet_gateway.igw
  to   = module.network.aws_internet_gateway.igw
}

moved {
  from = aws_route_table.public
  to   = module.network.aws_route_table.public
}

moved {
  from = aws_route_table_association.public
  to   = module.network.aws_route_table_association.public
}

moved {
  from = aws_security_group.web
  to   = module.security.aws_security_group.web
}

moved {
  from = aws_key_pair.vm
  to   = module.compute.aws_key_pair.vm
}

moved {
  from = aws_iam_role.vm
  to   = module.compute.aws_iam_role.vm
}

moved {
  from = aws_iam_role_policy_attachment.ssm
  to   = module.compute.aws_iam_role_policy_attachment.ssm
}

moved {
  from = aws_iam_instance_profile.vm
  to   = module.compute.aws_iam_instance_profile.vm
}

moved {
  from = aws_instance.vm
  to   = module.compute.aws_instance.vm
}

moved {
  from = aws_eip.vm
  to   = module.compute.aws_eip.vm
}

moved {
  from = aws_s3_bucket.assets
  to   = module.storage.aws_s3_bucket.assets
}

moved {
  from = aws_s3_bucket_ownership_controls.assets
  to   = module.storage.aws_s3_bucket_ownership_controls.assets
}

moved {
  from = aws_s3_bucket_public_access_block.assets
  to   = module.storage.aws_s3_bucket_public_access_block.assets
}

moved {
  from = aws_s3_bucket_server_side_encryption_configuration.assets
  to   = module.storage.aws_s3_bucket_server_side_encryption_configuration.assets
}

moved {
  from = aws_s3_bucket_versioning.assets
  to   = module.storage.aws_s3_bucket_versioning.assets
}

moved {
  from = aws_s3_bucket_lifecycle_configuration.assets
  to   = module.storage.aws_s3_bucket_lifecycle_configuration.assets
}

moved {
  from = aws_s3_bucket_policy.assets
  to   = module.storage.aws_s3_bucket_policy.assets
}
