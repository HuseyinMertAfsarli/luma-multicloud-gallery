# Luma - Multi-Cloud Photo Sharing Platform

A photo-sharing project with a verified browser-local demo, a locally tested Azure Functions API, and a deployed AWS photo pipeline.

## Implemented local demo

- Browse, search, filter, and like sample and local photos.
- Publish browser-generated display copies, manage a local profile, and clear local photos and likes.

## Cloud infrastructure

- Azure Static Web Apps
- Azure Functions
- Azure Key Vault
- AWS S3
- AWS Lambda
- AWS DynamoDB
- Terraform
- GitHub Actions with OIDC

## Project Status

The AWS state and application stacks are deployed in Stockholm. Synthetic JPEG, PNG, and WebP uploads automatically reached `READY` through private S3 and Lambda. The production Static Web Apps origin is now the sole S3 CORS origin. The browser demo remains available locally. [API contract](docs/frontend-api-contract.md) · [AWS evidence](docs/evidence/aws/README.md) · [Roadmap](ROADMAP.md)

Phase 05B.3 deployed Azure hosting in East US 2. Phase 07C applied the production settings and published the reviewed Functions package through Microsoft Entra One Deploy. The API reports `ready:true`, and anonymous profile requests receive HTTP 401. The Free Static Web App still serves its placeholder. Browser preflights need the pending Function App CORS correction before the frontend is ready for acceptance. [Azure deployment evidence](docs/evidence/azure/phase07c.md) · [Azure infrastructure](infra/azure/README.md)

Phase 06B.3 verified live Azure managed identity federation to AWS and access to the Key Vault cursor secret. Phase 07B deployed the two single-tenant Entra user applications, their service principals, the API identifier URI, and delegated `Gallery.Access` consent. Real user sign-in and the browser-to-cloud photo flow remain pending. [Federation evidence](docs/evidence/azure/phase06b3.md) · [Phase 07B evidence](docs/evidence/azure/phase07b.md) · [Production rollout](docs/entra-user-deployment.md)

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
