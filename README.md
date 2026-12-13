# Luma — Multi-Cloud Photo Gallery

Luma lets users sign in with Microsoft, upload photographs, browse and like published work, and manage their own photos. The production frontend uses React, TypeScript, Vite, Tailwind CSS and MSAL. Azure Functions runs the Python 3.12 REST API. AWS stores data and processes images.

**[Open the production gallery](https://drps8bpm1kvvf.cloudfront.net)** · [API health](https://func-luma-student-e2luma.azurewebsites.net/v1/health) · [API contract](docs/openapi.json) · [Submission checklist and requirements matrix](docs/SUBMISSION_CHECKLIST.md) · [Demo script](docs/DEMO_VIDEO_SCRIPT.md)

## Demo Video

Watch the full project demonstration on YouTube:

[Watch Luma Multi-Cloud Demo](https://youtu.be/ZAhfnj8CuGg)


## Architecture

```mermaid
flowchart LR
    Browser[Browser with MSAL] --> CF[CloudFront]
    CF -->|Origin Access Control| Web[Private S3 frontend bucket]
    Browser <-->|Authorization code and PKCE| Entra[Microsoft Entra ID]
    Browser -->|Delegated JWT| API[Azure Functions REST API]
    API -->|Managed identity| KV[Azure Key Vault]
    API -->|Workload token| STS[AWS regional STS]
    STS -->|Temporary runtime role| API
    API --> DDB[DynamoDB]
    API -->|Short-lived upload form and media URLs| Browser
    Browser -->|Direct private upload| Photos[Private S3 photo bucket]
    Photos -->|ObjectCreated for original prefix| Lambda[AWS Lambda]
    Lambda -->|Sanitized WebP derivatives| Photos
    Lambda -->|READY and derivative keys| DDB
    Schedule[EventBridge reconciliation] --> Lambda
    Browser -->|Consent-gated fixed-URL frame| GA4[GA4]
```

| Provider and service | Role and reason |
| --- | --- |
| **AWS CloudFront and private S3** | Serve HTTPS and cached static bundles without enabling public bucket access. CloudFront provides Origin Access Control, SPA route fallback and security headers. It replaced Azure Static Web Apps after the latter rejected deployment tokens. [Hosting decision](docs/frontend-hosting.md) |
| **AWS S3** | Stores versioned originals and private derivatives, supports scoped presigned uploads and reads, and emits object-created events. |
| **AWS DynamoDB and Lambda** | On-demand DynamoDB stores profiles, photos, status and likes, with transactions for quotas and uniqueness. Event-driven Lambda validates images and builds WebP derivatives without a dedicated server. |
| **AWS EventBridge, CloudWatch, IAM and Budgets** | Scheduled reconciliation handles expired reservations and version cleanup. CloudWatch supports operational inspection. IAM separates processor, Azure runtime and CI permissions. Budgets reports usage and sends threshold alerts. |
| **Azure Functions and Blob Storage** | Flex Consumption hosts the Python REST API with no always-ready instances. Private Azure Storage holds host and deployment artifacts accessed through managed identity. |
| **Microsoft Entra, Managed Identity and Key Vault** | Entra authenticates users in one tenant. The Function App identity resolves a versionless cursor-key reference in Key Vault and obtains a separate workload token for AWS federation. |
| **Azure Monitor and Cost Management** | Azure platform metrics and deployment records support monitoring. Cost Management exposes usage and the monthly budget. |
| **GA4** | Measures consented gallery interactions from an isolated frame so photo identifiers and captions stay outside analytics payloads. |

## Authentication, processing and analytics

The browser obtains a delegated `Gallery.Access` token from Entra. The API verifies the signature, issuer, tenant, audience, expiry and scope and derives ownership from verified claims. The API never sends that token to S3. The Function App obtains a separate workload token from its managed identity, exchanges it at regional AWS STS in `eu-north-1`, and uses the resulting temporary role to access DynamoDB and S3. Key Vault supplies the cursor signing key through an app-setting reference with no secret value in Terraform. [Runtime federation](docs/azure-aws-federation.md) · [Secret handling](docs/azure-secret-management.md)

After reserving a pending photo record and one of 20 active slots, the API issues a short-lived S3 upload form for a JPEG, PNG or WebP up to 5 MiB. S3 invokes Lambda only for `original/`. Lambda validates the actual image, strips metadata, generates optimized display and thumbnail WebP files, and conditionally updates DynamoDB to `ready`. The browser polls status. Gallery responses contain short-lived derivative URLs. EventBridge triggers cleanup of abandoned work, replays and logically deleted media. [Data and processing design](docs/backend-architecture.md) · [AWS evidence](docs/evidence/aws/README.md)

The production GA4 stream uses `G-5FKJ9JLSWV`. Its verified custom events are `photo_upload_completed`, `photo_like`, `photo_unlike`, `photo_view` and `category_filter`. The last event carries only an allowlisted category. Consent controls whether the tag runs, and the isolated page has a fixed URL and title. The assignment lists `photo_upload`; the exact-name variance and property-level privacy checks are documented. [GA4 design and live evidence](docs/analytics.md)

## Local development and deployment

Use Node.js 22, Python 3.12, Terraform 1.17.3 and the AWS and Azure CLIs. From the repository root, start the local browser demo with:

```powershell
$env:VITE_LUMA_MODE = 'demo'
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev
```

Open `http://localhost:5173`. The demo uses browser-local data. Production builds require the genuine public Entra IDs, API scope, API and S3 origins, and GA4 measurement ID supplied in the deployment workflow. The backend guide covers local Functions setup and the pinned Linux package. [Frontend configuration](frontend/README.md) · [Backend setup](backend/README.md) · [Production build settings](.github/workflows/deploy.yml)

1. **State and stacks.** Start with the [state bootstrap runbook](infra/bootstrap/README.md). Initialize each Terraform root with its reviewed backend configuration and provider lockfile. The roots include `infra/aws`, `infra/frontend`, `infra/azure`, and separate roots for Entra, workload federation and CI identities. The shared S3 state bucket uses separate keys, versioning, encryption and native `.tflock` files.
2. **Provision and connect.** Build the [Lambda ZIP](functions/image_processor/README.md), review and deploy the [AWS application](infra/aws/README.md), [Azure hosting](infra/azure/DEPLOYMENT.md) and [AWS frontend](docs/frontend-hosting.md). Use the generated frontend origin for the Entra callback and exact API/S3 CORS rules. Follow the [Entra rollout](docs/entra-user-deployment.md) and [federation runbook](docs/azure-aws-federation.md) for dependency ordering. Review plan contents, Git commit and saved binary SHA-256 before every owner-only apply. Existing production identifiers in committed inputs are specific to this deployment.
3. **Ship the application.** GitHub automatically runs credential-free mocked Terraform PR plans and CI. Production-backed PR plans remain owner-run. On `main`, verified application deployments use narrowly scoped short-lived AWS and Azure OIDC identities. The network, IAM and RBAC stacks remain owner-operated. [CI/CD and exact operational commands](docs/cicd.md) · [Live deployment evidence](docs/evidence/azure/phase09.md)

## Costs, limitations and ownership

The low-traffic estimate is **up to USD 0.95/month before eligible credits** (USD 0.60 AWS application, USD 0.05 hosting and USD 0.30 Azure). On 13 December 2026 the reported monthly actuals were **USD 0.004 AWS** and **USD 0.0022559952 Azure**, with **USD 5 monthly budgets** on both. The AWS Free account plan was active with USD 176.665171 in reported credit. Azure student credit was not verified. Azure Storage and Key Vault can incur usage even if compute is covered by its grant. Costs and budget data can lag. [AWS estimate](docs/aws-phase04a.md) · [Hosting estimate](docs/frontend-hosting.md) · [Azure estimate](docs/azure-phase05b2.md) · [AWS cost screenshot](docs/evidence/aws-cost-console.png) · [Azure cost screenshot](docs/evidence/azure-cost-console.png)

The owner confirmed live sign-in, upload, processing, profile, gallery, likes, deletion and the five emitted GA4 events. Earlier live S3 checks verified expired URL rejection. Two-account ownership isolation, silent renewal and logout, GA4 property settings, the exact upload event name and the Static Web Apps substitution are covered in the checklist. [Browser and GA4 acceptance](docs/evidence/azure/phase07c-acceptance.md)

Git history records one author identity, the repository owner **HuseyinMertAfsarli**. The owner performed the documented production sign-in, photo and GA4 Realtime checks and authorized the cloud rollout. No other team member contributions are documented. [Commit history](https://github.com/HuseyinMertAfsarli/luma-multicloud-gallery/commits/main/)

**Cleanup starts only after recording, review and separate owner approval.** Preserve the cost screenshots, approved data and state recovery copies. Disable deployment, drain active work, review each destroy plan, and retain budgets and remote-state recovery until reconciliation is complete. [Teardown sequence](docs/SUBMISSION_CHECKLIST.md#teardown-after-the-video-and-review-window)

### Actual Cloud Costs and Budget Alerts

Captured on December 13, 2026.

Both cloud providers have a monthly budget of $5.
The observed project costs remain below $0.01 per provider.

#### AWS Budget
![AWS Budget](docs/evidence/aws-budget-console.png)

#### AWS Actual Cost
![AWS Cost](docs/evidence/aws-cost-console.png)

#### Azure Budget
![Azure Budget](docs/evidence/azure-budget-console.png)

#### Azure Actual Cost
![Azure Cost](docs/evidence/azure-cost-console.png)
