terraform {
  required_version = ">= 1.15, < 2.0"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "= 5.16.0" }
    azapi   = { source = "Azure/azapi", version = "= 2.14.0" }
  }
  backend "s3" {
    key          = "azure/terraform.tfstate"
    region       = "eu-north-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "azurerm" {
  subscription_id                 = var.subscription_id
  tenant_id                       = var.tenant_id
  resource_provider_registrations = "none"
  features {
    key_vault {
      purge_soft_delete_on_destroy    = false
      recover_soft_deleted_key_vaults = false
    }
  }
}

provider "azapi" {
  subscription_id            = var.subscription_id
  tenant_id                  = var.tenant_id
  skip_provider_registration = true
  disable_default_output     = true
}

variable "subscription_id" {
  type = string
}

variable "tenant_id" {
  type = string
}

variable "suffix" {
  type        = string
  description = "Six non-identifying lowercase alphanumeric characters checked for name availability."
  validation {
    condition     = can(regex("^[a-z0-9]{6}$", var.suffix))
    error_message = "Use exactly six lowercase alphanumeric characters."
  }
}

variable "location" {
  type    = string
  default = "eastus2"
}

variable "replacement_frontend" {
  description = "Second Free Static Web App that replaces the hosting resource whose deployments were rejected. It is a code default so an omitted ignored tfvars file cannot plan its removal; set null only to remove it deliberately."
  type = object({
    name_suffix = string
    location    = string
  })
  default = {
    name_suffix = "wus2"
    location    = "westus2"
  }
  validation {
    condition     = var.replacement_frontend == null || (can(regex("^[a-z0-9]{1,8}$", var.replacement_frontend.name_suffix)) && contains(["centralus", "eastus2", "westus2", "westeurope", "eastasia"], var.replacement_frontend.location))
    error_message = "Use a short lowercase suffix and a Static Web Apps region: centralus, eastus2, westus2, westeurope or eastasia."
  }
}

variable "active_frontend" {
  description = "Which Static Web App origin the Function App CORS and application settings allow. Switch to replacement only after it is verified."
  type        = string
  default     = "current"
  validation {
    condition     = contains(["current", "replacement"], var.active_frontend) && (var.active_frontend == "current" || var.replacement_frontend != null)
    error_message = "active_frontend must be current, or replacement with replacement_frontend set."
  }
}

variable "production_integration" {
  description = "Enable only after the workload trust, delegated API and Key Vault reference have been verified."
  type = object({
    entra_api_client_id = string
    entra_scope         = string
    aws_role_arn        = string
    aws_table           = string
    aws_bucket          = string
    workload_audience   = string
    workload_subject    = string
  })
  default = null
  validation {
    condition = var.production_integration == null ? true : alltrue([
      can(regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", var.production_integration.entra_api_client_id)),
      can(regex("^api://[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", var.production_integration.workload_audience)),
      can(regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", var.production_integration.workload_subject)),
      var.production_integration.workload_audience != "api://${var.production_integration.entra_api_client_id}",
      var.production_integration.entra_scope == "Gallery.Access",
      can(regex("^arn:aws:iam::[0-9]{12}:role/luma-student-azure-runtime$", var.production_integration.aws_role_arn)),
      can(regex("^[A-Za-z0-9_.-]{3,255}$", var.production_integration.aws_table)),
      can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.production_integration.aws_bucket)),
    ])
    error_message = "Use the verified Entra and AWS integration coordinates with separate user and workload audiences."
  }
}

