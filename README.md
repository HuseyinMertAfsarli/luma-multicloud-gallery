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

The AWS state and application stacks are deployed in Stockholm. Synthetic JPEG, PNG, and WebP uploads used the locally corrected signing adapter and automatically reached `READY` through private S3 and Lambda. The browser demo remains local. Production release still requires Azure-to-AWS federation, real Entra sign-in, frontend publication and API integration, GA4, and GitHub Actions OIDC. See the [API contract](docs/frontend-api-contract.md), [AWS evidence](docs/evidence/aws/README.md), [AWS cost model](docs/aws-phase04a.md), and [roadmap](ROADMAP.md).

Phase 05B.3 deployed Azure hosting in East US 2 and published the backend package with Microsoft Entra authentication. The Functions API returns HTTP 200 with `ready:false` for health and HTTP 503 for data requests while production dependencies are absent. The Free Static Web App responds over HTTPS and awaits a separately authorized frontend deployment. See the [Azure deployment evidence](docs/evidence/azure/phase05b3.md) and [Azure infrastructure and runbooks](infra/azure/README.md).

Phase 06A resolved the case-only Terraform comparison in a live no-change plan and prepared the managed-identity credential bridge, workload audience and Key Vault configuration locally. The live Functions deployment is unchanged. [Phase 06A evidence](docs/evidence/azure/phase06a.md) · [Federation approval sequence](docs/azure-aws-federation.md)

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

The Azure Functions v2 API includes Entra JWT validation and photo, like, and upload workflows. The locally prepared production composition requires explicit durable AWS settings, an Entra API registration, a resolved cursor key, and a managed identity workload exchange. The default host keeps data routes closed. See the [backend setup and tests](backend/README.md), [OpenAPI contract](docs/openapi.json), and [storage and lifecycle design](docs/backend-architecture.md).

## AWS deployment

The [AWS stack runbook](infra/aws/README.md) records the reviewed plan, deployment, and verification. The [state bootstrap guide](infra/bootstrap/README.md) covers locking, recovery, and removal. The [Lambda guide](functions/image_processor/README.md) covers the reproducible Linux package.
