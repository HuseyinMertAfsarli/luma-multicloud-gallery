# Azure cleanup runbook

Use only after cleanup is authorized. Confirm the subscription, resource group and Azure state key from the deployment records. Stop scheduled builds and release access, then inventory the resource group and reconcile it to Azure Terraform state. Obtain approval for the exact reviewed destroy plan. Keep operations scoped to the Azure stack.

If production secrets or federation were enabled later, revoke deployment access and workload trust under their respective approved procedures. Remove the hosted frontend and Functions, plan, package storage, vault, managed identity and scoped assignments using the reviewed state. If any resources were configured separately, inventory and remove only approved Luma resources.

Disable production settings before removing the workload role attachment or Entra app-role assignment. Independently inventory the `azure/`, `entra-workload/` and `federation/` state prefixes. Revoking trust prevents new exchanges. Account for the remaining lifetime of any issued STS sessions and signed URLs before final teardown. Record both budgets and current billable Storage and Key Vault operations before removing the approved Azure resources. [Secret lifecycle](../../docs/azure-secret-management.md)

The vault has purge protection and a seven-day soft-delete window. Azure retains it and its deleted secrets for recovery during that window. The vault name remains reserved, and passive retention has no ongoing operation charge. Recovery or purge requests can be billed as normal vault operations. Preserve recovery evidence and let purge protection expire. Verify Azure deployments and live role assignments are gone, no lock remains, and delayed charges have settled. Keep state object versions under the existing backup and retention policy. Preserve the shared state bucket, the AWS application and bootstrap state, the AWS photo bucket and all unrelated resources. Keep the manually managed USD 5 budget in place through final cost reconciliation. [Key Vault soft-delete billing](https://learn.microsoft.com/en-us/azure/key-vault/general/soft-delete-overview)

## Static Web Apps

The two failed Azure Static Web Apps were removed in Phase 07C. Frontend hosting resources now live in `infra/frontend` (private S3 bucket, CloudFront distribution, OAC, function and headers policy). Destroy them with that root before the resource group cleanup, after emptying the frontend bucket (`force_destroy` is false).
