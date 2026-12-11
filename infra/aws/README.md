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

Require explicit Phase 04B approval first. Confirm the principal, account, region, Free-plan eligibility, applicable restrictions, alert subscriber delivery, and the permissions needed for the operation being approved. From the repository root, with the authenticated AWS profile selected:

```powershell
aws sts get-caller-identity
aws configure get region
Copy-Item infra/bootstrap/terraform.tfvars.example infra/bootstrap/terraform.tfvars
notepad infra/bootstrap/terraform.tfvars
terraform '-chdir=infra/bootstrap' init -lockfile=readonly
terraform '-chdir=infra/bootstrap' plan -out=bootstrap.tfplan
terraform '-chdir=infra/bootstrap' show bootstrap.tfplan
```

If the owner separately authorizes creating the state bucket after reviewing that plan:

```powershell
terraform '-chdir=infra/bootstrap' apply bootstrap.tfplan
Copy-Item infra/bootstrap/bootstrap.backend.tf.example infra/bootstrap/backend_override.tf
notepad infra/bootstrap/backend_override.tf
terraform '-chdir=infra/bootstrap' init -migrate-state -lockfile=readonly
terraform '-chdir=infra/bootstrap' state list
```

If the approved state bucket exists and the migration is verified, prepare the application plan:

```powershell
backend/.venv/Scripts/python.exe functions/image_processor/build_package.py
Copy-Item infra/aws/backend.hcl.example infra/aws/aws.backend.hcl
notepad infra/aws/aws.backend.hcl
Copy-Item infra/aws/terraform.tfvars.example infra/aws/terraform.tfvars
notepad infra/aws/terraform.tfvars
terraform '-chdir=infra/aws' init -reconfigure -lockfile=readonly -backend-config=aws.backend.hcl
terraform '-chdir=infra/aws' plan -out=aws.tfplan
terraform '-chdir=infra/aws' show aws.tfplan
```

Stop after application plan review. Creating the application stack, granting federated access and deploying with GitHub Actions require separate approvals. Keep `reserved_concurrency = null` while the account quota cannot support a reservation.

## Authorized application cleanup

Shut off new authorizations first. Drain the queue and disable invocation before enumerating every version and delete marker in the photo bucket. Back up permitted records and state, review deletion-protection changes, and inspect the destruction plan separately before deleting the table, bucket, function, rules, policies and logs. Month-end billing and retained state/object versions need a follow-up check. Remove the bootstrap only after application state is archived and both application stacks are gone.
