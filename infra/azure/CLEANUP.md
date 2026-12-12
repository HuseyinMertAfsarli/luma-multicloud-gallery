# Azure cleanup runbook

Use only after cleanup is authorized. Confirm the subscription, resource group and Azure state key from the deployment records. Stop scheduled builds and release access, then inventory the resource group and reconcile it to Azure Terraform state. Obtain approval for the exact reviewed destroy plan. Keep operations scoped to the Azure stack.

If production secrets or federation were enabled later, revoke deployment access and workload trust under their respective approved procedures. Remove the hosted frontend and Functions, plan, package storage, vault, managed identity and scoped assignments using the reviewed state. If any resources were configured separately, inventory and remove only approved Luma resources.

The vault has purge protection and a seven-day soft-delete window. Azure retains it and its deleted secrets for recovery during that window. Preserve recovery evidence and do not attempt to bypass protection. Verify Azure deployments and live role assignments are gone, no lock remains, and delayed charges have settled. Keep state object versions under the existing backup and retention policy. Preserve the shared state bucket, the AWS application and bootstrap state, the AWS photo bucket and all unrelated resources.
