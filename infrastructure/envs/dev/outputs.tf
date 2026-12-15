output "instance_id" {
  description = "EC2 instance id."
  value       = module.compute.instance_id
}

output "public_ip" {
  description = "Static Elastic IP."
  value       = module.compute.public_ip
}

output "security_group_id" {
  description = "Security group attached to the instance."
  value       = module.security.security_group_id
}

output "ssh_command" {
  description = "SSH command using the local private key."
  value       = module.compute.ssh_command
}

output "web_url" {
  description = "Landing page URL."
  value       = "http://${module.compute.public_ip}"
}

output "vpc_id" {
  description = "VPC id."
  value       = module.network.vpc_id
}

output "subnet_id" {
  description = "Public subnet id."
  value       = module.network.subnet_id
}

output "route_table_id" {
  description = "Public route table id."
  value       = module.network.route_table_id
}

output "availability_zone" {
  description = "AZ used by the subnet."
  value       = module.network.availability_zone
}

output "bucket_name" {
  description = "Assets bucket name."
  value       = module.storage.bucket_name
}

output "bucket_arn" {
  description = "Assets bucket ARN."
  value       = module.storage.bucket_arn
}

output "s3_endpoint_id" {
  description = "S3 gateway endpoint id."
  value       = aws_vpc_endpoint.s3.id
}

output "app_url" {
  description = "Public URL of the deployed application."
  value       = "http://${module.compute.public_ip}:8080"
}

output "artifacts_bucket" {
  description = "Bucket holding CI release bundles."
  value       = aws_s3_bucket.artifacts.bucket
}

output "ecr_repository_urls" {
  description = "ECR repository URLs keyed by image name."
  value       = { for name, repo in aws_ecr_repository.app : name => repo.repository_url }
}

output "ci_role_arn" {
  description = "Role GitHub Actions assumes through OIDC."
  value       = aws_iam_role.ci.arn
}
