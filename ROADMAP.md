# Luma - Development Roadmap

## Phase 00 - Environment Preparation

- [x] Select application topic
- [x] Design initial multi-cloud architecture
- [x] Install development tools
- [x] Authenticate GitHub CLI
- [x] AWS account prepared and accessible (reported by the project owner)
- [x] Azure subscription prepared and accessible (reported by the project owner)
- [ ] Verify Entra ID permissions
- [ ] Configure AWS budget alert
- [x] Configure the USD 5 monthly Azure budget and verify its alert settings

## Phase 01 - Repository and Documentation

- [x] Initialize Git repository
- [x] Create GitHub repository
- [x] Create directory structure
- [x] Configure .gitignore
- [x] Create initial README
- [x] Create PROJECT_SPEC.md
- [x] Create ROADMAP.md
- [ ] Commit project documentation

## Phase 02 - Frontend

- [x] Initialize React and TypeScript
- [x] Configure Tailwind CSS
- [x] Create design system
- [x] Create landing page
- [x] Create explore page
- [x] Create photo cards
- [x] Create photo detail and not-found pages
- [x] Create upload interface
- [x] Create profile page
- [x] Create liked photos page
- [x] Add responsive layouts
- [x] Add typed service interfaces and a browser-local demo
- [x] Run frontend tests, lint, production build, and dependency audit

## Phase 02C - Frontend Hardening

- [x] Require explicit demo opt-in and keep unconfigured production builds closed
- [x] Plan production authentication, photo, likes, media, and analytics contracts
- [x] Add local retention disclosure, display derivatives, and confirmed cleanup
- [x] Add upload resource limits and keyboard focus handling
- [x] Pass clean install, lint, production build, dependency audit, and all 28 browser tests
- [x] Approve Phase 02C local frontend acceptance

Cloud release requires real authentication, API, private media, and processing adapters with integration evidence.

## Phase 03 - Backend

- [x] Initialize Python Azure Functions and verify local liveness and fail-closed behavior
- [x] Define and test the HTTP routes and OpenAPI contract locally
- [x] Implement the local photo repository and document DynamoDB access patterns
- [x] Validate delegated Entra v2 access tokens with synthetic keys in tests
- [x] Implement upload authorization and verify SigV4 POST policy signing offline
- [x] Implement atomic local quota, like and unlike transitions
- [x] Implement ownership checks, deletion tombstones and cleanup records
- [x] Implement input validation and safe JSON errors
- [x] Pass 99 backend tests and 28 frontend regressions
- [x] Approve Phase 03 local backend acceptance

## Phase 04 - AWS Infrastructure

- [x] Complete read-only AWS preflight and confirm the configured budget email subscribers
- [x] Validate the Terraform state bootstrap and AWS application plans with mocked providers
- [x] Verify the DynamoDB adapter locally using DynamoDB Local and verify S3 signing offline
- [x] Verify image processing and version cleanup locally and build the Linux Lambda archive
- [x] Conditionally accept the Phase 04A local implementation
- [x] Verify active AWS budget email recipients
- [ ] Confirm actual AWS and Azure budget alert delivery
- [x] Apply the approved seven-resource state bootstrap plan in Stockholm
- [x] Verify the deployed state bucket's security controls through AWS APIs
- [x] Migrate the seven bootstrap resources to the encrypted S3 state key
- [x] Verify live S3 lock acquisition, contention, and release
- [x] Generate and review the live AWS application plan
- [x] Approve and apply the exact 20-resource AWS application plan
- [x] Verify the Lambda execution role and scoped IAM policies
- [x] Create and verify the private photo S3 bucket
- [x] Create and verify the on-demand DynamoDB table
- [x] Deploy and verify the Lambda function and package hash
- [x] Verify the original-prefix S3 event notification
- [x] Verify the EventBridge target and seven-day CloudWatch log retention
- [x] Verify all 20 remote-state addresses, no infrastructure drift, and no active orphan locks
- [x] Verify automatic S3-to-Lambda processing for synthetic JPEG, PNG, and WebP uploads
- [x] Verify private versioned media, signed reads, and image validation against AWS
- [x] Verify live DynamoDB transaction and ownership behavior through the direct adapters
- [x] Verify scheduled reservation expiry and partial-output removal while protecting a ready photo
- [x] Remove synthetic media and completed work while retaining tombstones and idempotency records

