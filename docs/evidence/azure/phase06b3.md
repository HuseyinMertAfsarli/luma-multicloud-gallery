# Phase 06B.3 federation and cursor secret

The Phase 06B.2 checkpoint `2387bacd9633ca1f5cf0a493b8ad90ba4de4b1fd` was pushed to and verified on `origin/main`. The four-file checkpoint is limited to the roadmap, private probe runbook, evidence index and [Phase 06B.2 evidence](phase06b2.md). A staged credential-pattern scan and both Git whitespace checks passed. Local probe sources, deployment archives, plans, state and input files were excluded.

## AWS federation deployment

On December 13, 2026, the existing AWS session was renewed. The approved AWS account and Stockholm region, Azure tenant and attached managed identity, exact signed claim inputs, absent federation state and locks, and saved-plan SHA-256 `3c1df6572e9be3d301a83b4adcc5af25a08e174a74144d2559ad9e490b19af0e` were verified before one apply. Terraform added three resources with zero changes and zero destroys.

- The Entra OIDC provider is pinned to the exact live v1 issuer, including its trailing slash, with the verified workload audience as its sole client ID.
- The `luma-student-azure-runtime` role trusts only that provider for `sts:AssumeRoleWithWebIdentity`. One `StringEquals` statement pins `aud` and `oaud` to the signed workload audience and `sub` to the independently verified subject. There are no trust wildcards.
- The role has one managed policy attachment, `luma-student-backend`, and zero inline policies. Its live default policy version grants DynamoDB item and query operations on the Luma table, writes to the gallery `original/` prefix, and reads from `display/` and `thumbnails/`. It grants no Terraform state, unrelated media or tables, IAM administration, or Lambda deployment access.

The fresh federation plan exited 0 with no changes. The federation state object uses AES256 server-side encryption and bucket versioning. The lock history showed three native lock versions and matching release history. No active lock remained. The four pre-existing state objects retained their ETags.

## Key Vault secret creation

The existing RBAC vault `kv-luma-student-e2luma` and the workload's existing Key Vault Secrets User assignment were verified. The operator initially received HTTP 403. A temporary custom role `55ac22f2-1dfc-452c-9342-84db54b796bf` and its one assignment `aa2f251d-17d6-49b3-bacb-4ee8a81a1c91` had zero management actions. They allowed only secret set and read metadata, with an exact lower-case ABAC name condition for `luma-cursor-signing`. The intended metadata check passed. Both an unrelated name and vault-wide list returned 403. No secret-value read permission was given to the operator. [Key Vault ABAC actions and attributes](https://learn.microsoft.com/en-us/azure/key-vault/general/rbac-abac)

An in-memory generator created 48 random bytes and encoded them as URL-safe Base64 without padding. The value went directly into the HTTPS Set Secret request. Only returned metadata was retained. The vault recorded one enabled version. The role assignment and definition were removed and the operator's formerly allowed metadata request again returned 403. The phase added no plaintext Function App setting and placed no secret value in Git, Terraform state, or evidence.

## Private runtime probe preparation

The probe builds on the native scheduled timer proven in Phase 06B.2. The existing bridge exchanges the same signed JWT through regional STS. The worker uses only the returned temporary credentials for signed AWS requests and retrieves the cursor secret with the existing Azure managed identity. The probe adds no HTTP endpoint and preserves the original HTTP routes and host configuration. The gallery had no readable derivative fixture. The owner explicitly authorized one private one-byte non-media object in `display/verification/06b3/`, outside the Lambda upload trigger, and removal of its exact version.

Six focused probe tests and all 31 existing workload bridge tests passed, with zero failures or skips. The expired local package indexed ten HTTP functions and one native timer and had SHA-256 `b539e269d376edc621b288d5c52db8f7d21d0992066b658e2a5df3477633a316`. The full previously accepted suites were not rerun.

## Live runtime verification

One Deploy `5f4af097-e969-4c8a-bfbf-c19ad016ac2c` activated the private ZIP with SHA-256 `f86035b15ec012abfae21fcf2a142adb4b33a6249fb3d5dd8f533f1e157e76bd` and synchronized ten HTTP triggers and one native timer. The first scheduled timer wrote its execution marker at 14:31:00.080 Istanbul time. The operator's temporary Storage definition `5f87ff96-5776-4bb0-99ab-06f9d4945191` and assignment `9778cad4-e1ca-4a45-8d15-73f9d00051ee` followed the Phase 06B.2 design. The exact-name Blob lists returned 200 and broader and unrelated requests returned 403 before deployment.

