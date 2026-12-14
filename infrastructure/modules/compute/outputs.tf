output "instance_id" {
  description = "EC2 instance id."
  value       = aws_instance.vm.id
}

output "public_ip" {
  description = "Static Elastic IP."
  value       = aws_eip.vm.public_ip
}

output "eip_allocation_id" {
  description = "Elastic IP allocation id."
  value       = aws_eip.vm.id
}

output "ssh_command" {
  description = "SSH command using the local private key."
  value       = "ssh -i ~/.ssh/${var.project}-vm ubuntu@${aws_eip.vm.public_ip}"
}
