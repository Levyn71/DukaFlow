output "instance_id" {
  description = "EC2 instance id."
  value       = aws_instance.vm.id
}

output "public_ip" {
  description = "Static Elastic IP."
  value       = aws_eip.vm.public_ip
}

output "web_url" {
  description = "Landing page URL."
  value       = "http://${aws_eip.vm.public_ip}"
}

output "ssh_command" {
  description = "SSH command using the local private key."
  value       = "ssh -i ~/.ssh/dukaflow-vm ubuntu@${aws_eip.vm.public_ip}"
}

output "security_group_id" {
  description = "Security group attached to the instance."
  value       = aws_security_group.web.id
}
