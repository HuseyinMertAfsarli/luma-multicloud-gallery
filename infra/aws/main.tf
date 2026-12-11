terraform {
  required_version = ">= 1.15, < 2.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.23"
    }
  }
}
provider "aws" {
  region                  = "eu-north-1"
  skip_metadata_api_check = true
  allowed_account_ids     = [var.aws_account_id]
}
terraform {
  backend "s3" {
    key          = "aws/terraform.tfstate"
    region       = "eu-north-1"
    encrypt      = true
    use_lockfile = true
  }
}
locals {
  tags           = { Project = "luma", Environment = var.environment }
  processor_name = "luma-${var.environment}-processor"
  table_name     = "luma-${var.environment}-photos"
}
variable "photo_bucket_name" {
  type        = string
  description = "Global private S3 name for Luma originals and derivatives."
  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.photo_bucket_name))
    error_message = "Use a globally unique 3–63 character lowercase bucket name, with letters, digits and hyphens."
  }
}
resource "aws_s3_bucket" "private" {
  bucket        = var.photo_bucket_name
  force_destroy = false
  tags          = local.tags

}
resource "aws_s3_bucket_public_access_block" "private" {
  bucket                  = aws_s3_bucket.private.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_ownership_controls" "private" {
  bucket = aws_s3_bucket.private.id
  rule { object_ownership = "BucketOwnerEnforced" }
}
resource "aws_s3_bucket_server_side_encryption_configuration" "private" {
  bucket = aws_s3_bucket.private.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}
resource "aws_s3_bucket_versioning" "private" {
  bucket = aws_s3_bucket.private.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_policy" "https_only" {
  bucket = aws_s3_bucket.private.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "RequireTLS"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.private.arn, "${aws_s3_bucket.private.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
  depends_on = [aws_s3_bucket_public_access_block.private]
}

resource "aws_s3_bucket_cors_configuration" "photos" {
  bucket = aws_s3_bucket.private.id
  cors_rule {
    allowed_origins = sort(tolist(var.browser_origins))
    allowed_methods = ["GET", "POST"]
    allowed_headers = ["Content-Type"]
    expose_headers  = ["ETag", "x-amz-version-id"]
    max_age_seconds = 600
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "photos" {
  bucket = aws_s3_bucket.private.id
  rule {
    id     = "abandoned-multipart-originals"
    status = "Enabled"
    filter { prefix = "original/" }
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
  rule {
    id     = "noncurrent-display-versions"
    status = "Enabled"
    filter { prefix = "display/" }
    noncurrent_version_expiration { noncurrent_days = 30 }
  }
  rule {
    id     = "noncurrent-thumbnail-versions"
    status = "Enabled"
    filter { prefix = "thumbnails/" }
    noncurrent_version_expiration { noncurrent_days = 30 }
  }
  depends_on = [aws_s3_bucket_versioning.private]
}

resource "aws_dynamodb_table" "photos" {
  name         = local.table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"
  attribute {
    name = "pk"
    type = "S"
  }
  attribute {
    name = "sk"
    type = "S"
  }
  deletion_protection_enabled = true
  tags                        = local.tags
}

resource "aws_cloudwatch_log_group" "processor" {
  name              = "/aws/lambda/${local.processor_name}"
  retention_in_days = 7
  tags              = local.tags
}

resource "aws_lambda_function" "processor" {
  function_name                  = local.processor_name
  role                           = aws_iam_role.processor.arn
  runtime                        = "python3.12"
  architectures                  = ["x86_64"]
  handler                        = "image_processor.handler.lambda_handler"
  filename                       = var.lambda_zip
  source_code_hash               = filebase64sha256(var.lambda_zip)
  timeout                        = 30
  memory_size                    = 512
  reserved_concurrent_executions = var.reserved_concurrency
  environment {
    variables = {
      LUMA_PHOTO_BUCKET = aws_s3_bucket.private.id
      LUMA_PHOTO_TABLE  = aws_dynamodb_table.photos.name
      LUMA_SWEEP_RULE   = aws_cloudwatch_event_rule.sweep.arn
    }
  }
  depends_on = [aws_iam_role_policy.processor]
  tags       = local.tags
}

resource "aws_lambda_function_event_invoke_config" "processor" {
  function_name                = aws_lambda_function.processor.function_name
  maximum_retry_attempts       = 2
  maximum_event_age_in_seconds = 900
}

resource "aws_lambda_permission" "originals" {
  statement_id   = "OnlyLumaBucketMayInvoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.processor.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = aws_s3_bucket.private.arn
  source_account = var.aws_account_id
}

resource "aws_s3_bucket_notification" "originals" {
  bucket = aws_s3_bucket.private.id
  lambda_function {
    lambda_function_arn = aws_lambda_function.processor.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "original/"
  }
  depends_on = [aws_lambda_permission.originals, aws_s3_bucket_versioning.private]
}

resource "aws_cloudwatch_event_rule" "sweep" {
  name                = "luma-${var.environment}-reconcile"
  schedule_expression = "rate(15 minutes)"
  tags                = local.tags
}

resource "aws_lambda_permission" "sweep" {
  statement_id  = "OnlyLumaRuleMayInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.processor.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.sweep.arn
}

resource "aws_cloudwatch_event_target" "sweep" {
  rule      = aws_cloudwatch_event_rule.sweep.name
  arn       = aws_lambda_function.processor.arn
  target_id = "processor"
  retry_policy {
    maximum_event_age_in_seconds = 900
    maximum_retry_attempts       = 1
  }
  depends_on = [aws_lambda_permission.sweep]
}
