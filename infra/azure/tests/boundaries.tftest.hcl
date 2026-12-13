mock_provider "azurerm" {}
mock_provider "azapi" {}

variables {
  subscription_id = "00000000-0000-0000-0000-000000000001"
  tenant_id       = "00000000-0000-0000-0000-000000000002"
  suffix          = "sample"
}

override_resource {
  target          = azapi_resource.frontend
  override_during = plan
  values          = { output = { properties = { defaultHostname = "generated.example.invalid" } } }
}

override_resource {
  target          = azurerm_user_assigned_identity.functions
  override_during = plan
  values = {
    id           = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/mock/providers/Microsoft.ManagedIdentity/userAssignedIdentities/mock"
    client_id    = "00000000-0000-0000-0000-000000000003"
    principal_id = "00000000-0000-0000-0000-000000000004"
  }
}

override_resource {
  target          = azurerm_service_plan.functions
  override_during = plan
  values          = { id = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-mock/providers/Microsoft.Web/serverFarms/plan-mock" }
}

override_resource {
  target          = azurerm_key_vault.functions
  override_during = plan
  values = {
    id        = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-mock/providers/Microsoft.KeyVault/vaults/fixture"
    vault_uri = "https://fixture.vault.azure.net/"
  }
}

run "hosting_defaults" {
  command = plan
  assert {
    condition = (
      azurerm_resource_group.luma.location == "eastus2" &&
      azapi_resource.frontend.body.sku.name == "Free" &&
      azurerm_service_plan.functions.sku_name == "FC1" &&
      azapi_resource.api.body.properties.functionAppConfig.runtime.name == "python" &&
      azapi_resource.api.body.properties.functionAppConfig.runtime.version == "3.12" &&
      azapi_resource.api.body.properties.functionAppConfig.scaleAndConcurrency.instanceMemoryMB == 512 &&
      azapi_resource.api.body.properties.functionAppConfig.scaleAndConcurrency.maximumInstanceCount == 40 &&
      azapi_resource.api.body.properties.serverFarmId == "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-mock/providers/Microsoft.Web/serverfarms/plan-mock" &&
      azapi_resource.api.body.properties.httpsOnly
    )
    error_message = "The Free frontend and bounded Python 3.12 Flex defaults are required."
  }
}

run "private_storage_and_fail_closed_settings" {
  command = plan
  assert {
    condition = (
      azapi_resource.storage.body.sku.name == "Standard_LRS" &&
      !azapi_resource.storage.body.properties.allowBlobPublicAccess &&
      !azapi_resource.storage.body.properties.allowSharedKeyAccess &&
      azapi_resource.storage.body.properties.supportsHttpsTrafficOnly &&
      azapi_resource.storage.body.properties.minimumTlsVersion == "TLS1_2" &&
      azapi_resource.packages.body.properties.publicAccess == "None" &&
      azapi_resource.api.body.properties.functionAppConfig.deployment.storage.authentication.type == "UserAssignedIdentity" &&
      ({ for setting in azapi_resource.api.body.properties.siteConfig.appSettings : setting.name => setting.value })["AzureWebJobsStorage__credential"] == "managedidentity" &&
      !contains(keys(({ for setting in azapi_resource.api.body.properties.siteConfig.appSettings : setting.name => setting.value })), "AzureWebJobsStorage") &&
      !contains(keys(({ for setting in azapi_resource.api.body.properties.siteConfig.appSettings : setting.name => setting.value })), "LUMA_PERSISTENCE") &&
      ({ for setting in azapi_resource.api.body.properties.siteConfig.appSettings : setting.name => setting.value })["LUMA_CORS_ORIGINS"] == "https://drps8bpm1kvvf.cloudfront.net" &&
      azapi_resource.api.body.properties.keyVaultReferenceIdentity == azurerm_user_assigned_identity.functions.id &&
      alltrue([for policy in azapi_update_resource.no_basic_publishing : !policy.body.properties.allow]) &&
      azurerm_key_vault.functions.sku_name == "standard" &&
      azurerm_key_vault.functions.rbac_authorization_enabled &&
      azurerm_key_vault.functions.purge_protection_enabled &&
      azurerm_role_assignment.vault_secrets.role_definition_name == "Key Vault Secrets User" &&
      azurerm_role_assignment.host_storage.role_definition_name == "Storage Blob Data Owner"
    )
    error_message = "Storage, identity, vault or fail-closed application settings changed."
  }
}

run "reject_invalid_suffix" {
  command = plan
  variables {
    suffix = "NO-VALID"
  }
  expect_failures = [var.suffix]
}

run "production_wiring_uses_managed_identity_and_versionless_vault_reference" {
  command = plan
  variables {
    production_integration = {
      entra_api_client_id = "00000000-0000-4000-8000-000000000005"
      entra_scope         = "Gallery.Access"
      aws_role_arn        = "arn:aws:iam::000000000000:role/luma-student-azure-runtime"
      aws_table           = "fixture-table"
      aws_bucket          = "fixture-bucket"
      workload_audience   = "api://00000000-0000-4000-8000-000000000006"
      workload_subject    = "00000000-0000-4000-8000-000000000007"
    }
  }
  assert {
    condition = (
      local.production_settings["LUMA_AWS_CREDENTIAL_SOURCE"] == "azure_managed_identity" &&
      local.production_settings["LUMA_AZURE_MI_CLIENT_ID"] == azurerm_user_assigned_identity.functions.client_id &&
      local.production_settings["LUMA_AZURE_MI_PRINCIPAL_ID"] == azurerm_user_assigned_identity.functions.principal_id &&
      local.production_settings["LUMA_CURSOR_SECRET"] == "@Microsoft.KeyVault(SecretUri=https://fixture.vault.azure.net/secrets/luma-cursor-signing/)" &&
      !contains(keys(local.production_settings), "LUMA_AWS_TOKEN_FILE")
    )
    error_message = "Production settings must use the attached identity and a versionless vault reference."
  }
}

override_resource {
  target          = azapi_resource.frontend_replacement
  override_during = plan
  values          = { output = { properties = { defaultHostname = "replacement.example.invalid" } } }
}

run "replacement_frontend_is_free_and_staged" {
  command = plan
  variables {
    replacement_frontend = { name_suffix = "wus2", location = "westus2" }
  }
  assert {
    condition = (
      azapi_resource.frontend_replacement[0].body.sku.name == "Free" &&
      azapi_resource.frontend_replacement[0].location == "westus2" &&
      azapi_resource.frontend_replacement[0].name == "swa-luma-student-sample-wus2" &&
      ({ for setting in azapi_resource.api.body.properties.siteConfig.appSettings : setting.name => setting.value })["LUMA_CORS_ORIGINS"] == "https://drps8bpm1kvvf.cloudfront.net"
    )
    error_message = "The replacement must be Free and must not change the active CORS origin."
  }
}

run "explicit_frontend_origin_replaces_static_web_app_dependency" {
  command = plan
  variables {
    frontend_origin = "https://dexample.cloudfront.net"
  }
  assert {
    condition = (
      ({ for setting in azapi_resource.api.body.properties.siteConfig.appSettings : setting.name => setting.value })["LUMA_CORS_ORIGINS"] == "https://dexample.cloudfront.net" &&
      one(azapi_resource.api.body.properties.siteConfig.cors.allowedOrigins) == "https://dexample.cloudfront.net" &&
      !azapi_resource.api.body.properties.siteConfig.cors.supportCredentials
    )
    error_message = "An explicit frontend origin must be the only allowed browser origin."
  }
}

run "reject_wildcard_and_path_origins" {
  command = plan
  variables {
    frontend_origin = "https://*.cloudfront.net/path"
  }
  expect_failures = [var.frontend_origin]
}
