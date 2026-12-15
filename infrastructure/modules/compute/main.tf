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

# SSM access lets operators run commands without inbound SSH.
resource "aws_iam_role" "vm" {
  name = "${var.project}-vm-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = { Name = "${var.project}-vm-role" }
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.vm.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy_attachment" "extra" {
  for_each = toset(var.extra_policy_arns)

  role       = aws_iam_role.vm.name
  policy_arn = each.value
}

resource "aws_iam_role_policy" "extra" {
  count = var.extra_inline_policy_json == "" ? 0 : 1

  name   = "${var.project}-vm-runtime"
  role   = aws_iam_role.vm.id
  policy = var.extra_inline_policy_json
}

resource "aws_iam_instance_profile" "vm" {
  name = "${var.project}-vm-profile"
  role = aws_iam_role.vm.name
}

resource "aws_instance" "vm" {
  ami                         = data.aws_ami.ubuntu.id
  instance_type               = var.instance_type
  subnet_id                   = var.subnet_id
  vpc_security_group_ids      = [var.security_group_id]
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

  depends_on = [aws_iam_instance_profile.vm]
}

resource "aws_eip" "vm" {
  domain   = "vpc"
  instance = aws_instance.vm.id

  tags = { Name = "${var.project}-eip" }
}
