# AWS application stack

This Terraform stack targets Stockholm (`eu-north-1`). It depends on the [bootstrap state bucket](../bootstrap/README.md) and a built [image processor ZIP](../../functions/image_processor/README.md). No AWS resources were deployed in Phase 04A. See the [preflight, inventory and cost model](../../docs/aws-phase04a.md) and the [DynamoDB design](../../docs/dynamodb-access-patterns.md).

## Local verification

From the repository root, use PowerShell with Terraform 1.15 or newer. The tests use a mocked AWS provider and plan operations.

```powershell
terraform fmt -check -recursive infra
terraform '-chdir=infra/bootstrap' init -backend=false -lockfile=readonly
terraform '-chdir=infra/bootstrap' validate
terraform '-chdir=infra/bootstrap' test
terraform '-chdir=infra/aws' init -backend=false -lockfile=readonly
terraform '-chdir=infra/aws' validate
terraform '-chdir=infra/aws' test
```

Use the existing AWS CLI login and the profile in which it was authorized. Terraform 1.15+ supports AWS login for S3 remote state, and AWS provider 6.23+ supports it for resources. Check identity before planning. If native support is unavailable on a supported workstation, use an isolated AWS config selected with `AWS_CONFIG_FILE` and a separate consumer profile such as `[profile luma-terraform]` with `credential_process = aws configure export-credentials --profile luma-login --format process`. The source profile must be the existing login profile, with its config visible to the AWS CLI. Never put the credential process on the source profile, run it interactively, or redirect its output. Leave global config untouched. [AWS provider and Terraform authentication](https://docs.aws.amazon.com/prescriptive-guidance/latest/terraform-aws-provider-best-practices/security.html) · [HashiCorp S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3) · [AWS CLI login](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html)

## Phase 04B bootstrap and plan

On 12 December 2026, the approved seven-resource bootstrap plan created `luma-tfstate-d67ec4aa3fed` in `eu-north-1`. The seven managed resources are the S3 bucket, public access block, ownership controls, encryption configuration, versioning, TLS-only bucket policy, and lifecycle configuration. AWS API reads confirmed all four public-access blocks, bucket-owner-enforced ownership, SSE-S3 AES256, versioning, a non-public policy, and a 90-day noncurrent lifecycle threshold that retains the ten newest noncurrent versions. An anonymous bucket check returned HTTP 403.

The USD 5 monthly budget has active email contacts for the 85% actual, 100% actual, and 100% forecast alerts. Observed budget spend was USD 0.00 at preflight. The active contact status establishes recipient verification. Alert delivery and Azure budget status still need verification.

Terraform 1.17.3 and AWS provider 6.75.0 migrated the seven bootstrap addresses to `bootstrap/terraform.tfstate` after the versioning propagation window. S3 returned a version ID and AES256 encryption, and the addresses matched the pre-migration inventory. The encrypted local backup remains excluded from Git.

The live concurrency test used two Terraform plans on that same key. A temporary loopback read held the first plan open while S3 showed its encrypted, versioned `.tflock` object. The second plan exited with a state-lock acquisition error. After the first plan completed, a refresh-only plan ran successfully and S3 returned 404 for the released lock. The refresh discovered bucket policy, lifecycle, and versioning metadata added by the separately managed resources during bootstrap. The state object version remained unchanged throughout the lock test. A subsequent normal bootstrap plan proposed no infrastructure changes.

### Bootstrap procedure

Require explicit Phase 04B approval first. Confirm the principal, account, region, Free-plan eligibility, applicable restrictions, alert subscriber delivery, and the permissions needed for the operation being approved. From the repository root, with the authenticated AWS profile selected:

```powershell
aws sts get-caller-identity
aws configure get region
Copy-Item infra/bootstrap/terraform.tfvars.example infra/bootstrap/terraform.tfvars
notepad infra/bootstrap/terraform.tfvars
terraform '-chdir=infra/bootstrap' init '-lockfile=readonly'
terraform '-chdir=infra/bootstrap' plan '-out=bootstrap.tfplan'
terraform '-chdir=infra/bootstrap' show bootstrap.tfplan
```

For a new environment, apply the exact saved bootstrap plan only after approval. Confirm that versioning is enabled and allow 15 minutes after first enabling it before writing objects. Preserve an encrypted local state backup, then migrate and compare the resource addresses. Phase 04B.2 used a Git-ignored, Windows DPAPI CurrentUser backup and checked that it decrypted to the original local state. [AWS versioning guidance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/manage-versioning-examples.html)

```powershell
terraform '-chdir=infra/bootstrap' apply bootstrap.tfplan
Copy-Item infra/bootstrap/bootstrap.backend.tf.example infra/bootstrap/backend_override.tf
notepad infra/bootstrap/backend_override.tf
terraform '-chdir=infra/bootstrap' init -migrate-state '-lockfile=readonly'
terraform '-chdir=infra/bootstrap' state list
```

After state migration and live lock verification, prepare the application plan. Local testing uses the exact origins `http://localhost:5173` and `http://127.0.0.1:5173`. Supply the exact HTTPS Azure frontend origin once that deployment has a verified hostname.

```powershell
backend/.venv/Scripts/python.exe functions/image_processor/build_package.py
Copy-Item infra/aws/backend.hcl.example infra/aws/aws.backend.hcl
notepad infra/aws/aws.backend.hcl
Copy-Item infra/aws/terraform.tfvars.example infra/aws/terraform.tfvars
notepad infra/aws/terraform.tfvars
terraform '-chdir=infra/aws' init -reconfigure '-lockfile=readonly' '-backend-config=aws.backend.hcl'
terraform '-chdir=infra/aws' plan '-out=aws.tfplan'
terraform '-chdir=infra/aws' show aws.tfplan
```

Stop after application plan review. Creating the application stack, granting federated access and deploying with GitHub Actions require separate approvals. Keep `reserved_concurrency = null` while the account quota cannot support a reservation.

### Reviewed Phase 04B.2 application plan

The AWS application initialized against the separate `aws/terraform.tfstate` key using native S3 locking. The reviewed binary plan contains 20 additions, no changes, and no deletions. Its SHA-256 is `baf993fdac50e9adebefed2502776d4f7c824fc04097eb9028a986081b8dcc07`. The locally rebuilt Linux x86-64 Lambda ZIP matches the Phase 04A build hash and passed an archive integrity check.

| Terraform resources | Reviewed settings |
| --- | --- |
| `aws_s3_bucket`, `aws_s3_bucket_public_access_block`, `aws_s3_bucket_ownership_controls`, `aws_s3_bucket_server_side_encryption_configuration`, `aws_s3_bucket_versioning`, `aws_s3_bucket_policy`, `aws_s3_bucket_cors_configuration`, `aws_s3_bucket_lifecycle_configuration`, `aws_s3_bucket_notification` | Private `luma-photos-d67ec4aa3fed` bucket with public access blocked, bucket-owner-enforced ownership, SSE-S3, versioning, TLS-only access, exact local GET/POST origins, version lifecycle rules, and an original-prefix upload notification. |
| `aws_dynamodb_table` | `luma-student-photos`, on-demand capacity, string partition/sort keys `pk` and `sk`, deletion protection. |
| `aws_lambda_function`, `aws_lambda_function_event_invoke_config`, two `aws_lambda_permission` resources | `luma-student-processor`, Python 3.12 x86-64, 512 MiB and 30 seconds. Invocations scoped to the photo bucket/account and reconciliation rule. Two async retries within a 15-minute event age. No concurrency reservation. |
| `aws_cloudwatch_log_group`, `aws_cloudwatch_event_rule`, `aws_cloudwatch_event_target` | Seven-day Lambda logs and reconciliation every 15 minutes. |
| `aws_iam_role`, `aws_iam_role_policy`, `aws_iam_policy` | Lambda-only trust, processor access scoped to the Luma table, log group and S3 object prefixes, and an unattached future backend policy. The backend policy allows writes to originals and reads of derivatives. The policy documents that depend on resource ARNs are rendered at apply. |

Phase 04B.2 ended at plan review. The required services are supported under the AWS Free plan, subject to the account's policies, region restrictions and quotas. The low-traffic AWS model is approximately USD 0.60 per month before credits, including the bootstrap. The observed project budget actual remained USD 0.00 after planning. Billing data can lag. [Cost assumptions](../../docs/aws-phase04a.md) · [AWS Free-plan service support](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html)

### Phase 04C deployment

The approved saved plan applied on 12 December 2026 with 20 additions and no changes or destroys. AWS APIs confirmed the S3 controls, active table and processor, approved Lambda package hash, source-restricted invoke permissions, schedule, log retention, and unattached future backend policy. A fresh plan returned no changes. The encrypted, versioned `aws/terraform.tfstate` contains all 20 addresses and both state lock keys were absent after the plan. [Sanitized AWS evidence](../../docs/evidence/aws/README.md)

Live signed POST verification exposed a global-endpoint redirect and a policy error caused by placing two fields in a single equality condition. After authorization, the local backend signer was corrected to use the Stockholm endpoint and one field per condition. The existing deployed Lambda package and Terraform configuration stayed in place. Three regional signed POSTs then triggered automatic processing for synthetic JPEG, PNG, and WebP files. Each produced versioned WebP derivatives and a `READY` DynamoDB record. Original and derivative anonymous reads returned HTTP 403. Oversized or tampered forms failed at S3, and invalid, mismatched, and oversized-dimension image contents failed in Lambda. [Live integration results](../../docs/evidence/aws/integration.json)

The scheduled rule expired a synthetic reservation and released its quota. After the initial polling timeout, a read-only recheck confirmed the existing partial output had no remaining version or queued job. The tombstone and a separate ready photo's derivative were intact. CloudWatch metrics confirmed scheduled invocations. The exact successful removal time remains unobserved. [Reconciliation evidence](../../docs/evidence/aws/reconciliation-resume.json)

Phase 04C finished with 23 live checks passed. Final cleanup used only registered synthetic IDs and exact S3 version IDs. It preserved the tombstones and idempotency records and left no published synthetic photos, object versions, delete markers, or pending work. [Integration and cleanup evidence](../../docs/evidence/aws/integration.json)

Azure federation, the Azure frontend origin, Entra and production API wiring, analytics, CI deployment, and actual budget email delivery remain open.

Phase 06A verified the existing backend policy is unattached and scoped to the Luma photo table and storage prefixes. The [isolated federation root](../proposals/aws-federation/) owns a proposed IAM OIDC provider, runtime role and policy attachment under `federation/terraform.tfstate`. The AWS app root retains policy, bucket, table and Lambda ownership. Wait for verified live Entra claims before planning new IAM trust. [Federation gates and operator sequence](../../docs/azure-aws-federation.md)

## Authorized application cleanup

Shut off new authorizations first. Drain the queue and disable invocation before enumerating every version and delete marker in the photo bucket. Back up permitted records and state, review deletion-protection changes, and inspect the destruction plan separately before deleting the table, bucket, function, rules, policies and logs. Month-end billing and retained state/object versions need a follow-up check. Remove the bootstrap only after application state is archived and both application stacks are gone. Migrate bootstrap state back to protected local storage and account for every state and lock object version and delete marker. [Bootstrap recovery and removal](../bootstrap/README.md)
