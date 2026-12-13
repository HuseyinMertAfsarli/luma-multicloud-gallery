# GitHub Actions identities for AWS. All trust is OIDC: no access keys and no stored secrets.
# Applied manually by the owner from a reviewed plan, never by CI (CI cannot modify these roles; see the explicit denies).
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

variable "state_bucket" {
  type    = string
  default = "luma-tfstate-d67ec4aa3fed"
}

variable "frontend_bucket" {
  type    = string
  default = "luma-frontend-d67ec4aa3fed"
}

variable "name_prefix" {
  type    = string
  default = "luma-student"
}

locals {
  tags    = { Project = "luma", Environment = "student", Component = "cicd" }
  issuer  = "token.actions.githubusercontent.com"
  account = var.aws_account_id
  main    = "${var.github_subject_prefix}:ref:refs/heads/main"
  pr      = "${var.github_subject_prefix}:pull_request"

  state_arn     = "arn:aws:s3:::${var.state_bucket}"
  frontend_arn  = "arn:aws:s3:::${var.frontend_bucket}"
  photos_arn    = "arn:aws:s3:::luma-photos-*"
  frontends_arn = "arn:aws:s3:::luma-frontend-*"
  # Roots that CI may plan or apply. Identity roots (cicd-*, federation, entra-*) stay manual.
  applied_roots = ["aws", "frontend", "azure"]
  planned_roots = ["aws", "frontend", "azure", "cicd-aws", "cicd-azure"]

  trust_main = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Condition = { StringEquals = { "${local.issuer}:aud" = "sts.amazonaws.com", "${local.issuer}:sub" = local.main } }
    }]
  })

  trust_plan = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Condition = { StringEquals = { "${local.issuer}:aud" = "sts.amazonaws.com", "${local.issuer}:sub" = [local.pr, local.main] } }
    }]
  })

  frontend_deploy_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "ListFrontendBucket", Effect = "Allow", Action = ["s3:ListBucket"], Resource = [local.frontend_arn] },
      { Sid = "PublishAndVerifyFrontendObjects", Effect = "Allow", Action = ["s3:PutObject", "s3:GetObject"], Resource = ["${local.frontend_arn}/*"] },
    ]
  })

  terraform_plan_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "ListStateBucket", Effect = "Allow", Action = ["s3:ListBucket"], Resource = [local.state_arn]
        Condition = { StringLike = { "s3:prefix" = [for root in local.planned_roots : "${root}/*"] } }
      },
      { Sid = "ReadStateFiles", Effect = "Allow", Action = ["s3:GetObject"], Resource = [for root in local.planned_roots : "${local.state_arn}/${root}/terraform.tfstate"] },
      {
        Sid = "ReadBucketConfiguration", Effect = "Allow"
        Action = [
          "s3:ListBucket", "s3:GetBucket*", "s3:GetEncryptionConfiguration", "s3:GetLifecycleConfiguration",
          "s3:GetAccelerateConfiguration", "s3:GetReplicationConfiguration",
        ]
        Resource = [local.photos_arn, local.frontends_arn]
      },
      {
        Sid      = "ReadDynamoDbTable", Effect = "Allow"
        Action   = ["dynamodb:DescribeTable", "dynamodb:DescribeContinuousBackups", "dynamodb:DescribeTimeToLive", "dynamodb:ListTagsOfResource"]
        Resource = ["arn:aws:dynamodb:eu-north-1:${local.account}:table/${var.name_prefix}-*"]
      },
      {
        Sid = "ReadLambda", Effect = "Allow"
        Action = [
          "lambda:GetFunction", "lambda:GetFunctionConfiguration", "lambda:GetPolicy", "lambda:GetFunctionCodeSigningConfig",
          "lambda:GetFunctionEventInvokeConfig", "lambda:GetFunctionConcurrency", "lambda:ListVersionsByFunction", "lambda:ListTags",
        ]
        Resource = ["arn:aws:lambda:eu-north-1:${local.account}:function:${var.name_prefix}-*"]
      },
      {
        Sid      = "ReadEventBridge", Effect = "Allow"
        Action   = ["events:DescribeRule", "events:ListTargetsByRule", "events:ListTagsForResource"]
        Resource = ["arn:aws:events:eu-north-1:${local.account}:rule/${var.name_prefix}-*"]
      },
      { Sid = "ReadLogGroups", Effect = "Allow", Action = ["logs:DescribeLogGroups", "logs:ListTagsForResource", "logs:ListTagsLogGroup"], Resource = ["*"] },
      { Sid = "ReadCloudFront", Effect = "Allow", Action = ["cloudfront:Get*", "cloudfront:List*", "cloudfront:DescribeFunction"], Resource = ["*"] },
      {
        Sid = "ReadIamForLuma", Effect = "Allow"
        Action = [
          "iam:GetRole", "iam:GetRolePolicy", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole",
          "iam:GetPolicy", "iam:GetPolicyVersion", "iam:ListPolicyVersions", "iam:GetOpenIDConnectProvider",
        ]
        Resource = [
          "arn:aws:iam::${local.account}:role/${var.name_prefix}-*",
          "arn:aws:iam::${local.account}:role/luma-gh-*",
          "arn:aws:iam::${local.account}:policy/${var.name_prefix}-*",
          "arn:aws:iam::${local.account}:oidc-provider/${local.issuer}",
        ]
      },
    ]
  })

  terraform_apply_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "ListStateBucket", Effect = "Allow", Action = ["s3:ListBucket"], Resource = [local.state_arn]
        Condition = { StringLike = { "s3:prefix" = [for root in local.applied_roots : "${root}/*"] } }
      },
      { Sid = "StateAndNativeLockFiles", Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], Resource = [for root in local.applied_roots : "${local.state_arn}/${root}/*"] },
      {
        Sid = "ManageLumaBucketConfiguration", Effect = "Allow"
        Action = [
          "s3:CreateBucket", "s3:ListBucket", "s3:GetBucket*", "s3:PutBucket*", "s3:GetEncryptionConfiguration", "s3:PutEncryptionConfiguration",
          "s3:GetLifecycleConfiguration", "s3:PutLifecycleConfiguration", "s3:GetAccelerateConfiguration", "s3:GetReplicationConfiguration",
        ]
        Resource = [local.photos_arn, local.frontends_arn]
      },
      {
        Sid = "ManageDynamoDbTable", Effect = "Allow"
        Action = [
          "dynamodb:CreateTable", "dynamodb:UpdateTable", "dynamodb:DescribeTable", "dynamodb:DescribeContinuousBackups",
          "dynamodb:UpdateContinuousBackups", "dynamodb:DescribeTimeToLive", "dynamodb:UpdateTimeToLive",
          "dynamodb:ListTagsOfResource", "dynamodb:TagResource", "dynamodb:UntagResource",
        ]
        Resource = ["arn:aws:dynamodb:eu-north-1:${local.account}:table/${var.name_prefix}-*"]
      },
      {
        Sid = "ManageLambda", Effect = "Allow"
        Action = [
          "lambda:CreateFunction", "lambda:DeleteFunction", "lambda:UpdateFunctionCode", "lambda:UpdateFunctionConfiguration",
          "lambda:GetFunction", "lambda:GetFunctionConfiguration", "lambda:GetPolicy", "lambda:AddPermission", "lambda:RemovePermission",
          "lambda:GetFunctionCodeSigningConfig", "lambda:GetFunctionEventInvokeConfig", "lambda:PutFunctionEventInvokeConfig",
          "lambda:UpdateFunctionEventInvokeConfig", "lambda:DeleteFunctionEventInvokeConfig", "lambda:GetFunctionConcurrency",
          "lambda:PutFunctionConcurrency", "lambda:DeleteFunctionConcurrency", "lambda:ListVersionsByFunction", "lambda:ListTags",
          "lambda:TagResource", "lambda:UntagResource",
        ]
        Resource = ["arn:aws:lambda:eu-north-1:${local.account}:function:${var.name_prefix}-*"]
      },
      {
        Sid = "ManageEventBridgeRules", Effect = "Allow"
        Action = [
          "events:PutRule", "events:DeleteRule", "events:PutTargets", "events:RemoveTargets", "events:DescribeRule",
          "events:ListTargetsByRule", "events:ListTagsForResource", "events:TagResource", "events:UntagResource",
        ]
        Resource = ["arn:aws:events:eu-north-1:${local.account}:rule/${var.name_prefix}-*"]
      },
      {
        Sid = "ManageLumaLogGroups", Effect = "Allow"
        Action = [
          "logs:CreateLogGroup", "logs:DeleteLogGroup", "logs:PutRetentionPolicy", "logs:DeleteRetentionPolicy", "logs:TagResource",
          "logs:UntagResource", "logs:ListTagsForResource", "logs:ListTagsLogGroup", "logs:TagLogGroup",
        ]
        Resource = ["arn:aws:logs:eu-north-1:${local.account}:log-group:/aws/lambda/${var.name_prefix}-*", "arn:aws:logs:eu-north-1:${local.account}:log-group:/aws/lambda/${var.name_prefix}-*:*"]
      },
      { Sid = "DescribeLogGroups", Effect = "Allow", Action = ["logs:DescribeLogGroups"], Resource = ["*"] },
      {
        # CloudFront create and list calls do not support resource-level scoping, so these are account-wide by necessity.
        Sid = "ManageCloudFrontHosting", Effect = "Allow"
        Action = [
          "cloudfront:CreateDistribution", "cloudfront:UpdateDistribution", "cloudfront:GetDistribution", "cloudfront:GetDistributionConfig",
          "cloudfront:ListDistributions", "cloudfront:TagResource", "cloudfront:UntagResource", "cloudfront:ListTagsForResource",
          "cloudfront:CreateOriginAccessControl", "cloudfront:UpdateOriginAccessControl", "cloudfront:GetOriginAccessControl",
          "cloudfront:GetOriginAccessControlConfig", "cloudfront:ListOriginAccessControls", "cloudfront:CreateFunction",
          "cloudfront:UpdateFunction", "cloudfront:PublishFunction", "cloudfront:DescribeFunction", "cloudfront:GetFunction",
          "cloudfront:ListFunctions", "cloudfront:CreateResponseHeadersPolicy", "cloudfront:UpdateResponseHeadersPolicy",
          "cloudfront:GetResponseHeadersPolicy", "cloudfront:ListResponseHeadersPolicies", "cloudfront:GetCachePolicy", "cloudfront:ListCachePolicies",
        ]
        Resource = ["*"]
      },
      {
        Sid = "ReadIamForLuma", Effect = "Allow"
        Action = [
          "iam:GetRole", "iam:GetRolePolicy", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole",
          "iam:GetPolicy", "iam:GetPolicyVersion", "iam:ListPolicyVersions",
        ]
        Resource = ["arn:aws:iam::${local.account}:role/${var.name_prefix}-*", "arn:aws:iam::${local.account}:policy/${var.name_prefix}-*"]
      },
      {
        # The application root owns only the processor role and its policies. Runtime federation and CI roles are excluded.
        Sid = "ManageProcessorRoleAndPolicies", Effect = "Allow"
        Action = [
          "iam:CreateRole", "iam:UpdateRole", "iam:UpdateAssumeRolePolicy", "iam:PutRolePolicy", "iam:DeleteRolePolicy",
          "iam:TagRole", "iam:UntagRole", "iam:CreatePolicy", "iam:CreatePolicyVersion", "iam:DeletePolicyVersion", "iam:TagPolicy",
        ]
        Resource = ["arn:aws:iam::${local.account}:role/${var.name_prefix}-processor", "arn:aws:iam::${local.account}:policy/${var.name_prefix}-*"]
      },
      {
        Sid       = "PassProcessorRoleToLambdaOnly", Effect = "Allow", Action = ["iam:PassRole"]
        Resource  = ["arn:aws:iam::${local.account}:role/${var.name_prefix}-processor"]
        Condition = { StringEquals = { "iam:PassedToService" = "lambda.amazonaws.com" } }
      },
      {
        Sid    = "NeverTouchIdentityControlsOrDestroyDataAndHosting"
        Effect = "Deny"
        Action = [
          "iam:CreateUser", "iam:CreateAccessKey", "iam:CreateLoginProfile", "iam:UpdateLoginProfile", "iam:AttachRolePolicy",
          "iam:AttachUserPolicy", "iam:AttachGroupPolicy", "iam:DetachRolePolicy", "iam:CreateOpenIDConnectProvider",
          "iam:UpdateOpenIDConnectProviderThumbprint", "iam:AddClientIDToOpenIDConnectProvider", "iam:DeleteOpenIDConnectProvider",
          "iam:DeleteRole", "iam:PutRolePermissionsBoundary", "iam:DeleteRolePermissionsBoundary",
          "s3:DeleteBucket", "dynamodb:DeleteTable", "cloudfront:DeleteDistribution",
        ]
        Resource = ["*"]
      },
      {
        Sid      = "ProtectCiAndRuntimeFederationRoles"
        Effect   = "Deny"
        Action   = ["iam:*"]
        Resource = ["arn:aws:iam::${local.account}:role/luma-gh-*", "arn:aws:iam::${local.account}:role/${var.name_prefix}-azure-runtime", "arn:aws:iam::${local.account}:oidc-provider/*"]
      },
    ]
  })
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://${local.issuer}"
  client_id_list = ["sts.amazonaws.com"]
  tags           = local.tags
}

