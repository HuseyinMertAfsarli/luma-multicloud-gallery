# Isolated design proposal. Do not apply as part of the Azure or AWS app stack.
terraform {
  required_version = ">= 1.15, < 2.0"
  required_providers {
    aws = { source = "hashicorp/aws", version = "= 6.75.0" }
  }
  backend "s3" {
    key          = "federation/terraform.tfstate"
    region       = "eu-north-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region                  = "eu-north-1"
  allowed_account_ids     = [var.aws_account_id]
  skip_metadata_api_check = true
}

variable "aws_account_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Supply the approved AWS account ID."
  }
}

variable "entra_tenant_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", var.entra_tenant_id))
    error_message = "Supply the tenant ID from the verified v1 issuer."
  }
}

variable "workload_audience" {
  type        = string
  description = "Exact audience of the dedicated Azure workload token, verified without logging the token."
  validation {
    condition     = can(regex("^api://[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", var.workload_audience))
    error_message = "Use the dedicated application ID URI in api://<UUID> form."
  }
}

variable "workload_subject" {
  type        = string
  description = "Exact subject from the approved managed identity token. Verify it independently against the managed identity object ID."
  validation {
    condition     = can(regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", var.workload_subject))
    error_message = "Supply the verified workload subject with no wildcards."
  }
}

locals {
  issuer_host_path = "sts.windows.net/${var.entra_tenant_id}/"
}

resource "aws_iam_openid_connect_provider" "entra" {
  url            = "https://${local.issuer_host_path}"
  client_id_list = [var.workload_audience]
}

resource "aws_iam_role" "azure_runtime" {
  name                 = "luma-student-azure-runtime"
  max_session_duration = 3600
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.entra.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "${local.issuer_host_path}:aud"  = var.workload_audience
          "${local.issuer_host_path}:oaud" = var.workload_audience
          "${local.issuer_host_path}:sub"  = var.workload_subject
        }
      }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "backend" {
  role       = aws_iam_role.azure_runtime.name
  policy_arn = "arn:aws:iam::${var.aws_account_id}:policy/luma-student-backend"
}
