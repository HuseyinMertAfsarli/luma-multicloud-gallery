# Luma - Project Specification

## 1. Project Overview

Luma is a multi-cloud photo-sharing platform where users can
upload their own photographs, discover photos shared by other
users, and like their favorite photographs.

## 2. Functional Requirements

- Microsoft Entra ID sign-in
- Upload JPEG, PNG and WebP photographs
- Add photo titles, descriptions and categories
- Browse photographs uploaded by other users
- Like and unlike photographs
- View personal profile and uploaded photographs
- View liked photographs
- Delete own photographs
- Display image processing status
- Automatically generate optimized thumbnails

## 3. Technology Stack

Frontend:
- React
- TypeScript
- Vite
- Tailwind CSS
- Microsoft MSAL
- Google Analytics 4

Backend:
- Python 3.12
- Azure Functions
- REST API
- JWT validation
- Boto3

AWS:
- S3 private bucket
- DynamoDB
- Lambda
- IAM
- CloudWatch
- AWS Budgets

Azure:
- Static Web Apps
- Azure Functions
- Microsoft Entra ID
- Key Vault
- Managed Identity
- Azure Monitor
- Cost Management

DevOps:
- Terraform
- Remote state
- GitHub Actions
- OIDC federation

## 4. Database

Users:
- user_id
- display_name
- created_at

Photos:
- photo_id
- user_id
- title
- description
- category
- original_key
- thumbnail_key
- like_count
- status
- created_at

Likes:
- photo_id
- user_id
- created_at

## 5. Image Processing

1. User requests an upload authorization.
2. Backend validates the Entra access token.
3. Backend creates a pending photo record.
4. User uploads the image to private S3 storage.
5. S3 ObjectCreated event triggers AWS Lambda.
6. Lambda validates the image.
7. Lambda removes sensitive image metadata.
8. Lambda generates an optimized WebP thumbnail.
9. Lambda updates the DynamoDB photo record.
10. Frontend displays the processed photograph.

## 6. Security Requirements

- No secrets in source code or Git history.
- Secrets must be stored in a cloud vault.
- Private S3 bucket with public access blocked.
- Short-lived presigned URLs.
- Backend must validate Entra access tokens.
- Users can only delete their own photographs.
- Duplicate likes must be prevented.
- Least-privilege IAM permissions.
- GitHub Actions must authenticate through OIDC.
- Validate file size, type and image contents.
- Maximum initial upload size: 5 MB.
- Maximum initial quota: 20 photographs per user.
- Prevent recursive Lambda invocations.
- Handle duplicate S3 events safely.
- Do not send personal information to GA4.

## 7. Analytics Events

- photo_upload
- photo_like
- photo_unlike
- photo_view
- category_filter

## 8. Infrastructure Requirements

- At least two cloud providers.
- All supported infrastructure managed through Terraform.
- Separate AWS and Azure Terraform stacks.
- Remote state with locking.
- Pull requests run checks and Terraform plan.
- Merge to main triggers deployment.
- Document and justify any manual resources.

## 9. Cost Requirements

- Target total cost: USD 0-5.
- Maximum project cost: USD 30.
- Configure USD 5 budget alerts on both providers
  before provisioning application resources.
- Avoid always-on expensive infrastructure.
- Destroy unused resources after recording.
- Preserve cost evidence before cleanup.

## 10. Deliverables

- GitHub repository
- Application source code
- Terraform infrastructure
- GitHub Actions workflows
- Architecture diagram
- Deployment instructions
- Cost estimate
- Actual cost screenshots
- Team member contributions
- Demo video of maximum 10 minutes
- Security and integration test evidence

## 11. Acceptance Criteria

- Users can sign in with Microsoft Entra ID.
- Backend rejects invalid or expired tokens.
- Authenticated users can upload photographs.
- S3 uploads trigger Lambda automatically.
- Image thumbnails are generated successfully.
- DynamoDB records persist across requests.
- Users can like and unlike photographs.
- Duplicate likes are prevented.
- Private files cannot be accessed anonymously.
- Unauthorized deletion requests are rejected.
- Azure and AWS communicate successfully.
- Secrets are retrieved securely from the vault.
- GA4 receives at least one custom event.
- Terraform provisions the required infrastructure.
- CI/CD plan and deployment workflows succeed.
- Actual costs remain below the project limit.

## 12. Architecture Decisions

The initial design uses Azure for the frontend and API,
and AWS for persistent data, object storage and image processing.

Exact service configurations, runtime federation, deployment
authentication and free-tier eligibility must be validated
before cloud provisioning.

## 13. Out of Scope

- Direct messaging
- Video uploads
- Payment processing
- Advanced recommendation algorithms
- User following
- Real-time notifications