Phase 04A acceptance covers local implementation and verification. See the [preflight, limits, and deployment blockers](docs/aws-phase04a.md).

Phase 04B.2 and Phase 04C deployment details are recorded in the [AWS runbook](infra/aws/README.md) and [AWS evidence index](docs/evidence/aws/README.md).

## Phase 05 - Azure Infrastructure

- [x] Complete Phase 05A read-only preflight and document deployment blockers
- [x] Prepare and locally validate the Azure hosting stack and deployment artifacts
- [x] Prepare isolated Entra user authentication and AWS workload federation proposals
- [x] Replace the immutable annual budget with the verified USD 5 monthly budget
- [x] Register Microsoft.Web, Microsoft.Storage, Microsoft.KeyVault and Microsoft.ManagedIdentity
- [x] Initialize the separate Azure remote backend and review the saved live plan
- [x] Validate the equivalent Azure plan at ARM provider level without provisioning
- [ ] Confirm East US 2 Flex quota or obtain acceptance of the residual risk for one bounded attempt
- [ ] Confirm course coverage or acceptance of the metered Storage and Key Vault operations
- [ ] Obtain explicit deployment approval for the exact saved Azure plan
- [ ] Create resource group
- [ ] Configure Static Web Apps
- [ ] Configure Azure Functions
- [ ] Configure Key Vault
- [ ] Configure Managed Identity
- [ ] Configure monitoring
- [ ] Validate Azure infrastructure

See the [Phase 05A preflight](docs/azure-phase05a.md), [Phase 05B.1 plan review](docs/azure-phase05b1.md), and [Phase 05B.2 deployment gate](docs/azure-phase05b2.md).

## Phase 06 - Multi-Cloud Integration

- [ ] Validate secure Azure-to-AWS authentication
- [ ] Connect backend to DynamoDB
- [ ] Implement private S3 upload
- [ ] Implement image processing
- [ ] Generate optimized thumbnails
- [ ] Remove sensitive image metadata
- [ ] Handle duplicate storage events
- [ ] Test complete cross-cloud flow

## Phase 07 - Authentication

- [ ] Configure Entra app registrations
- [ ] Configure frontend MSAL
- [ ] Implement backend JWT validation
- [ ] Validate token claims and scopes
- [ ] Test unauthorized access
- [ ] Test user ownership isolation

## Phase 08 - Analytics

- [ ] Create GA4 property
- [ ] Configure web data stream
- [ ] Integrate analytics
- [ ] Implement custom events
- [ ] Verify events in Realtime view

## Phase 09 - CI/CD

- [ ] Configure GitHub Actions
- [ ] Configure AWS OIDC
- [ ] Configure Azure OIDC
- [ ] Configure secure frontend deployment
- [ ] Implement pull request checks
- [ ] Implement Terraform plan
- [ ] Implement main branch deployment
- [ ] Verify successful pipeline runs

## Phase 10 - Verification

- [ ] Run unit tests
- [ ] Run integration tests
- [ ] Run end-to-end tests
- [ ] Scan Git history for secrets
- [ ] Verify private storage
- [ ] Verify cloud IAM permissions
- [ ] Verify mandatory requirements
- [ ] Verify actual cloud costs

## Phase 11 - Final Submission

- [ ] Finalize README
- [ ] Add architecture diagram
- [ ] Add deployment instructions
- [ ] Add cost screenshots
- [ ] Document manual resources
- [ ] Document member contributions
- [ ] Record demo video
- [ ] Add video link
- [ ] Share repository with instructor
- [ ] Destroy unused cloud resources
- [ ] Verify cleanup
