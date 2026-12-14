output "bucket_name" {
  description = "Bucket name."
  value       = aws_s3_bucket.assets.bucket
}

output "bucket_arn" {
  description = "Bucket ARN, used by IAM and endpoint policies."
  value       = aws_s3_bucket.assets.arn
}
