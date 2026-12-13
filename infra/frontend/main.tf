terraform {
  required_version = ">= 1.15, < 2.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.23"
    }
  }
  backend "s3" {
    key          = "frontend/terraform.tfstate"
    region       = "eu-north-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region                  = "eu-north-1"
  skip_metadata_api_check = true
  allowed_account_ids     = [var.aws_account_id]
}

variable "aws_account_id" {
  type        = string
  description = "Project AWS account. Non-secret; the default prevents planning against another account."
  default     = "390625802072"
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Use a twelve-digit AWS account ID."
  }
}

variable "environment" {
  type    = string
  default = "student"
}

variable "frontend_bucket_name" {
  type        = string
  description = "Dedicated private bucket for built frontend assets. Never the photo or state bucket."
  default     = "luma-frontend-d67ec4aa3fed"
  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.frontend_bucket_name)) && !contains(["luma-photos-d67ec4aa3fed", "luma-tfstate-d67ec4aa3fed"], var.frontend_bucket_name)
    error_message = "Use a globally unique lowercase bucket name that differs from the photo and state buckets."
  }
}

variable "api_origin" {
  type        = string
  description = "Exact Azure Functions origin the browser may call (Content-Security-Policy connect-src)."
  default     = "https://func-luma-student-e2luma.azurewebsites.net"
  validation {
    condition     = can(regex("^https://[a-z0-9.-]+$", var.api_origin))
    error_message = "Use an exact HTTPS origin without a path or wildcard."
  }
}

variable "media_origin" {
  type        = string
  description = "Exact S3 photo origin used for signed media and direct uploads."
  default     = "https://luma-photos-d67ec4aa3fed.s3.eu-north-1.amazonaws.com"
  validation {
    condition     = can(regex("^https://[a-z0-9.-]+[.]s3[.]eu-north-1[.]amazonaws[.]com$", var.media_origin))
    error_message = "Use the exact regional HTTPS S3 origin without a path or wildcard."
  }
}

locals {
  tags = { Project = "luma", Environment = var.environment, Component = "frontend" }
  csp = join("; ", [
    "default-src 'none'",
    "script-src 'self' https://www.googletagmanager.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: ${var.media_origin} https://www.googletagmanager.com https://www.google-analytics.com",
    "font-src 'self'",
    "connect-src 'self' ${var.api_origin} ${var.media_origin} https://login.microsoftonline.com https://www.googletagmanager.com https://www.google-analytics.com https://region1.google-analytics.com",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "frame-src 'self' https://login.microsoftonline.com",
    "frame-ancestors 'self'",
  ])
}

# ---------- Private bucket ----------

resource "aws_s3_bucket" "frontend" {
  bucket        = var.frontend_bucket_name
  force_destroy = false
  tags          = local.tags
}

resource "aws_s3_bucket_public_access_block" "frontend" {
  bucket                  = aws_s3_bucket.frontend.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "frontend" {
  bucket = aws_s3_bucket.frontend.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "frontend" {
  bucket = aws_s3_bucket.frontend.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "frontend" {
  bucket = aws_s3_bucket.frontend.id
  rule {
    id     = "abandoned-multipart-uploads"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
}

data "aws_iam_policy_document" "frontend_bucket" {
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.frontend.arn, "${aws_s3_bucket.frontend.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
  statement {
    sid       = "AllowCloudFrontOriginAccessControlRead"
    effect    = "Allow"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.frontend.arn}/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.frontend.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "frontend" {
  bucket     = aws_s3_bucket.frontend.id
  policy     = data.aws_iam_policy_document.frontend_bucket.json
  depends_on = [aws_s3_bucket_public_access_block.frontend]
}

# ---------- CloudFront ----------

data "aws_cloudfront_cache_policy" "optimized" { name = "Managed-CachingOptimized" }
data "aws_cloudfront_cache_policy" "disabled" { name = "Managed-CachingDisabled" }

resource "aws_cloudfront_origin_access_control" "frontend" {
  name                              = "luma-${var.environment}-frontend"
  description                       = "Signed requests from CloudFront to the private frontend bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_function" "spa_rewrite" {
  name    = "luma-${var.environment}-spa-rewrite"
  runtime = "cloudfront-js-2.0"
  comment = "Rewrite extensionless navigation paths to /index.html"
  publish = true
  code    = file("${path.module}/functions/spa-rewrite.js")
}

resource "aws_cloudfront_response_headers_policy" "frontend" {
  name    = "luma-${var.environment}-frontend-security"
  comment = "Security headers for MSAL popup sign-in, silent iframe renewal and the same-origin redirect bridge"
  security_headers_config {
    content_security_policy {
      content_security_policy = local.csp
      override                = true
    }
    content_type_options { override = true }
    frame_options {
      frame_option = "SAMEORIGIN"
      override     = true
    }
    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }
    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = false
      preload                    = false
      override                   = true
    }
  }
}

resource "aws_cloudfront_distribution" "frontend" {
  enabled             = true
  comment             = "Luma ${var.environment} frontend"
  default_root_object = "index.html"
  price_class         = "PriceClass_100"
  http_version        = "http2and3"
  is_ipv6_enabled     = true
  tags                = local.tags

  origin {
    domain_name              = aws_s3_bucket.frontend.bucket_regional_domain_name
    origin_id                = "frontend-s3"
    origin_access_control_id = aws_cloudfront_origin_access_control.frontend.id
  }

  # HTML entry points, redirect.html and SPA routes are always revalidated, so a deployment is visible
  # immediately and needs no cache invalidation.
  default_cache_behavior {
    target_origin_id           = "frontend-s3"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.frontend.id
    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_rewrite.arn
    }
  }

  # Content-hashed bundles are immutable and cached at the edge.
  ordered_cache_behavior {
    path_pattern               = "/assets/*"
    target_origin_id           = "frontend-s3"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.frontend.id
  }

  restrictions {
    geo_restriction { restriction_type = "none" }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

output "frontend_origin" { value = "https://${aws_cloudfront_distribution.frontend.domain_name}" }
output "redirect_uri" { value = "https://${aws_cloudfront_distribution.frontend.domain_name}/redirect.html" }
output "frontend_bucket" { value = aws_s3_bucket.frontend.bucket }
output "distribution_id" { value = aws_cloudfront_distribution.frontend.id }
output "distribution_arn" { value = aws_cloudfront_distribution.frontend.arn }
