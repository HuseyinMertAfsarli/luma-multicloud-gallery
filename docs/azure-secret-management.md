# Cursor-signing secret for Azure Functions

`LUMA_CURSOR_SECRET` signs pagination cursors. The deployed Standard RBAC vault is `kv-luma-student-e2luma`. ARM previously verified the Function App's `keyVaultReferenceIdentity` matches the deployed user-assigned identity, which holds Key Vault Secrets User only on this project vault. Define `LUMA_CURSOR_SECRET` as the versionless reference `@Microsoft.KeyVault(SecretUri=https://kv-luma-student-e2luma.vault.azure.net/secrets/luma-cursor-signing/)` via the Azure Terraform production settings. Terraform sees the reference string and no secret value. The locally updated backend rejects a missing, blank, malformed-length or unresolved literal `@Microsoft.KeyVault(...)` value.

## Separately authorized creation

Use an already authorized data-plane secret writer. If the owner lacks write access, separately approve a time-limited Key Vault Secrets Officer assignment at this vault only and record its assignment ID. Leave the Function App identity at its existing reader scope. The body of the secret is a 48-byte cryptographically random value encoded as URL-safe Base64 without padding. Avoid echoing it, passing the value as an argument or putting it in source-controlled input. The following operator steps are for a later approved phase:

```powershell
$vault = 'kv-luma-student-e2luma'
$file = [IO.Path]::GetTempFileName()
$random = [Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = [byte[]]::new(48)
try {
    $random.GetBytes($bytes)
    $value = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
    [IO.File]::WriteAllText($file, $value, [Text.UTF8Encoding]::new($false))
    az keyvault secret set --vault-name $vault --name luma-cursor-signing --file $file --only-show-errors --output none
    if ($LASTEXITCODE -ne 0) { throw 'Key Vault write failed' }
} finally {
    [Array]::Clear($bytes, 0, $bytes.Length)
    $value = $null
    $random.Dispose()
    Remove-Item -LiteralPath $file -ErrorAction Stop
}
```

Run in the authorized operator's private temporary directory on encrypted storage. Verify the Key Vault reference through App Service reference status or an approved private in-worker readiness check. Report only resolution and enablement, and remove the temporary operator grant when complete. An ephemeral file still uses the underlying storage. Use an approved in-memory API client if local secret files are prohibited.

Rotate by adding a new version during a controlled window. App Service's versionless reference cache can retain the previous value for up to 24 hours. With separate authorization, use the documented config-reference refresh operation and recycle workers as needed to reload their startup configuration. Verify the active version privately by metadata. The cursor implementation uses one key, so old cursors may need to restart pagination after rotation. Delete or recover versions only under the approved cleanup procedure. The vault retains deleted contents for seven days with purge protection. Phase 06A created no key or secret.

[App Service Key Vault references and refresh](https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references) · [Vault soft delete](https://learn.microsoft.com/en-us/azure/key-vault/general/soft-delete-overview)