resource "aws_iam_role" "frontend_deploy" {
  name                 = "luma-gh-frontend-deploy"
  description          = "GitHub Actions on main: publish the built frontend to the private frontend bucket. No delete, no other bucket."
  assume_role_policy   = local.trust_main
  max_session_duration = 3600
  tags                 = local.tags
}

resource "aws_iam_role_policy" "frontend_deploy" {
  name   = "publish-frontend-objects"
  role   = aws_iam_role.frontend_deploy.id
  policy = local.frontend_deploy_policy
}

resource "aws_iam_role" "terraform_plan" {
  name                 = "luma-gh-terraform-plan"
  description          = "GitHub Actions pull requests and main: read-only Terraform plans. Cannot write cloud resources or state."
  assume_role_policy   = local.trust_plan
  max_session_duration = 3600
  tags                 = local.tags
}

resource "aws_iam_role_policy" "terraform_plan" {
  name   = "read-only-plan"
  role   = aws_iam_role.terraform_plan.id
  policy = local.terraform_plan_policy
}

resource "aws_iam_role" "terraform_apply" {
  name                 = "luma-gh-terraform-apply"
  description          = "GitHub Actions on main, manually dispatched: apply the aws, frontend and azure roots. Cannot modify CI or runtime identities, delete data stores or the distribution."
  assume_role_policy   = local.trust_main
  max_session_duration = 3600
  tags                 = local.tags
}

resource "aws_iam_role_policy" "terraform_apply" {
  name   = "apply-luma-roots"
  role   = aws_iam_role.terraform_apply.id
  policy = local.terraform_apply_policy
}

output "oidc_provider_arn" { value = aws_iam_openid_connect_provider.github.arn }
output "frontend_deploy_role_arn" { value = aws_iam_role.frontend_deploy.arn }
output "terraform_plan_role_arn" { value = aws_iam_role.terraform_plan.arn }
output "terraform_apply_role_arn" { value = aws_iam_role.terraform_apply.arn }
