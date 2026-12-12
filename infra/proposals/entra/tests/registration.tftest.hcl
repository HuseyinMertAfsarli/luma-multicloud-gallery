mock_provider "azuread" {}

variables {
  tenant_id             = "00000000-0000-0000-0000-000000000001"
  frontend_redirect_uri = "https://generated.example.invalid/"
}

override_resource {
  target          = azuread_application.api
  override_during = plan
  values = {
    id        = "/applications/00000000-0000-0000-0000-000000000002"
    client_id = "00000000-0000-0000-0000-000000000003"
  }
}

run "single_tenant_v2_and_delegated_scope" {
  command = plan
  assert {
    condition = (
      azuread_application.api.sign_in_audience == "AzureADMyOrg" &&
      azuread_application.frontend.sign_in_audience == "AzureADMyOrg" &&
      one(azuread_application.api.api).requested_access_token_version == 2 &&
      one(one(azuread_application.api.api).oauth2_permission_scope).value == "Gallery.Access" &&
      one(one(azuread_application.api.api).oauth2_permission_scope).type == "Admin" &&
      one(one(azuread_application.frontend.single_page_application).redirect_uris) == var.frontend_redirect_uri &&
      one(azuread_application.frontend.required_resource_access).resource_app_id == azuread_application.api.client_id &&
      one(one(azuread_application.frontend.required_resource_access).resource_access).id == one(one(azuread_application.api.api).oauth2_permission_scope).id &&
      azuread_application_identifier_uri.api.identifier_uri == "api://${azuread_application.api.client_id}"
    )
    error_message = "The registrations must request the exact single-tenant API scope and HTTPS redirect."
  }
}
