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
      ({ for setting in azapi_resource.api.body.properties.siteConfig.appSettings : setting.name => setting.value })["LUMA_CORS_ORIGINS"] == "https://generated.example.invalid" &&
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
