output "vpc_id" {
  description = "VPC id."
  value       = aws_vpc.main.id
}

output "subnet_id" {
  description = "Public subnet id."
  value       = aws_subnet.public.id
}

output "route_table_id" {
  description = "Public route table id, used for gateway endpoints."
  value       = aws_route_table.public.id
}

output "availability_zone" {
  description = "AZ the subnet lives in."
  value       = aws_subnet.public.availability_zone
}
