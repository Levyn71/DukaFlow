output "security_group_id" {
  description = "Security group attached to the instance."
  value       = aws_security_group.web.id
}

output "ssh_port_cidrs" {
  description = "Every CIDR allowed on the SSH ports."
  value       = var.ssh_cidrs
}
