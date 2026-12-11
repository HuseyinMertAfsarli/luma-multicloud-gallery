resource "aws_iam_role" "processor" {
  name = local.processor_name
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
  tags = local.tags
}

locals {
  table_access = {
    Effect   = "Allow"
    Action   = ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:ConditionCheckItem"]
    Resource = aws_dynamodb_table.photos.arn
  }
  derivative_arns = ["${aws_s3_bucket.private.arn}/display/*", "${aws_s3_bucket.private.arn}/thumbnails/*"]
}

resource "aws_iam_role_policy" "processor" {
  name = "process-and-reconcile"
  role = aws_iam_role.processor.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      local.table_access,
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.processor.arn}:*"
      },
      {
        Effect    = "Allow"
        Action    = ["s3:ListBucketVersions"]
        Resource  = aws_s3_bucket.private.arn
        Condition = { StringLike = { "s3:prefix" = ["original/*", "display/*", "thumbnails/*"] } }
      },
      {
        Effect   = "Allow"
        Action   = ["s3:GetObjectVersion"]
        Resource = "${aws_s3_bucket.private.arn}/original/*"
      },
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject"]
        Resource = local.derivative_arns
      },
      {
        Effect   = "Allow"
        Action   = ["s3:DeleteObjectVersion"]
        Resource = concat(local.derivative_arns, ["${aws_s3_bucket.private.arn}/original/*"])
      }
    ]
  })
}

resource "aws_iam_policy" "future_backend" {
  name        = "luma-${var.environment}-backend"
  description = "Unattached policy for the future federated Azure Functions runtime."
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      local.table_access,
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject"]
        Resource = "${aws_s3_bucket.private.arn}/original/*"
      },
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject"]
        Resource = local.derivative_arns
      }
    ]
  })
  tags = local.tags
}
