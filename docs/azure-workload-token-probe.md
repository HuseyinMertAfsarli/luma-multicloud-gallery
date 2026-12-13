# Proposed private workload token verification

This procedure is for a separately approved Phase 06B.2. It uses the existing Flex Function App and user-assigned identity, with no public HTTP diagnostic route, host master key, production configuration, new cloud service, or credential export. The probe package is disposable. Review and authorize its exact SHA-256, the subsequent restoration of the current package, and the two temporary blob objects before running it.

## Prepare the temporary package and a private result

1. Verify the deployed baseline artifact at `build/luma-api.zip` has SHA-256 `cc874c12950cf26063eb6d200c84886c5b68e2faa2089f126ce74fce1759058b`. Copy its contents to a private ignored staging directory. Preserve the ten HTTP triggers and the existing fail-closed app settings.
2. Add one non-HTTP Python timer to the temporary package and preserve the original `host.json`. Schedule it each minute with `0 * * * * *`, disable startup invocation, and enable schedule monitoring. Embed a unique run ID, UTC activation and hard expiry in the package. After deployment and trigger synchronization, confirm at least three upcoming minute boundaries inside the window. Pin the tenant ID, managed identity client ID, its distinct principal object ID, and the workload audience. Use only `verification/06b2/<run>/claim.json` and `verification/06b2/<run>/result.json` in `function-packages` for probe evidence. [Timer trigger settings](https://learn.microsoft.com/en-us/azure/azure-functions/functions-bindings-timer#decorators)
3. In the running worker, emit a fixed execution log before contacting the identity endpoint. Select the attached identity by `client_id` and use the platform `IDENTITY_ENDPOINT` with its `X-IDENTITY-HEADER` for a Storage-scoped bearer token. Write the private execution marker using `If-None-Match: *` before requesting a workload token. A conflicting marker blocks any further workload-token requests across workers. A fresh worker may still need a Storage token to check the marker. Retry transient errors only within the hard window. Keep the existing host Storage role, verify exact-path operator read and cleanup access before rollout, and remove temporary access after both objects are gone.
4. Use the same identity endpoint to request the new `api://<workload-application-id>` resource. Keep the response only in worker memory. Fetch only the pinned tenant's public v1 metadata over HTTPS and use its vetted Microsoft JWKS URI. Select the RSA key by `kid`, allow RS256 only, and validate the signature, exact trailing-slash issuer, exact audience, `exp` and `nbf`. Require `ver=1.0`, the expected `tid`, `oid` equal to the verified principal object ID, `appid` equal to the selected client ID, and exactly the expected app-only `Luma.AwsExchange` role. Check absence of delegated scope and the presence or absence of `azp`. Accept a subject for review only after the signature and expected identity checks pass. Compare it to the principal ID and record the comparison without assuming equality.
5. Write a bounded JSON result containing only the run ID, verified flags, and the verified `sub` value. On failure, write at most a fixed error category, with no headers, tokens, claims payload, signed URLs, key material, or exception text. Use the existing authorized Storage identity, HTTPS, and `If-None-Match: *` for the result. Never send the workload JWT to a decoder site or any recipient outside the approved verification flow.

## Deployment and restoration commands for separate approval

Build and inspect the temporary ZIP from the reviewed source and substitutions before approving a deploy. Verify both the contents and the Linux file permissions of added or replaced entries. Match the baseline archive's Unix regular-file mode `0644` for `function_app.py` and the new Python modules. Index and invoke an expired probe using Core Tools and Python 3.12 locally before building the live package. Use Azure CLI One Deploy with remote build disabled and keep FTP and SCM basic authentication disabled. Use exact file hashes and the existing subscription, resource group, and Function App.

```powershell
$target = az account show --subscription Luma-MultiCloud -o json | ConvertFrom-Json
$group = 'rg-luma-student-e2luma'
$app = 'func-luma-student-e2luma'
$store = 'lumafunce2luma'
$container = 'function-packages'
# Set $run and $approvedProbeSha to the reviewed run identifier and exact ZIP hash.
if ($target.name -ne 'Luma-MultiCloud' -or $target.state -ne 'Enabled') { throw 'Unexpected Azure target' }
if ((Get-FileHash build/luma-api-06b2-probe.zip -Algorithm SHA256).Hash -ne $approvedProbeSha) { throw 'Probe hash differs' }
if ((Get-FileHash build/luma-api.zip -Algorithm SHA256).Hash -ne 'cc874c12950cf26063eb6d200c84886c5b68e2faa2089f126ce74fce1759058b') { throw 'Restore hash differs' }
az functionapp deployment source config-zip --subscription $target.id --resource-group $group --name $app --src build/luma-api-06b2-probe.zip --build-remote false
if ($LASTEXITCODE -ne 0) { throw 'Probe publish did not succeed. Verify the running package and follow restoration.' }
curl.exe -fsS --max-time 15 "https://$app.azurewebsites.net/v1/health"
az storage blob download --subscription $target.id --account-name $store --container-name $container --name "verification/06b2/$run/result.json" --file build/phase06b2-probe-result.json --auth-mode login --only-show-errors --output none
```

Use only a bounded read window. Restore the hash-verified baseline on success, at expiry, or if the probe fails. Verify the ten existing HTTP triggers and their fail-closed smoke behavior again. Clean up only the two approved blob paths after retaining sanitized evidence. The downloaded private result stays ignored and contains no credential.

```powershell
az functionapp deployment source config-zip --subscription $target.id --resource-group $group --name $app --src build/luma-api.zip --build-remote false
if ($LASTEXITCODE -ne 0) { throw 'Restore did not succeed. Preserve evidence and stop.' }
az storage blob delete --subscription $target.id --account-name $store --container-name $container --name "verification/06b2/$run/claim.json" --auth-mode login --only-show-errors --output none
az storage blob delete --subscription $target.id --account-name $store --container-name $container --name "verification/06b2/$run/result.json" --auth-mode login --only-show-errors --output none
```

## AWS trust gate

If the verified v1 token has the expected issuer and exact audience and has no `azp`, pin its audience in both IAM `aud` and `oaud` conditions and pin the actual `sub`. If `azp` is present, AWS maps it to `aud` and puts the original token audience in `oaud`. Stop and review the trust design and bridge before any AWS plan in that case. Never substitute the managed identity client ID or object ID for an unverified subject.

After the review, set the existing temporary AWS profile and enter the approved account, verified tenant, audience, and subject in the ignored `infra/proposals/aws-federation/terraform.tfvars`. Create the ignored `federation.backend.hcl` from the example and include the approved account guard. Then initialize only the isolated `federation/terraform.tfstate` prefix and plan:

```powershell
terraform '-chdir=infra/proposals/aws-federation' init -reconfigure -lockfile=readonly '-backend-config=federation.backend.hcl' -input=false
terraform '-chdir=infra/proposals/aws-federation' plan -input=false -lock-timeout=45s '-out=phase06b2-aws-federation.tfplan'
terraform '-chdir=infra/proposals/aws-federation' show -no-color phase06b2-aws-federation.tfplan
Get-FileHash infra/proposals/aws-federation/phase06b2-aws-federation.tfplan -Algorithm SHA256
```

Expect only the IAM OIDC provider, one role and one attachment of the existing backend policy. Review the exact credential subject and audience conditions, permission scope and action counts before requesting separate apply approval.

[Managed identity endpoint](https://learn.microsoft.com/en-us/azure/app-service/overview-managed-identity) · [Entra JWT claims](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference) · [AWS OIDC condition mapping](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_iam-condition-keys.html)
