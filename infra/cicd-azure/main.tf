# GitHub Actions identities for Azure. User-assigned managed identities with GitHub OIDC federated credentials:
# no client secrets, no certificates, no Entra application registrations and no Graph permissions.
# The owner manages infrastructure and RBAC. CI can publish only to the existing Function App.
terraform {
  required_version = ">= 1.15, < 2.0"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "= 5.16.0" }
  }
  backend "s3" {
    key          = "cicd-azure/terraform.tfstate"
    region       = "eu-north-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "azurerm" {
  subscription_id                 = var.subscription_id
  tenant_id                       = var.tenant_id
  resource_provider_registrations = "none"
  features {}
}

variable "subscription_id" {
  type    = string
  default = "e424076e-5294-47f8-a472-eabe48feb069"
  validation {
    condition     = can(regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", var.subscription_id))
    error_message = "Use a subscription GUID."
  }
}

variable "tenant_id" {
  type    = string
  default = "15c7c97c-990d-4145-9796-7d40eef61977"
}

variable "location" {
  type    = string
  default = "eastus2"
}

variable "github_subject_prefix" {
  type        = string
  description = "Immutable OIDC subject prefix (owner and repository IDs included) from GET /repos/{owner}/{repo}/actions/oidc/customization/sub."
  default     = "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612"
  validation {
    condition     = can(regex("^repo:[A-Za-z0-9-]+@[0-9]+/[A-Za-z0-9._-]+@[0-9]+$", var.github_subject_prefix))
    error_message = "Use the immutable form repo:OWNER@OWNER_ID/REPO@REPO_ID."
  }
}

variable "application_resource_group" {
  type    = string
  default = "rg-luma-student-e2luma"
}

variable "function_app_name" {
  type    = string
  default = "func-luma-student-e2luma"
}

locals {
  tags         = { Project = "luma", Environment = "student", Component = "cicd" }
  issuer       = "https://token.actions.githubusercontent.com"
  audience     = "api://AzureADTokenExchange"
  main         = "${var.github_subject_prefix}:ref:refs/heads/main"
  function_app = "/subscriptions/${var.subscription_id}/resourceGroups/${var.application_resource_group}/providers/Microsoft.Web/sites/${var.function_app_name}"
}

resource "azurerm_resource_group" "cicd" {
  name     = "rg-luma-student-cicd"
  location = var.location
  tags     = local.tags
}

resource "azurerm_user_assigned_identity" "github" {
  name                = "id-luma-gh-deploy-backend"
  resource_group_name = azurerm_resource_group.cicd.name
  location            = azurerm_resource_group.cicd.location
  tags                = local.tags
}

resource "azurerm_federated_identity_credential" "github" {
  name                      = "github-deploy-main"
  user_assigned_identity_id = azurerm_user_assigned_identity.github.id
  audience                  = [local.audience]
  issuer                    = local.issuer
  subject                   = local.main
}

# Main only: publish the backend package to the one Function App. Website Contributor cannot touch other resources.
resource "azurerm_role_assignment" "deploy_website_contributor" {
  scope                            = local.function_app
  role_definition_name             = "Website Contributor"
  principal_id                     = azurerm_user_assigned_identity.github.principal_id
  skip_service_principal_aad_check = true
}

output "tenant_id" { value = var.tenant_id }
output "subscription_id" { value = var.subscription_id }
output "deploy_client_id" { value = azurerm_user_assigned_identity.github.client_id }
