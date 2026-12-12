# AWS evidence

## Phase 04C read-only preflight

Recorded on 12 December 2026 at 03:32 Istanbul time. Evidence covers the approved artifact and the existing remote-state stack. Application deployment and live photo processing were pending when this entry was recorded.

| Check | Source | Result |
| --- | --- | --- |
| AWS identity and region | AWS STS and AWS CLI configuration | Temporary `aws login` assumed role matched the approved account. Region `eu-north-1`. |
| Account plan and credits | AWS Free Tier API | `FREE`, `ACTIVE`. Approximately USD 136.67 remaining. Reported expiry 20 May 2027. |
| Budget and current reported spend | AWS Budgets and AWS User Notifications Contacts APIs | USD 5 monthly, USD 0.00 visible actual spend, and active email contacts for actual 85%, actual 100%, and forecast 100%. Visible spending can lag. Actual receipt of a budget alert remains unverified. |
| Bootstrap state and lock presence | Amazon S3 ListObjectsV2 and HeadObject | The existing bucket contained the versioned, AES256-encrypted `bootstrap/terraform.tfstate` object. No active bootstrap or application lock was listed. |
| Application name availability | Amazon S3, DynamoDB, Lambda, EventBridge, CloudWatch Logs, and IAM read APIs | The proposed photo bucket returned HTTP 404. The planned table, function, rule, log group, role, and managed policy names were absent. |
| Application plan | Terraform 1.17.3, AWS provider 6.75.0, and saved-plan inspection | 20 additions, zero changes, and zero destroys. The saved configuration and expected deployment inputs matched. SHA-256 `baf993fdac50e9adebefed2502776d4f7c824fc04097eb9028a986081b8dcc07`. |
| Deployment package | Local ZIP integrity check and saved-plan source hash | SHA-256 `2b3288af20fbc76fe7f943b2858d0157af92550fe0718d3a505e30615dd478ae` matched the approved artifact and the Lambda source hash recorded in the plan. |

The planned low-traffic AWS estimate remains approximately USD 0.60 per month before credits. [Cost assumptions](../../aws-phase04a.md)

## Local regression checks

Recorded on 12 December 2026 after preflight. Backend pytest used an isolated DynamoDB Local instance. Terraform tests used the mocked AWS provider and disabled remote backend initialization. Frontend tests ran against the byte-matched tracked frontend in an isolated local copy.

| Source | Result |
| --- | --- |
| Backend pytest and Ruff | 121 passed, zero skipped or failed. Lint and format checks passed. |
| Terraform format, validation, and mocked tests | Both stacks formatted and validated. Three mocked tests passed, zero skipped or failed. |
| Frontend lint, production build, and Playwright | Lint and build passed. All 28 tests passed, zero skipped or failed. |

No live DynamoDB writes, uploads, Lambda executions, or synthetic cleanup were performed during preflight.

## Phase 04C deployment

On 12 December 2026, Terraform applied the approved application plan with 20 additions, zero changes, and zero destroys. It finished at 03:37 Istanbul time. The Phase 04B.2 documentation checkpoint is `ddadb315f752784501a3f42644367e157f22adf4`.

- [Deployed inventory](inventory.json) records read-only AWS API checks for S3, DynamoDB, Lambda, EventBridge, CloudWatch Logs, IAM, and application state.
- A fresh Terraform plan reported no infrastructure changes. Terraform listed 20 managed remote-state addresses, and S3 returned HTTP 404 for both the bootstrap and application lock keys after the plan.
- [Live integration checks](integration.json) records timestamped, sanitized results from the production adapters, signed test requests, and deployed AWS services. The test fixture registry stayed outside source control.
- [Signed thumbnail expiry](media-expiry.json) records HTTP 200 before expiry and HTTP 403 after the same 120-second signature expired. The signed URL was kept in memory.
- [Post-deployment costs](cost.json) records visible AWS Budget spend, the active Free plan, and the model used for comparison.

The first signing attempt encountered an S3 temporary redirect. A regional retry received `InvalidPolicyDocument` because one equality condition contained two properties. The authorized local signer fix pins the Stockholm endpoint and emits one equality condition per field. The corrected signer produced automatic JPEG, PNG, and WebP runs against the unchanged deployed Lambda. Historical attempts remain in the integration evidence separately from the final check results.

## Reconciliation and refreshed verification

The original scheduled check verified reservation expiration and quota release, then timed out waiting for the existing partial output. The first resume attempt was blocked by an expired AWS login. After reauthentication to the approved Stockholm account, the fixture had zero S3 versions and zero queued jobs. Its DynamoDB tombstone and a separate ready photo's derivative were still intact. EventBridge metrics confirmed scheduled invocations, and filtered Lambda logs showed no matching deferrals or execution timeouts during the initial two-hour window. The deployed handler does not log the exact time a successful cleanup completes. The polling timeout remains in the historical results. [Reconciliation evidence](reconciliation-resume.json)

A subsequent unsaved plan returned no changes. The encrypted and versioned bootstrap and application state objects were present, the application state listed all 20 addresses, and both lock objects returned HTTP 404 after the plan. The active Free plan showed USD 176.67 remaining, the USD 5 monthly budget showed USD 0.00 visible actual spend, and all three budget email contacts were active. AWS billing can lag. [Remote state and drift](remote-state-final.json) · [Refreshed costs and budget](cost-final.json)

On 12 December 2026, the resumed local run passed all 121 backend tests and Ruff, both Terraform validations and all three mocked Terraform tests, and frontend lint and build. The first Playwright run passed 27 tests and failed one sign-in focus assertion. An unchanged full rerun passed all 28 tests.

## Synthetic cleanup and final counts

The cleanup used the existing registry of 36 synthetic fixture IDs. It removed nine exact S3 object versions and nine synthetic profile or zero-quota rows, and acknowledged 32 registered cleanup jobs after verifying that their work was complete. It retained 35 tombstones and 35 idempotency rows. The final checks found zero published synthetic photos, zero photo-bucket object versions or delete markers, and zero pending work jobs. [Cleanup results](integration.json)

All 22 checks in the integration ledger passed, plus the independent signed thumbnail expiry check, for 23 live checks passed with zero outstanding failures or skips. The ledger preserves the earlier signing failures and the reconciliation polling timeout. [Live integration ledger](integration.json) · [Signed thumbnail expiry](media-expiry.json)
