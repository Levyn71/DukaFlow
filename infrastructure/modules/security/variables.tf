variable "project" {
  description = "Name prefix for the security group."
  type        = string
}

variable "vpc_id" {
  description = "VPC the security group belongs to."
  type        = string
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

variable "app_port" {
  description = "Port the deployed application listens on (0 disables the rule)."
  type        = number
  default     = 8080
}

variable "app_cidr" {
  description = "CIDR allowed to reach the application port."
  type        = string
  default     = "0.0.0.0/0"
}

