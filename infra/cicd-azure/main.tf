# GitHub Actions identities for Azure. User-assigned managed identities with GitHub OIDC federated credentials:
# no client secrets, no certificates, no Entra application registrations and no Graph permissions.
# The identities live in their own resource group so that the apply identity (Contributor on the application
# resource group) cannot edit its own federated credentials. Applied manually by the owner, never by CI.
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
  tags     = { Project = "luma", Environment = "student", Component = "cicd" }
  issuer   = "https://token.actions.githubusercontent.com"
  audience = "api://AzureADTokenExchange"
  main     = "${var.github_subject_prefix}:ref:refs/heads/main"
  pr       = "${var.github_subject_prefix}:pull_request"

  app_scope             = "/subscriptions/${var.subscription_id}/resourceGroups/${var.application_resource_group}"
  function_app          = "${local.app_scope}/providers/Microsoft.Web/sites/${var.function_app_name}"
  keyvault_user_role_id = "4633458b-17de-408a-b874-0445c86b69e6"
  blob_owner_role_id    = "b7e6dc6d-f1e8-4753-8033-0f276bb0955b"
  assignable            = "{${local.keyvault_user_role_id}, ${local.blob_owner_role_id}}"
  # The apply identity may create or delete only the two role assignments the Azure root manages.
  rbac_condition = "((!(ActionMatches{'Microsoft.Authorization/roleAssignments/write'})) OR (@Request[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals ${local.assignable})) AND ((!(ActionMatches{'Microsoft.Authorization/roleAssignments/delete'})) OR (@Resource[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals ${local.assignable}))"

  identities = {
    plan   = { name = "id-luma-gh-plan", subjects = { pull_request = local.pr, main = local.main } }
    apply  = { name = "id-luma-gh-apply", subjects = { main = local.main } }
    deploy = { name = "id-luma-gh-deploy-backend", subjects = { main = local.main } }
  }
  federations = merge([for key, identity in local.identities : { for name, subject in identity.subjects : "${key}-${name}" => { identity = key, subject = subject } }]...)
}

resource "azurerm_resource_group" "cicd" {
  name     = "rg-luma-student-cicd"
  location = var.location
  tags     = local.tags
}

resource "azurerm_user_assigned_identity" "github" {
  for_each            = local.identities
  name                = each.value.name
  resource_group_name = azurerm_resource_group.cicd.name
  location            = azurerm_resource_group.cicd.location
  tags                = local.tags
}

resource "azurerm_federated_identity_credential" "github" {
  for_each                  = local.federations
  name                      = "github-${each.key}"
  user_assigned_identity_id = azurerm_user_assigned_identity.github[each.value.identity].id
  audience                  = [local.audience]
  issuer                    = local.issuer
  subject                   = each.value.subject
}

# Pull requests and main: read the application resource group to plan. No write, no data-plane access.
resource "azurerm_role_assignment" "plan_reader" {
  scope                            = local.app_scope
  role_definition_name             = "Reader"
  principal_id                     = azurerm_user_assigned_identity.github["plan"].principal_id
  skip_service_principal_aad_check = true
}

# Main only, manually dispatched workflow: manage resources in the application resource group, nothing subscription-wide.
resource "azurerm_role_assignment" "apply_contributor" {
  scope                            = local.app_scope
  role_definition_name             = "Contributor"
  principal_id                     = azurerm_user_assigned_identity.github["apply"].principal_id
  skip_service_principal_aad_check = true
}

resource "azurerm_role_assignment" "apply_rbac_administrator" {
  scope                            = local.app_scope
  role_definition_name             = "Role Based Access Control Administrator"
  principal_id                     = azurerm_user_assigned_identity.github["apply"].principal_id
  skip_service_principal_aad_check = true
  condition_version                = "2.0"
  condition                        = local.rbac_condition
}

# Main only: publish the backend package to the one Function App. Website Contributor cannot touch other resources.
resource "azurerm_role_assignment" "deploy_website_contributor" {
  scope                            = local.function_app
  role_definition_name             = "Website Contributor"
  principal_id                     = azurerm_user_assigned_identity.github["deploy"].principal_id
  skip_service_principal_aad_check = true
}

output "tenant_id" { value = var.tenant_id }
output "subscription_id" { value = var.subscription_id }
output "plan_client_id" { value = azurerm_user_assigned_identity.github["plan"].client_id }
output "apply_client_id" { value = azurerm_user_assigned_identity.github["apply"].client_id }
output "deploy_client_id" { value = azurerm_user_assigned_identity.github["deploy"].client_id }
