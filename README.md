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

The AWS state and application stacks are deployed in Stockholm. Synthetic JPEG, PNG, and WebP uploads used the locally corrected signing adapter and automatically reached `READY` through private S3 and Lambda. The browser demo remains local. Production release still requires Azure deployment, Azure-to-AWS federation, Entra sign-in verification, a production frontend origin and API connection, GA4, and GitHub Actions OIDC. See the [API contract](docs/frontend-api-contract.md), [AWS evidence](docs/evidence/aws/README.md), [AWS cost model](docs/aws-phase04a.md), and [roadmap](ROADMAP.md).

Phase 05A prepares Azure Static Web Apps Free and Functions Flex Consumption in East US 2. The Azure plan awaits four provider registrations, regional quota verification and the approved separate monthly budget correction. See the [Azure preflight and cost estimate](docs/azure-phase05a.md) and [Azure infrastructure and runbooks](infra/azure/README.md).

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

The Azure Functions v2 API includes Entra JWT validation and photo, like, and upload workflows. Durable mode requires explicit AWS and Entra configuration, including a rotating workload token supplied by a future federation setup. The default local host keeps data routes closed. See the [backend setup and tests](backend/README.md), [OpenAPI contract](docs/openapi.json), and [storage and lifecycle design](docs/backend-architecture.md).

## AWS deployment

The [AWS stack runbook](infra/aws/README.md) records the reviewed plan, deployment, and verification. The [state bootstrap guide](infra/bootstrap/README.md) covers locking, recovery, and removal. The [Lambda guide](functions/image_processor/README.md) covers the reproducible Linux package.
