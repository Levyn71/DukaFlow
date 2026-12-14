resource "aws_security_group" "web" {
  name        = "${var.project}-web-sg"
  description = "SSH from the admin CIDR only, HTTP from anywhere"
  vpc_id      = aws_vpc.main.id

  # The description is immutable in AWS; recreate rather than fail if it ever changes.
  lifecycle {
    create_before_destroy = true
  }

  # Port 22 for networks that allow it; 443 for carriers that block outbound 22.
  dynamic "ingress" {
    for_each = toset(var.ssh_cidrs)

    content {
      description = "SSH from ${ingress.value}"
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = [ingress.value]
    }
  }

  dynamic "ingress" {
    for_each = toset(var.ssh_cidrs)

    content {
      description = "SSH over 443 from ${ingress.value}"
      from_port   = 443
      to_port     = 443
      protocol    = "tcp"
      cidr_blocks = [ingress.value]
    }
  }

  ingress {
    description = "HTTP"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = [var.http_cidr]
  }

  egress {
    description = "Outbound for package installs and updates"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "${var.project}-web-sg" }
}