locals {
  name             = "luma-student-${var.suffix}"
  storage_name     = "lumafunc${var.suffix}"
  package_name     = "function-packages"
  tags             = { Project = "luma", Environment = "student" }
  frontend_host    = var.active_frontend == "replacement" ? azapi_resource.frontend_replacement[0].output.properties.defaultHostname : azapi_resource.frontend.output.properties.defaultHostname
  frontend_url     = "https://${local.frontend_host}"
  cursor_secret    = "luma-cursor-signing"
  cursor_reference = "@Microsoft.KeyVault(SecretUri=${azurerm_key_vault.functions.vault_uri}secrets/${local.cursor_secret}/)"
  production_settings = var.production_integration == null ? {} : {
    LUMA_PERSISTENCE           = "aws"
    LUMA_AWS_REGION            = "eu-north-1"
    LUMA_AWS_CREDENTIAL_SOURCE = "azure_managed_identity"
    LUMA_AWS_ROLE_ARN          = var.production_integration.aws_role_arn
    LUMA_DYNAMO_TABLE          = var.production_integration.aws_table
    LUMA_PHOTO_BUCKET          = var.production_integration.aws_bucket
    LUMA_AWS_WORKLOAD_AUDIENCE = var.production_integration.workload_audience
    LUMA_AWS_WORKLOAD_SUBJECT  = var.production_integration.workload_subject
    LUMA_AZURE_MI_CLIENT_ID    = azurerm_user_assigned_identity.functions.client_id
    LUMA_AZURE_MI_PRINCIPAL_ID = azurerm_user_assigned_identity.functions.principal_id
    LUMA_ENTRA_TENANT_ID       = var.tenant_id
    LUMA_ENTRA_API_CLIENT_ID   = var.production_integration.entra_api_client_id
    LUMA_ENTRA_SCOPE           = var.production_integration.entra_scope
    LUMA_CURSOR_SECRET         = local.cursor_reference
  }
}

resource "azurerm_resource_group" "luma" {
  name     = "rg-${local.name}"
  location = var.location
  tags     = local.tags
}

resource "azapi_resource" "frontend" {
  type                   = "Microsoft.Web/staticSites@2024-11-01"
  name                   = "swa-${local.name}"
  parent_id              = azurerm_resource_group.luma.id
  location               = azurerm_resource_group.luma.location
  response_export_values = ["properties.defaultHostname"]
  tags                   = local.tags
  body = {
    sku = { name = "Free", tier = "Free" }
    properties = {
      allowConfigFileUpdates = true
      publicNetworkAccess    = "Enabled"
    }
  }
}

resource "azapi_resource" "frontend_replacement" {
  count                  = var.replacement_frontend == null ? 0 : 1
  type                   = "Microsoft.Web/staticSites@2024-11-01"
  name                   = "swa-${local.name}-${var.replacement_frontend.name_suffix}"
  parent_id              = azurerm_resource_group.luma.id
  location               = var.replacement_frontend.location
  response_export_values = ["properties.defaultHostname"]
  tags                   = local.tags
  body = {
    sku = { name = "Free", tier = "Free" }
    properties = {
      allowConfigFileUpdates = true
      publicNetworkAccess    = "Enabled"
    }
  }
}

resource "azapi_resource" "storage" {
  type                   = "Microsoft.Storage/storageAccounts@2023-05-01"
  name                   = local.storage_name
  parent_id              = azurerm_resource_group.luma.id
  location               = azurerm_resource_group.luma.location
  response_export_values = []
  tags                   = local.tags
  body = {
    kind = "StorageV2"
    sku  = { name = "Standard_LRS" }
    properties = {
      accessTier                   = "Hot"
      allowBlobPublicAccess        = false
      allowSharedKeyAccess         = false
      defaultToOAuthAuthentication = true
      minimumTlsVersion            = "TLS1_2"
      publicNetworkAccess          = "Enabled"
      supportsHttpsTrafficOnly     = true
    }
  }
}

resource "azapi_resource" "packages" {
  type                   = "Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01"
  name                   = local.package_name
  parent_id              = "${azapi_resource.storage.id}/blobServices/default"
  response_export_values = []
  body                   = { properties = { publicAccess = "None" } }
}

resource "azurerm_user_assigned_identity" "functions" {
  name                = "id-${local.name}"
  resource_group_name = azurerm_resource_group.luma.name
  location            = azurerm_resource_group.luma.location
  tags                = local.tags
}

# Host storage needs account-scoped Blob Data Owner. It also covers deployment
# package access on this dedicated account, so a second grant is redundant.
resource "azurerm_role_assignment" "host_storage" {
  scope                            = azapi_resource.storage.id
  role_definition_name             = "Storage Blob Data Owner"
  principal_id                     = azurerm_user_assigned_identity.functions.principal_id
  principal_type                   = "ServicePrincipal"
  skip_service_principal_aad_check = true
}

