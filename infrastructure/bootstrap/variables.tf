variable "region" {
  description = "AWS region for the state bucket and lock table."
  type        = string
  default     = "eu-north-1"
}

variable "project" {
  description = "Project tag value."
  type        = string
  default     = "dukaflow"
}

variable "state_bucket_name" {
  description = "Bucket that holds Terraform state files."
  type        = string
  default     = "dukaflow-tfstate-792065180212-eu-north-1"
}

variable "lock_table_name" {
  description = "DynamoDB table used for state locking."
  type        = string
  default     = "dukaflow-tfstate-lock"
}
