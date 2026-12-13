# Luma - Multi-Cloud Photo Sharing Platform

A photo-sharing project with a verified browser-local demo, a locally tested Azure Functions API, and a deployed AWS photo pipeline.

## Implemented local demo

- Browse, search, filter, and like sample and local photos.
- Publish browser-generated display copies, manage a local profile, and clear local photos and likes.

## Cloud infrastructure

- Amazon CloudFront
- Azure Functions
- Azure Key Vault
- AWS S3
- AWS Lambda
- AWS DynamoDB
- Terraform
- GitHub Actions with OIDC

## Project Status

The production frontend is served from private S3 through CloudFront. The Azure Functions API uses Microsoft Entra user authentication and an Azure managed identity to obtain short-lived AWS credentials. Photo originals remain private in S3. Lambda creates sanitized derivatives and records processing status in DynamoDB. The browser demo remains available locally. [Production gallery](https://drps8bpm1kvvf.cloudfront.net) · [Frontend hosting](docs/frontend-hosting.md) · [API contract](docs/frontend-api-contract.md)

The production browser flow previously passed owner sign-in, synthetic upload, processing, gallery and profile display, like and unlike, and deletion. GA4 runs in an isolated, consent-gated frame. [Production acceptance](docs/evidence/azure/phase07c-acceptance.md) · [Analytics](docs/analytics.md)

GitHub pull requests run credential-free CI. The owner runs the production Terraform plan locally against the exact reviewed PR head. Automatic runs from `main` have deployed the Azure backend and AWS frontend using short-lived OIDC credentials. [CI/CD runbook](docs/cicd.md) · [Phase 09 evidence](docs/evidence/azure/phase09.md)

## Local frontend

From the repository root:

```powershell
Set-Location .\frontend
npm.cmd ci
$env:VITE_LUMA_MODE = 'demo'
npm.cmd run dev
```

Open `http://localhost:5173` and select **Open local demo**. See the [frontend guide](frontend/README.md) for production configuration, photo limits, cleanup, verification, and credits.

## Local backend

The Azure Functions v2 API includes Entra JWT validation and photo, like, and upload workflows. The locally prepared production composition requires explicit durable AWS settings, an Entra API registration, a resolved cursor key, and a managed identity workload exchange. The default host keeps data routes closed. Frontend hosting moved from Azure Static Web Apps, which rejected every deployment token, to private S3 behind CloudFront (see [frontend hosting](docs/frontend-hosting.md)); Luma is published there and accepted end to end with real Microsoft sign-in, a full photo workflow and owner-verified GA4 custom events ([evidence](docs/evidence/azure/phase07c-acceptance.md), [analytics](docs/analytics.md)). GA4 admin settings and a few acceptance checks remain unverified and are listed in the evidence. CI/CD with short-lived OIDC credentials is documented in [CI/CD and OIDC](docs/cicd.md). See the [backend setup and tests](backend/README.md), [OpenAPI contract](docs/openapi.json), and [storage and lifecycle design](docs/backend-architecture.md).

## AWS deployment

The [AWS stack runbook](infra/aws/README.md) records the reviewed plan, deployment, and verification. The [state bootstrap guide](infra/bootstrap/README.md) covers locking, recovery, and removal. The [Lambda guide](functions/image_processor/README.md) covers the reproducible Linux package.
