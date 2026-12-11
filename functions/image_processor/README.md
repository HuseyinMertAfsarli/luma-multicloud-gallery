# Luma image processor

The Python 3.12 Lambda receives `ObjectCreated` events for versioned `original/<photo-id>` keys and handles reconciliation from one approved EventBridge rule. The handler matches the bucket, key and generation, then conditionally acquires a processing lease on the specific S3 version. It verifies the declared and actual length and JPEG, PNG or WebP payload. Animated images, malformed images and images above 5 MiB, 8192 pixels per edge or 24 million pixels are rejected. The worker applies EXIF orientation, renders fresh pixels, and writes WebP display and thumbnail objects with maximum edges of 2048 and 900 respectively. Embedded EXIF, GPS, XMP and ICC metadata are not carried across.

Fresh lease-specific paths prevent a late invocation from overwriting published media. Ready is set only after both puts succeed. Expected invalid images become failed records. Infrastructure failures are retryable and a 15-minute scheduled sweep retries expired leases, releases pending quota, removes partial and abandoned objects, and drains deletion work. A fully lost or delayed event that arrives after reservation expiry requires the owner to renew or upload again. Cleanup preserves the exact ready original and only deletes other versions after the signed form expiry and a grace period. Logs record outcome codes without signed URLs, originals, metadata or credentials.

## Build for AWS Lambda Linux

```powershell
backend/.venv/Scripts/python.exe functions/image_processor/build_package.py
```

Build with Python 3.12 from the repository root. The script downloads hash-pinned Python dependencies as Linux x86-64 wheels, verifies ELF native extensions, and uses sorted files and fixed ZIP timestamps. The ZIP is generated under the ignored `functions/image_processor/build/` directory. Check wheel-lock changes and rerun tests before rebuilding for a different architecture. Windows can produce the package but cannot execute its Linux extensions. Invoke a real Lambda only after explicit deployment authorization.

For local behavior tests, use `backend/tests/test_image_processor.py` with [DynamoDB Local](../../backend/README.md) and version-aware S3 doubles. See [AWS application stack](../../infra/aws/README.md) for local Terraform verification.
