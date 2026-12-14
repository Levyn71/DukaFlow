# Gateway endpoint: the instance reaches S3 over the AWS backbone instead of the IGW.
resource "aws_vpc_endpoint" "s3" {
  vpc_id            = aws_vpc.main.id
  service_name      = "com.amazonaws.${var.region}.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = [aws_route_table.public.id]

  # Only this bucket is reachable through the endpoint.
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "AllowDukaflowAssetsOnly"
      Effect    = "Allow"
      Principal = "*"
      Action    = "s3:*"
      Resource = [
        aws_s3_bucket.assets.arn,
        "${aws_s3_bucket.assets.arn}/*",
      ]
    }]
  })

  tags = { Name = "${var.project}-s3-endpoint" }
}
