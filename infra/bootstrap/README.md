# Terraform state bootstrap

The bootstrap stack owns a dedicated S3 state bucket in Stockholm (`eu-north-1`). It enables Block Public Access, bucket-owner-enforced ownership, SSE-S3, versioning and TLS-only access. Terraform prevents accidental bucket destruction. Noncurrent state versions are eligible for expiration after 90 days once more than ten newer noncurrent versions exist. State may contain sensitive resource values. Restrict state readers, keep encrypted backups, and omit state, saved plans and backend overrides from Git.

## First bootstrap

Phase 04A authorizes local validation only. Follow the [Phase 04B runbook](../aws/README.md) after approval to plan the bootstrap with local state. Apply the reviewed saved bootstrap plan only with explicit creation approval. Keep a protected local backup of that bootstrap state until migration and read-back succeed. Copy `bootstrap.backend.tf.example` to the ignored `backend_override.tf`, set the approved bucket, then run `terraform init -migrate-state` from this directory. Confirm the expected state addresses with `terraform state list` and verify locking in a separately approved operation. The keys are:

| Stack | State object |
| --- | --- |
| Bootstrap | `bootstrap/terraform.tfstate` |
| AWS application | `aws/terraform.tfstate` |
| Future Azure application | `azure/terraform.tfstate` |

Each backend uses S3 native locking with `use_lockfile = true`. A stack operator needs bucket-level `s3:ListBucket` scoped by that stack's prefix, `s3:GetObject` and `s3:PutObject` on its exact state object, plus `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject` on the associated `.tflock` object. Give a separate recovery principal version-list and version-read permissions. Application roles need no state access. Keep future GitHub state access per stack and limit any deployment trust to the approved repository and branch or protected environment.

## Recovery and removal

Stop concurrent runs. For a stale lock, confirm the recorded owner is no longer running before using `terraform force-unlock` with the exact lock ID. For damaged state, have the recovery operator identify the previous S3 version, download it to a restricted location and review the lineage, serial and resources against the current state. Recover through an approved state operation with an independent backup and state lock, then review a refresh-only plan. Keep state content out of console logs. Do not automatically replace current state with an older version.

For authorized removal, remove the Azure and AWS application stacks while their backends remain intact. Archive all three states, switch the bootstrap back to protected local state, and verify the migration. Review a separate change to lift `prevent_destroy`, explicitly empty bucket versions and delete markers, and then run the approved bootstrap destruction. Verify state backup retention and billing afterward. No deletion or migration occurred in Phase 04A.
