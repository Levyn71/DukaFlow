output "state_bucket" {
  description = "Bucket for Terraform state."
  value       = aws_s3_bucket.state.bucket
}

output "backend_config" {
  description = "Contents for envs/dev/backend.hcl."
  value       = <<-EOT
    bucket       = "${aws_s3_bucket.state.bucket}"
    key          = "envs/dev/terraform.tfstate"
    region       = "${var.region}"
    use_lockfile = true
    encrypt      = true
  EOT
}
