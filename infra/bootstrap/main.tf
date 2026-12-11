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

variable "aws_account_id" {
  type        = string
  description = "Approved 12-digit account for the state bucket."
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Supply a 12-digit account ID."
  }
}
variable "state_bucket_name" {
  type        = string
  description = "Dedicated global S3 name for Terraform state."
  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.state_bucket_name))
    error_message = "Use a globally unique 3–63 character lowercase bucket name, with letters, digits and hyphens."
  }
}
resource "aws_s3_bucket" "private" {
  bucket        = var.state_bucket_name
  force_destroy = false
  tags          = { Project = "luma", Purpose = "terraform-state" }
  lifecycle { prevent_destroy = true }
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

resource "aws_s3_bucket_lifecycle_configuration" "state" {
  bucket = aws_s3_bucket.private.id
  rule {
    id     = "retain-recent-state-history"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration {
      noncurrent_days           = 90
      newer_noncurrent_versions = 10
    }
  }
  depends_on = [aws_s3_bucket_versioning.private]
}

output "state_bucket" { value = aws_s3_bucket.private.id }
output "state_keys" {
  value = { bootstrap = "bootstrap/terraform.tfstate", aws = "aws/terraform.tfstate", azure = "azure/terraform.tfstate" }
}
