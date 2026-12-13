# GitHub Actions identities for AWS. All trust is OIDC: no access keys and no stored secrets.
# The owner manages infrastructure. CI can publish only frontend objects.
terraform {
  required_version = ">= 1.15, < 2.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.23"
    }
  }
  backend "s3" {
    key          = "cicd-aws/terraform.tfstate"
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
  type    = string
  default = "390625802072"
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Use a twelve-digit AWS account ID."
  }
}

variable "github_subject_prefix" {
  type        = string
  description = "Immutable OIDC subject prefix reported by GET /repos/{owner}/{repo}/actions/oidc/customization/sub (owner and repository IDs included, so a renamed or recreated repository cannot reuse the trust)."
  default     = "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612"
  validation {
    condition     = can(regex("^repo:[A-Za-z0-9-]+@[0-9]+/[A-Za-z0-9._-]+@[0-9]+$", var.github_subject_prefix))
    error_message = "Use the immutable form repo:OWNER@OWNER_ID/REPO@REPO_ID."
  }
}

variable "frontend_bucket" {
  type    = string
  default = "luma-frontend-d67ec4aa3fed"
}

locals {
  tags   = { Project = "luma", Environment = "student", Component = "cicd" }
  issuer = "token.actions.githubusercontent.com"
  main   = "${var.github_subject_prefix}:ref:refs/heads/main"

  trust_main = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Condition = { StringEquals = { "${local.issuer}:aud" = "sts.amazonaws.com", "${local.issuer}:sub" = local.main } }
    }]
  })
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://${local.issuer}"
  client_id_list = ["sts.amazonaws.com"]
  tags           = local.tags
}

resource "aws_iam_role" "frontend_deploy" {
  name                 = "luma-gh-frontend-deploy"
  description          = "GitHub Actions on main: publish the built frontend to the private frontend bucket. No state, deletion or infrastructure access."
  assume_role_policy   = local.trust_main
  max_session_duration = 3600
  tags                 = local.tags
}

resource "aws_iam_role_policy" "frontend_deploy" {
  name = "publish-frontend-objects"
  role = aws_iam_role.frontend_deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid      = "PublishAndVerifyFrontendObjects"
      Effect   = "Allow"
      Action   = ["s3:PutObject", "s3:GetObject"]
      Resource = ["arn:aws:s3:::${var.frontend_bucket}/*"]
    }]
  })
}

output "oidc_provider_arn" { value = aws_iam_openid_connect_provider.github.arn }
output "frontend_deploy_role_arn" { value = aws_iam_role.frontend_deploy.arn }
