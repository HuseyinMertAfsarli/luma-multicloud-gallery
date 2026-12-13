mock_provider "azurerm" {}

variables {
  subscription_id = "00000000-0000-0000-0000-000000000001"
  tenant_id       = "00000000-0000-0000-0000-000000000002"
}

override_resource {
  target          = azurerm_user_assigned_identity.github["plan"]
  override_during = plan
  values          = { id = "/subscriptions/x/resourceGroups/rg/providers/Microsoft.ManagedIdentity/userAssignedIdentities/plan", principal_id = "00000000-0000-0000-0000-0000000000a1" }
}

override_resource {
  target          = azurerm_user_assigned_identity.github["apply"]
  override_during = plan
  values          = { id = "/subscriptions/x/resourceGroups/rg/providers/Microsoft.ManagedIdentity/userAssignedIdentities/apply", principal_id = "00000000-0000-0000-0000-0000000000a2" }
}

override_resource {
  target          = azurerm_user_assigned_identity.github["deploy"]
  override_during = plan
  values          = { id = "/subscriptions/x/resourceGroups/rg/providers/Microsoft.ManagedIdentity/userAssignedIdentities/deploy", principal_id = "00000000-0000-0000-0000-0000000000a3" }
}

run "credentials_use_exact_immutable_subjects_and_the_github_issuer" {
  command = plan
  assert {
    condition = alltrue([
      alltrue([for c in azurerm_federated_identity_credential.github : c.issuer == "https://token.actions.githubusercontent.com" && one(c.audience) == "api://AzureADTokenExchange"]),
      alltrue([for c in azurerm_federated_identity_credential.github : !strcontains(c.subject, "*") && startswith(c.subject, "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:")]),
      azurerm_federated_identity_credential.github["plan-pull_request"].subject == "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:pull_request",
      azurerm_federated_identity_credential.github["plan-main"].subject == "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:ref:refs/heads/main",
      azurerm_federated_identity_credential.github["apply-main"].subject == "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:ref:refs/heads/main",
      azurerm_federated_identity_credential.github["deploy-main"].subject == "repo:HuseyinMertAfsarli@190253707/luma-multicloud-gallery@1492745612:ref:refs/heads/main",
    ])
    error_message = "Federated credentials must trust only the exact immutable repository subject."
  }
}

run "pull_requests_reach_only_the_read_only_identity" {
  command = plan
  assert {
    condition = alltrue([
      length(azurerm_federated_identity_credential.github) == 4,
      !contains(keys(azurerm_federated_identity_credential.github), "apply-pull_request"),
      !contains(keys(azurerm_federated_identity_credential.github), "deploy-pull_request"),
      azurerm_role_assignment.plan_reader.role_definition_name == "Reader",
    ])
    error_message = "Only the Reader identity may federate from pull requests."
  }
}

run "roles_are_resource_group_scoped_and_never_owner_or_subscription_wide" {
  command = plan
  assert {
    condition = alltrue([
      azurerm_role_assignment.plan_reader.scope == "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-luma-student-e2luma",
      azurerm_role_assignment.apply_contributor.scope == azurerm_role_assignment.plan_reader.scope,
      azurerm_role_assignment.apply_rbac_administrator.scope == azurerm_role_assignment.plan_reader.scope,
      azurerm_role_assignment.deploy_website_contributor.scope == "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-luma-student-e2luma/providers/Microsoft.Web/sites/func-luma-student-e2luma",
      azurerm_role_assignment.apply_contributor.role_definition_name == "Contributor",
      azurerm_role_assignment.deploy_website_contributor.role_definition_name == "Website Contributor",
      alltrue([for a in [azurerm_role_assignment.plan_reader, azurerm_role_assignment.apply_contributor, azurerm_role_assignment.apply_rbac_administrator, azurerm_role_assignment.deploy_website_contributor] : !contains(["Owner", "User Access Administrator"], a.role_definition_name) && startswith(a.scope, "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/")]),
      azurerm_resource_group.cicd.name != "rg-luma-student-e2luma",
    ])
    error_message = "Identities need resource-group or narrower scope and the CI identities must live outside the group the apply identity can write."
  }
}

run "role_assignment_rights_are_limited_to_the_two_managed_roles" {
  command = plan
  assert {
    condition = alltrue([
      azurerm_role_assignment.apply_rbac_administrator.condition_version == "2.0",
      strcontains(azurerm_role_assignment.apply_rbac_administrator.condition, "4633458b-17de-408a-b874-0445c86b69e6"),
      strcontains(azurerm_role_assignment.apply_rbac_administrator.condition, "b7e6dc6d-f1e8-4753-8033-0f276bb0955b"),
      strcontains(azurerm_role_assignment.apply_rbac_administrator.condition, "roleAssignments/write"),
      strcontains(azurerm_role_assignment.apply_rbac_administrator.condition, "roleAssignments/delete"),
      !strcontains(azurerm_role_assignment.apply_rbac_administrator.condition, "8e3af657-a8ff-443c-a75c-2fe8c4bcb635"),
    ])
    error_message = "The apply identity may assign only Key Vault Secrets User and Storage Blob Data Owner."
  }
}

run "reject_mutable_repository_subject" {
  command = plan
  variables { github_subject_prefix = "repo:HuseyinMertAfsarli/luma-multicloud-gallery" }
  expect_failures = [var.github_subject_prefix]
}
