# Luma - Multi-Cloud Photo Sharing Platform

A photo-sharing project with a verified browser-local demo, a locally tested Azure Functions API, and an AWS photo pipeline prepared for deployment review.

## Implemented local demo

- Browse, search, filter, and like sample and local photos.
- Publish browser-generated display copies, manage a local profile, and clear local photos and likes.

## Planned cloud infrastructure

- Azure Static Web Apps
- Azure Functions
- Azure Key Vault
- AWS S3
- AWS Lambda
- AWS DynamoDB
- Terraform
- GitHub Actions with OIDC

## Project Status

Production remains unavailable pending deployment and end-to-end verification of Entra authentication, cross-cloud federation, private media, and analytics. The Phase 04A AWS stack, durable adapters, and image pipeline are verified locally. No AWS resources have been deployed for Luma. See the [API contract](docs/frontend-api-contract.md), [Phase 04A preflight and cost estimate](docs/aws-phase04a.md), and [roadmap](ROADMAP.md).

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

## AWS deployment preparation

The [AWS stack runbook](infra/aws/README.md) covers local Terraform validation and the separately approved Phase 04B bootstrap and plan. The [state bootstrap guide](infra/bootstrap/README.md) covers locking, recovery, and removal. The [Lambda guide](functions/image_processor/README.md) covers the reproducible Linux package.
