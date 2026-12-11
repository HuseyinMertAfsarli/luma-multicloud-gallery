# Luma - Multi-Cloud Photo Sharing Platform

A photo-sharing project with a verified browser-local demo and planned Microsoft Azure and AWS integration.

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

Production remains unavailable until Microsoft Entra ID, Azure Functions, private S3 uploads, DynamoDB, Lambda processing, and GA4 integration are implemented and verified. See the [Phase 03 API contract](docs/frontend-api-contract.md) and [roadmap](ROADMAP.md).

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

Phase 03 adds the Azure Functions v2 application, Entra JWT validation, and locally tested photo, like, and upload workflows. See the [backend setup and tests](backend/README.md), [OpenAPI contract](docs/openapi.json), and [storage and lifecycle design](docs/backend-architecture.md). Production data routes remain closed until durable repositories and private storage adapters are wired.
