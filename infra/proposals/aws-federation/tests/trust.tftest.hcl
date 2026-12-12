mock_provider "aws" {}

variables {
  aws_account_id    = "123456789012"
  entra_tenant_id   = "00000000-0000-0000-0000-000000000001"
  workload_audience = "api://00000000-0000-0000-0000-000000000002"
  workload_subject  = "00000000-0000-0000-0000-000000000003"
}

override_resource {
  target          = aws_iam_openid_connect_provider.entra
  override_during = plan
  values = {
    arn = "arn:aws:iam::123456789012:oidc-provider/sts.windows.net/00000000-0000-0000-0000-000000000001/"
  }
}

run "trust_binds_exact_issuer_audience_and_subject" {
  command = plan
  assert {
    condition = (
      aws_iam_openid_connect_provider.entra.url == "https://sts.windows.net/${var.entra_tenant_id}/" &&
      one(aws_iam_openid_connect_provider.entra.client_id_list) == var.workload_audience &&
      jsondecode(aws_iam_role.azure_runtime.assume_role_policy).Statement == jsondecode(jsonencode([{
        Effect    = "Allow"
        Principal = { Federated = aws_iam_openid_connect_provider.entra.arn }
        Action    = "sts:AssumeRoleWithWebIdentity"
        Condition = {
          StringEquals = {
            "sts.windows.net/${var.entra_tenant_id}/:aud"  = var.workload_audience
            "sts.windows.net/${var.entra_tenant_id}/:oaud" = var.workload_audience
            "sts.windows.net/${var.entra_tenant_id}/:sub"  = var.workload_subject
          }
        }
      }])) &&
      aws_iam_role.azure_runtime.max_session_duration == 3600 &&
      aws_iam_role_policy_attachment.backend.policy_arn == "arn:aws:iam::${var.aws_account_id}:policy/luma-student-backend"
    )
    error_message = "Federation must narrow the issuer, audience, subject, session and attached policy."
  }
}
