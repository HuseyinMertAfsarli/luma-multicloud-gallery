mock_provider "aws" {}

override_resource {
  target          = aws_iam_openid_connect_provider.github
  override_during = plan
  values          = { arn = "arn:aws:iam::000000000000:oidc-provider/token.actions.githubusercontent.com" }
}

variables {
  aws_account_id = "000000000000"
}


run "trust_is_exact_oidc_subject_and_audience" {
  command = plan
  assert {
    condition = alltrue([
      aws_iam_openid_connect_provider.github.url == "https://token.actions.githubusercontent.com",
      one(aws_iam_openid_connect_provider.github.client_id_list) == "sts.amazonaws.com",
      strcontains(aws_iam_role.frontend_deploy.assume_role_policy, "\"token.actions.githubusercontent.com:sub\":\"repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:ref:refs/heads/main\""),
      strcontains(aws_iam_role.terraform_apply.assume_role_policy, "\"token.actions.githubusercontent.com:sub\":\"repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:ref:refs/heads/main\""),
      strcontains(aws_iam_role.terraform_plan.assume_role_policy, "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:pull_request"),
      alltrue([for role in [aws_iam_role.frontend_deploy, aws_iam_role.terraform_apply, aws_iam_role.terraform_plan] : !strcontains(role.assume_role_policy, "*") && !strcontains(role.assume_role_policy, "StringLike") && strcontains(role.assume_role_policy, "sts.amazonaws.com") && role.max_session_duration == 3600]),
    ])
    error_message = "Trust must name exact immutable repository subjects, the sts audience and no wildcards."
  }
}

run "pull_requests_cannot_reach_a_write_role" {
  command = plan
  assert {
    condition = alltrue([
      !strcontains(aws_iam_role.frontend_deploy.assume_role_policy, "pull_request"),
      !strcontains(aws_iam_role.terraform_apply.assume_role_policy, "pull_request"),
      strcontains(aws_iam_role.terraform_plan.assume_role_policy, "pull_request"),
    ])
    error_message = "Only the read-only plan role may be assumed from pull requests."
  }
}

run "plan_role_is_read_only" {
  command = plan
  assert {
    condition = alltrue([
      !strcontains(aws_iam_role_policy.terraform_plan.policy, "Put"),
      !strcontains(aws_iam_role_policy.terraform_plan.policy, "Create"),
      !strcontains(aws_iam_role_policy.terraform_plan.policy, "Delete"),
      !strcontains(aws_iam_role_policy.terraform_plan.policy, "Update"),
      !strcontains(aws_iam_role_policy.terraform_plan.policy, "luma-photos-*/*"),
      !strcontains(aws_iam_role_policy.terraform_plan.policy, "luma-frontend-*/*"),
      !strcontains(aws_iam_role_policy.terraform_plan.policy, "AdministratorAccess"),
      length(aws_iam_role_policy.terraform_plan.policy) < 10000,
    ])
    error_message = "The plan role must stay read-only and within the inline policy size limit."
  }
}

run "frontend_role_is_scoped_to_the_frontend_bucket_without_delete" {
  command = plan
  assert {
    condition = alltrue([
      strcontains(aws_iam_role_policy.frontend_deploy.policy, "arn:aws:s3:::luma-frontend-d67ec4aa3fed/*"),
      !strcontains(aws_iam_role_policy.frontend_deploy.policy, "Delete"),
      !strcontains(aws_iam_role_policy.frontend_deploy.policy, "photos"),
      !strcontains(aws_iam_role_policy.frontend_deploy.policy, "tfstate"),
      !strcontains(aws_iam_role_policy.frontend_deploy.policy, "cloudfront"),
      !strcontains(aws_iam_role_policy.frontend_deploy.policy, "iam:"),
    ])
    error_message = "The frontend role may only list, put and get objects in the frontend bucket."
  }
}

run "apply_role_has_no_admin_and_protects_identities_data_and_hosting" {
  command = plan
  assert {
    condition = alltrue([
      length(aws_iam_role_policy.terraform_apply.policy) < 10000,
      !strcontains(aws_iam_role_policy.terraform_apply.policy, "AdministratorAccess"),
      !strcontains(aws_iam_role_policy.terraform_apply.policy, "\"Action\": \"*\""),
      !strcontains(aws_iam_role_policy.terraform_apply.policy, "\"s3:*\""),
      strcontains(aws_iam_role_policy.terraform_apply.policy, "iam:CreateAccessKey"),
      strcontains(aws_iam_role_policy.terraform_apply.policy, "iam:AttachRolePolicy"),
      strcontains(aws_iam_role_policy.terraform_apply.policy, "s3:DeleteBucket"),
      strcontains(aws_iam_role_policy.terraform_apply.policy, "dynamodb:DeleteTable"),
      strcontains(aws_iam_role_policy.terraform_apply.policy, "cloudfront:DeleteDistribution"),
      strcontains(aws_iam_role_policy.terraform_apply.policy, "role/luma-gh-*"),
      strcontains(aws_iam_role_policy.terraform_apply.policy, "role/luma-student-azure-runtime"),
      strcontains(aws_iam_role_policy.terraform_apply.policy, "iam:PassedToService"),
      !strcontains(aws_iam_role_policy.terraform_apply.policy, "cicd-aws/*"),
      !strcontains(aws_iam_role_policy.terraform_apply.policy, "federation/*"),
    ])
    error_message = "The apply role must be bounded: no admin, no CI or runtime identity changes, no data or hosting deletion, only its own roots' state."
  }
}

run "reject_mutable_or_malformed_repository_subject" {
  command = plan
  variables { github_subject_prefix = "repo:HuseyinMertAfsarli/luma-multicloud-gallery" }
  expect_failures = [var.github_subject_prefix]
}
