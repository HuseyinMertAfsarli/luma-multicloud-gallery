mock_provider "azuread" {}

variables {
  tenant_id                     = "00000000-0000-4000-8000-000000000001"
  managed_identity_principal_id = "00000000-0000-4000-8000-000000000002"
}

override_resource {
  target          = azuread_application.aws_exchange
  override_during = plan
  values = {
    id        = "/applications/00000000-0000-4000-8000-000000000003"
    client_id = "00000000-0000-4000-8000-000000000004"
  }
}

override_resource {
  target          = azuread_service_principal.aws_exchange
  override_during = plan
  values          = { object_id = "00000000-0000-4000-8000-000000000005" }
}

run "v1_app_only_audience_requires_the_function_identity" {
  command = plan
  assert {
    condition = (
      azuread_application.aws_exchange.sign_in_audience == "AzureADMyOrg" &&
      one(azuread_application.aws_exchange.api).requested_access_token_version == 1 &&
      one(one(azuread_application.aws_exchange.app_role).allowed_member_types) == "Application" &&
      one(azuread_application.aws_exchange.app_role).value == "Luma.AwsExchange" &&
      azuread_service_principal.aws_exchange.app_role_assignment_required &&
      azuread_app_role_assignment.functions.principal_object_id == var.managed_identity_principal_id &&
      azuread_app_role_assignment.functions.resource_object_id == azuread_service_principal.aws_exchange.object_id &&
      azuread_app_role_assignment.functions.app_role_id == one(azuread_application.aws_exchange.app_role).id &&
      output.workload_audience == "api://${azuread_application.aws_exchange.client_id}"
    )
    error_message = "The dedicated v1 audience must require an application-only grant to the existing Functions identity."
  }
}
