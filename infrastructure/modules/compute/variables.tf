variable "project" {
  description = "Name prefix for compute resources."
  type        = string
}

variable "instance_type" {
  description = "EC2 instance type."
  type        = string
  default     = "t3.micro"
}

variable "subnet_id" {
  description = "Subnet to launch the instance into."
  type        = string
}

variable "security_group_id" {
  description = "Security group attached to the instance."
  type        = string
}

variable "root_volume_size" {
  description = "Root volume size in GiB."
  type        = number
  default     = 8
}

variable "public_key_path" {
  description = "Local SSH public key installed on the instance."
  type        = string
  default     = "~/.ssh/dukaflow-vm.pub"
}
