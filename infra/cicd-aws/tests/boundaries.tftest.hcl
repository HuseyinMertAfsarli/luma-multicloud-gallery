mock_provider "aws" {}

override_resource {
  target          = aws_iam_openid_connect_provider.github
  override_during = plan
  values          = { arn = "arn:aws:iam::000000000000:oidc-provider/token.actions.githubusercontent.com" }
}

variables {
  aws_account_id = "000000000000"
}

run "only_the_exact_main_subject_can_publish" {
  command = plan
  assert {
    condition = (
      aws_iam_openid_connect_provider.github.url == "https://token.actions.githubusercontent.com" &&
      one(aws_iam_openid_connect_provider.github.client_id_list) == "sts.amazonaws.com" &&
      one(jsondecode(aws_iam_role.frontend_deploy.assume_role_policy).Statement).Condition.StringEquals == {
        "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
        "token.actions.githubusercontent.com:sub" = "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:ref:refs/heads/main"
      } &&
      aws_iam_role.frontend_deploy.max_session_duration == 3600
    )
    error_message = "Frontend trust must name only the immutable main subject and STS audience."
  }
}

run "frontend_can_only_publish_and_read_objects_in_one_bucket" {
  command = plan
  assert {
    condition = (
      one(jsondecode(aws_iam_role_policy.frontend_deploy.policy).Statement).Effect == "Allow" &&
      toset(one(jsondecode(aws_iam_role_policy.frontend_deploy.policy).Statement).Action) == toset(["s3:PutObject", "s3:GetObject"]) &&
      toset(one(jsondecode(aws_iam_role_policy.frontend_deploy.policy).Statement).Resource) == toset(["arn:aws:s3:::luma-frontend-d67ec4aa3fed/*"])
    )
    error_message = "The deploy role must not have object deletion, Terraform state, CloudFront or IAM permissions."
  }
}

run "reject_mutable_repository_subject" {
  command = plan
  variables { github_subject_prefix = "repo:HuseyinMertAfsarli/luma-multicloud-gallery" }
  expect_failures = [var.github_subject_prefix]
}
