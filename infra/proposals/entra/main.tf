# Design proposal. No service principals, client secrets or consent grants.
terraform {
  required_version = ">= 1.15, < 2.0"
  required_providers {
    azuread = { source = "hashicorp/azuread", version = "= 3.10.0" }
  }
}

provider "azuread" {
  tenant_id = var.tenant_id
}

variable "tenant_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9a-fA-F-]{36}$", var.tenant_id))
    error_message = "Supply the verified tenant UUID."
  }
}

variable "frontend_redirect_uri" {
  type = string
  validation {
    condition     = can(regex("^https://[a-z0-9.-]+/$", var.frontend_redirect_uri))
    error_message = "Supply the exact verified HTTPS frontend root redirect URI with trailing slash."
  }
}

locals {
  gallery_scope_id = uuidv5("url", "https://luma.example.invalid/scopes/Gallery.Access")
}

resource "azuread_application" "api" {
  display_name     = "Luma Gallery API"
  sign_in_audience = "AzureADMyOrg"

  api {
    requested_access_token_version = 2
    oauth2_permission_scope {
      id                         = local.gallery_scope_id
      value                      = "Gallery.Access"
      type                       = "Admin"
      admin_consent_display_name = "Access Luma Gallery"
      admin_consent_description  = "Allow the Luma SPA to access the Gallery API as the signed-in user."
      enabled                    = true
    }
  }
}

resource "azuread_application_identifier_uri" "api" {
  application_id = azuread_application.api.id
  identifier_uri = "api://${azuread_application.api.client_id}"
}

resource "azuread_application" "frontend" {
  display_name     = "Luma Gallery SPA"
  sign_in_audience = "AzureADMyOrg"
  single_page_application {
    redirect_uris = [var.frontend_redirect_uri]
  }
  required_resource_access {
    resource_app_id = azuread_application.api.client_id
    resource_access {
      id   = local.gallery_scope_id
      type = "Scope"
    }
  }
  depends_on = [azuread_application_identifier_uri.api]
}

output "api_client_id" { value = azuread_application.api.client_id }
output "frontend_client_id" { value = azuread_application.frontend.client_id }
output "api_scope" { value = "api://${azuread_application.api.client_id}/Gallery.Access" }