resource "azurerm_key_vault" "functions" {
  name                       = "kv-${local.name}"
  location                   = azurerm_resource_group.luma.location
  resource_group_name        = azurerm_resource_group.luma.name
  tenant_id                  = var.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  soft_delete_retention_days = 7
  purge_protection_enabled   = true
  tags                       = local.tags
}

resource "azurerm_role_assignment" "vault_secrets" {
  scope                            = azurerm_key_vault.functions.id
  role_definition_name             = "Key Vault Secrets User"
  principal_id                     = azurerm_user_assigned_identity.functions.principal_id
  principal_type                   = "ServicePrincipal"
  skip_service_principal_aad_check = true
}

resource "azurerm_service_plan" "functions" {
  name                = "plan-${local.name}"
  resource_group_name = azurerm_resource_group.luma.name
  location            = azurerm_resource_group.luma.location
  os_type             = "Linux"
  sku_name            = "FC1"
  tags                = local.tags
}

resource "azapi_resource" "api" {
  type                   = "Microsoft.Web/sites@2024-11-01"
  name                   = "func-${local.name}"
  parent_id              = azurerm_resource_group.luma.id
  location               = azurerm_resource_group.luma.location
  response_export_values = ["properties.defaultHostName"]
  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.functions.id]
  }
  body = {
    kind = "functionapp,linux"
    properties = {
      # The Sites API serializes this type segment in lowercase.
      serverFarmId              = replace(azurerm_service_plan.functions.id, "/[/]serverFarms[/]/", "/serverfarms/")
      reserved                  = true
      httpsOnly                 = true
      keyVaultReferenceIdentity = azurerm_user_assigned_identity.functions.id
      functionAppConfig = {
        runtime = { name = "python", version = "3.12" }
        scaleAndConcurrency = {
          instanceMemoryMB     = 512
          maximumInstanceCount = 40
        }
        deployment = {
          storage = {
            type  = "blobContainer"
            value = "https://${local.storage_name}.blob.core.windows.net/${azapi_resource.packages.name}"
            authentication = {
              type                           = "UserAssignedIdentity"
              userAssignedIdentityResourceId = azurerm_user_assigned_identity.functions.id
            }
          }
        }
      }
      siteConfig = {
        minTlsVersion    = "1.2"
        scmMinTlsVersion = "1.2"
        ftpsState        = "Disabled"
        cors = {
          allowedOrigins     = [local.frontend_url]
          supportCredentials = false
        }
        appSettings = concat([
          { name = "AzureWebJobsStorage__accountName", value = local.storage_name },
          { name = "AzureWebJobsStorage__credential", value = "managedidentity" },
          { name = "AzureWebJobsStorage__clientId", value = azurerm_user_assigned_identity.functions.client_id },
          { name = "LUMA_CORS_ORIGINS", value = local.frontend_url },
        ], [for name, value in local.production_settings : { name = name, value = value }])
      }
    }
  }
  depends_on = [azurerm_role_assignment.host_storage, azurerm_role_assignment.vault_secrets]
  tags       = local.tags
}

resource "azapi_update_resource" "no_basic_publishing" {
  for_each               = toset(["ftp", "scm"])
  type                   = "Microsoft.Web/sites/basicPublishingCredentialsPolicies@2024-11-01"
  name                   = each.key
  parent_id              = azapi_resource.api.id
  response_export_values = []
  body                   = { properties = { allow = false } }
}

output "frontend_origin" { value = local.frontend_url }
output "api_origin" { value = "https://${azapi_resource.api.output.properties.defaultHostName}" }
output "resource_group" { value = azurerm_resource_group.luma.name }
output "function_name" { value = azapi_resource.api.name }
output "static_site_name" { value = azapi_resource.frontend.name }
output "replacement_static_site_name" { value = one(azapi_resource.frontend_replacement[*].name) }
output "replacement_frontend_origin" {
  value = var.replacement_frontend == null ? null : "https://${azapi_resource.frontend_replacement[0].output.properties.defaultHostname}"
}
output "vault_name" { value = azurerm_key_vault.functions.name }
output "cursor_secret_reference" {
  value = local.cursor_reference
}
