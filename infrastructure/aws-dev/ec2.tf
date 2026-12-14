data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"] # Canonical

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

resource "aws_key_pair" "vm" {
  key_name   = "${var.project}-vm-key"
  public_key = file(pathexpand(var.public_key_path))
}

resource "aws_instance" "vm" {
  ami                         = data.aws_ami.ubuntu.id
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.public.id
  vpc_security_group_ids      = [aws_security_group.web.id]
  key_name                    = aws_key_pair.vm.key_name
  iam_instance_profile        = aws_iam_instance_profile.vm.name
  associate_public_ip_address = true

  user_data = templatefile("${path.module}/cloud-init.yaml.tpl", {
    project      = var.project
    landing_page = base64encode(file("${path.module}/landing/index.html"))
  })
  user_data_replace_on_change = true

  root_block_device {
    volume_size           = var.root_volume_size
    volume_type           = "gp3"
    encrypted             = true
    delete_on_termination = true
  }

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required" # IMDSv2 only
  }

  tags = { Name = "${var.project}-vm" }

  depends_on = [aws_internet_gateway.igw]
}
