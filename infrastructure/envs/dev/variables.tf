variable "region" {
  description = "AWS region to deploy into."
  type        = string
  default     = "eu-north-1"
}

variable "project" {
  description = "Name prefix for every resource."
  type        = string
  default     = "dukaflow"
}

variable "instance_type" {
  description = "EC2 instance type."
  type        = string
  default     = "t3.micro"
}

variable "ssh_cidrs" {
  description = "CIDRs allowed to reach SSH on ports 22 and 443. Empty disables SSH ingress."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for c in var.ssh_cidrs : can(cidrhost(c, 0))])
    error_message = "Each entry must be a valid CIDR block, e.g. 203.0.113.10/32."
  }
}

variable "http_cidr" {
  description = "CIDR allowed to reach HTTP."
  type        = string
  default     = "0.0.0.0/0"
}

variable "public_key_path" {
  description = "Local SSH public key installed on the instance."
  type        = string
  default     = "~/.ssh/dukaflow-vm.pub"
}

variable "root_volume_size" {
  description = "Root volume size in GiB."
  type        = number
  default     = 8
}

variable "bucket_name" {
  description = "Globally unique S3 bucket name for assets."
  type        = string
}

variable "github_repository" {
  description = "owner/repo allowed to assume the CI role through GitHub OIDC."
  type        = string
  default     = "Levyn71/DukaFlow"
}

variable "github_subject_prefix" {
  description = "Immutable OIDC subject prefix: repo:<owner>@<ownerId>/<repo>@<repoId>."
  type        = string
  default     = "repo:Levyn71@155788670/DukaFlow@1495149826"
}
