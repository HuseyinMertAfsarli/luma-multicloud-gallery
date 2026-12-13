mock_provider "azuread" {}

variables {
  tenant_id             = "00000000-0000-0000-0000-000000000001"
  frontend_redirect_uri = "https://generated.example.invalid/redirect.html"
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
      one(one(azuread_application.frontend.required_resource_access).resource_access).type == "Scope" &&
      azuread_application_identifier_uri.api.identifier_uri == "api://${azuread_application.api.client_id}"
    )
    error_message = "The registrations must request the exact single-tenant API scope and HTTPS redirect."
  }
}

override_resource {
  target          = azuread_service_principal.api
  override_during = plan
  values          = { object_id = "00000000-0000-0000-0000-000000000004" }
}

override_resource {
  target          = azuread_service_principal.frontend
  override_during = plan
  values          = { object_id = "00000000-0000-0000-0000-000000000005" }
}

run "consent_targets_only_the_spa_and_gallery_api" {
  command = plan
  assert {
    condition = (
      azuread_service_principal_delegated_permission_grant.gallery.service_principal_object_id == azuread_service_principal.frontend.object_id &&
      azuread_service_principal_delegated_permission_grant.gallery.resource_service_principal_object_id == azuread_service_principal.api.object_id &&
      one(azuread_service_principal_delegated_permission_grant.gallery.claim_values) == "Gallery.Access" &&
      azuread_service_principal_delegated_permission_grant.gallery.user_object_id == null
    )
    error_message = "Consent must cover only Gallery.Access between the production SPA and Gallery API."
  }
}
