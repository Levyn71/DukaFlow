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
  description = "EC2 instance type (t3.micro is enough for a landing page)."
  type        = string
  default     = "t3.micro"
}

variable "ssh_cidr" {
  description = "CIDR allowed to reach SSH (your public IP, or the carrier NAT range if it rotates)."
  type        = string
  default     = "197.156.190.0/24"

  validation {
    condition     = can(cidrhost(var.ssh_cidr, 0))
    error_message = "ssh_cidr must be a valid CIDR block, e.g. 203.0.113.10/32."
  }
}

variable "http_cidr" {
  description = "CIDR allowed to reach HTTP."
  type        = string
  default     = "0.0.0.0/0"
}

variable "public_key_path" {
  description = "Public key installed on the instance (private key stays local)."
  type        = string
  default     = "~/.ssh/dukaflow-vm.pub"
}

variable "root_volume_size" {
  description = "Root volume size in GiB."
  type        = number
  default     = 8
}
