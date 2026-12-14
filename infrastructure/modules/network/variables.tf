variable "project" {
  description = "Name prefix for every resource."
  type        = string
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC."
  type        = string
  default     = "10.20.0.0/16"
}

variable "subnet_cidr" {
  description = "CIDR block for the public subnet."
  type        = string
  default     = "10.20.1.0/24"
}

variable "availability_zone_index" {
  description = "Index into the available AZ list (0 = first AZ)."
  type        = number
  default     = 0
}
