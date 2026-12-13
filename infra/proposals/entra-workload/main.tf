# Dedicated Azure-to-AWS token audience. Independent of the end-user registrations.
terraform {
  required_version = ">= 1.15, < 2.0"
  required_providers {
    azuread = { source = "hashicorp/azuread", version = "= 3.10.0" }
  }
  backend "s3" {
    key          = "entra-workload/terraform.tfstate"
    region       = "eu-north-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "azuread" {
  tenant_id = var.tenant_id
}

variable "tenant_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", var.tenant_id))
    error_message = "Use the verified organizational tenant ID."
  }
}

variable "managed_identity_principal_id" {
  description = "Object ID of the existing Azure Functions managed identity, verified through ARM."
  type        = string
  validation {
    condition     = can(regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", var.managed_identity_principal_id))
    error_message = "Use the managed identity principal object ID."
  }
}

locals {
  exchange_role_id = uuidv5("url", "https://luma.example.invalid/roles/Luma.AwsExchange")
}

resource "azuread_application" "aws_exchange" {
  display_name     = "Luma AWS Workload Exchange"
  sign_in_audience = "AzureADMyOrg"

  lifecycle {
    # The separate identifier URI resource manages this value after creation. Without this, the inline
    # empty list would plan to remove the live AWS workload audience.
    ignore_changes = [identifier_uris]
  }

  api {
    requested_access_token_version = 1
  }
  app_role {
    allowed_member_types = ["Application"]
    description          = "Acquire an app-only token for the Luma AWS runtime role."
    display_name         = "Luma AWS workload exchange"
    enabled              = true
    id                   = local.exchange_role_id
    value                = "Luma.AwsExchange"
  }
}

resource "azuread_application_identifier_uri" "aws_exchange" {
  application_id = azuread_application.aws_exchange.id
  identifier_uri = "api://${azuread_application.aws_exchange.client_id}"
}

resource "azuread_service_principal" "aws_exchange" {
  client_id                    = azuread_application.aws_exchange.client_id
  app_role_assignment_required = true
}

resource "azuread_app_role_assignment" "functions" {
  app_role_id         = local.exchange_role_id
  principal_object_id = var.managed_identity_principal_id
  resource_object_id  = azuread_service_principal.aws_exchange.object_id
}

output "workload_audience" {
  value = azuread_application_identifier_uri.aws_exchange.identifier_uri
}