| Live check | Result |
| --- | --- |
| Managed identity and token | The existing Functions identity obtained an RS256 Entra v1 workload token. Signature, expected issuer and audience, exact configured subject, principal, tenant, application, sole role, and validity window passed. No `azp` was present. |
| Regional STS session | The existing credential bridge succeeded at `sts.eu-north-1.amazonaws.com`. The session identified the expected AWS account, runtime role and session name, and its reported expiry matched the bounded 900-second request. |
| DynamoDB | One projected `GetItem` against a run-specific, nonexistent key in `luma-student-photos` returned HTTP 200. No database record was written. |
| S3 | One signed range GET returned HTTP 206 and one byte from the approved private fixture. The test exercised the existing `display/` read permission. |
| Key Vault | The same Azure identity read the actual cursor secret using the versionless data endpoint. The worker confirmed the enabled version matched provisioning and the generated value met the backend's format and length. The result contained no secret value. |

The worker kept the raw JWT, temporary AWS session credentials and cursor key in memory. The private result contains only verified claims, identifiers and check statuses. The probe's direct Key Vault read verifies data-plane access. App Service reference resolution and public application readiness await the separately reviewed production settings and code rollout.

IAM simulation separately denied seven representative operations against Terraform state, an unrelated S3 prefix, an unrelated DynamoDB table, IAM role creation, and Lambda code deployment. This simulation did not issue those data or control-plane operations. The existing AWS application stack's Terraform drift plan exited 0 with no changes.

## Restoration and cleanup

The 14:31, 14:32 and 14:33 scheduled opportunities elapsed in Istanbul time. One Deploy restoration `6cd9c5f0-4b2f-41a3-b286-468d06a0c1b7` restored the hash-verified Phase 05B.3 ZIP, SHA-256 `cc874c12950cf26063eb6d200c84886c5b68e2faa2089f126ce74fce1759058b`. The previous probe deployment became inactive. Azure listed ten HTTP triggers and zero timers. Health returned HTTP 200 with `ready:false`. Photos and profile returned HTTP 503 with `SERVICE_UNAVAILABLE`. The app settings and managed identity matched preflight. Shared-key access, anonymous Blob access, and basic FTP and SCM publishing authentication stayed disabled.

Both exact private probe blobs under `verification/06b3/63f147573ba742dfb3fec273ace2be1a/` returned 202 when deleted. HEAD and prefix checks confirmed their absence. Azure reported the exact Storage assignment and role definition absent, the RBAC inventory matched preflight, and the previously allowed prefix returned 403. The S3 fixture `display/verification/06b3/f896cbffb64344708585665b18012604.bin` was deleted by its exact version. A version listing confirmed zero versions and zero delete markers at that key. The IAM federation resources and the genuine Key Vault secret were retained for production integration.

A fresh Azure hosting drift plan exited 0 with no changes. Both USD 5 monthly budgets were active. Visible Azure spend was USD 0.0018272744 and AWS spend was USD 0.004.

## Unapplied production previews

The live browser origin is `https://gentle-forest-07922470f.8.azurestaticapps.net`. The existing API config already uses this exact origin. The current S3 upload CORS rule still lists only the two localhost development origins.

| Preview | Actions | SHA-256 |
| --- | --- | --- |
| `infra/proposals/entra/phase06b3-next-user-registrations.tfplan` | 3 additions, 0 changes, 0 destroys | `510e00816f478437f5738aa1b25851dcc58106290d787a560c46eb2130e2030f` |
| `infra/aws/phase06b3-next-production-cors.tfplan` | 0 additions, 1 in-place change, 0 destroys | `ee49b49ce607e5c575b03651bd0c7cc29fdf606d1862697a6b57810be31fd416` |

The Entra preview covers the single-tenant API registration with a v2 delegated `Gallery.Access` scope, the API identifier URI and the single-tenant SPA with the production root redirect URI. It is a local proposal preview without service principals or delegated admin consent. Review those dependencies and durable state placement before authorizing an end-user deployment. The AWS preview changes only the gallery bucket's CORS origin list to the verified production origin.

The Azure production inputs remain a draft outside the Terraform root because the genuine user API client ID is pending. Azure already references the correct user-assigned identity through `keyVaultReferenceIdentity`. The production settings plan must attach the versionless Key Vault secret reference to `LUMA_CURSOR_SECRET`. After separate approval, deploy the end-user registrations and consent, generate and review the settings plan, roll out the production backend, apply the exact S3 browser CORS change, and publish the production frontend. [Production deployment procedure](../../../infra/azure/DEPLOYMENT.md#production-integration-sequence)
