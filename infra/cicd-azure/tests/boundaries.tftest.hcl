mock_provider "azurerm" {}

variables {
  subscription_id = "00000000-0000-0000-0000-000000000001"
  tenant_id       = "00000000-0000-0000-0000-000000000002"
}

override_resource {
  target          = azurerm_user_assigned_identity.github
  override_during = plan
  values = {
    id           = "/subscriptions/x/resourceGroups/rg/providers/Microsoft.ManagedIdentity/userAssignedIdentities/deploy"
    principal_id = "00000000-0000-0000-0000-0000000000a3"
  }
}

run "only_the_exact_main_subject_can_deploy" {
  command = plan
  assert {
    condition = (
      azurerm_federated_identity_credential.github.issuer == "https://token.actions.githubusercontent.com" &&
      one(azurerm_federated_identity_credential.github.audience) == "api://AzureADTokenExchange" &&
      azurerm_federated_identity_credential.github.subject == "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:ref:refs/heads/main" &&
      azurerm_federated_identity_credential.github.user_assigned_identity_id == azurerm_user_assigned_identity.github.id
    )
    error_message = "The deployment identity must trust only main with the Azure token-exchange audience."
  }
}

run "deploy_role_is_only_at_the_function_app" {
  command = plan
  assert {
    condition = (
      azurerm_role_assignment.deploy_website_contributor.scope == "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-luma-student-e2luma/providers/Microsoft.Web/sites/func-luma-student-e2luma" &&
      azurerm_role_assignment.deploy_website_contributor.role_definition_name == "Website Contributor" &&
      azurerm_role_assignment.deploy_website_contributor.principal_id == azurerm_user_assigned_identity.github.principal_id &&
      azurerm_resource_group.cicd.name == "rg-luma-student-cicd"
    )
    error_message = "Use Website Contributor on the exact Function App and keep the deploy identity in its separate group."
  }
}

run "reject_mutable_repository_subject" {
  command = plan
  variables { github_subject_prefix = "repo:HuseyinMertAfsarli/luma-multicloud-gallery" }
  expect_failures = [var.github_subject_prefix]
}
