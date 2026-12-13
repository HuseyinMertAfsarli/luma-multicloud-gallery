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
- [x] Obtain acceptance of the residual East US 2 Flex capacity risk for one bounded attempt
- [x] Confirm course clearance for the metered Storage and Key Vault operations
- [x] Apply the exact approved Azure plan with 12 additions, zero changes and zero destroys
- [x] Create the Azure resource group
- [x] Provision Static Web Apps Free and verify the generated HTTPS origin
- [x] Provision Flex Consumption and deploy the backend package using Entra authentication
- [x] Verify live Functions routes, health and fail-closed API responses
- [x] Provision Standard RBAC Key Vault with soft delete and purge protection
- [x] Verify managed identity and both resource-scoped role assignments
- [ ] Configure monitoring
- [x] Verify Azure security settings, remote state and release of the Terraform lock
- [x] Run a post-deployment drift check and record the case-only service plan reference difference
- [x] Normalize the Azure service plan ID type segment and verify a live no-change plan
- [ ] Publish the production frontend under separate authorization

See the [Azure evidence index](docs/evidence/azure/README.md) and [Phase 05B.3 live verification](docs/evidence/azure/phase05b3.md).

## Phase 06 - Multi-Cloud Integration

- [x] Prepare and locally test the managed identity, refreshable STS and Key Vault integration
- [x] Save and review the proposed Entra workload audience plan
- [x] Provision the dedicated workload audience and verify the exclusive managed identity app-role assignment
- [x] Prepare the private signed workload token probe and restoration procedure
- [x] Verify and revoke temporary Entra Blob access limited to the approved probe paths
- [x] Retrieve and validate a live private workload probe result
- [x] Review a saved AWS role trust plan with verified workload claims and inspect the existing runtime policy scope
- [x] Deploy the reviewed AWS federation plan and verify zero federation drift
- [x] Validate regional STS and scoped DynamoDB and S3 reads from the private Azure workload
- [x] Provision the cursor-signing secret and verify private managed identity access
- [ ] Apply reviewed production settings and validate App Service Key Vault reference resolution
- [ ] Connect backend to DynamoDB
- [ ] Implement private S3 upload
- [ ] Implement image processing
- [ ] Generate optimized thumbnails
- [ ] Remove sensitive image metadata
- [ ] Handle duplicate storage events
- [ ] Test complete cross-cloud flow

## Phase 07 - Authentication

- [x] Prepare and review the single-tenant Entra registration, service principal, and Gallery.Access consent plan
- [x] Wire tenant-pinned MSAL and production API adapters locally
- [x] Verify backend JWT validation and workload-token rejection locally
- [x] Deploy and verify the user registrations and delegated consent
- [x] Restrict private S3 upload CORS to the production Static Web Apps origin
- [x] Prepare and review the Azure production settings plan and production packages
- [x] Apply the production settings and verify the Key Vault reference
- [x] Deploy the production backend and verify API readiness and anonymous rejection
- [x] Apply and verify the Function App platform CORS correction (CloudFront origin)
- [x] Publish the production frontend (to private S3 and CloudFront; Static Web Apps rejected every deployment token)
- [x] Verify live user sign-in and unauthorized access
- [ ] Verify ownership isolation with a second account (not yet exercised)
- [x] Verify production upload, processing, gallery, profile, like and delete workflows (one synthetic photo)

See the [Phase 07A evidence](docs/evidence/azure/phase07a.md), [Phase 07B evidence](docs/evidence/azure/phase07b.md), [Phase 07C evidence](docs/evidence/azure/phase07c.md), and [production rollout approval gates](docs/entra-user-deployment.md).

## Phase 08 - Analytics

See [analytics](docs/analytics.md).

- [x] Create GA4 property and production web data stream (`G-5FKJ9JLSWV`)
- [x] Implement consent-gated, allowlisted, sanitized GA4 adapter with five custom events
- [x] Isolate Google's tag in a fixed-URL frame after live tests showed its automatic page_view leaks the real URL and title; add analytics tests (53 of 53 frontend tests pass)
- [x] Apply the reviewed CSP plan (`infra/frontend/phase08-ga4-csp.tfplan`) and publish the build
- [x] Verify the five custom events from real actions in GA4 Realtime (owner-confirmed; counts in the acceptance evidence)
- [ ] Configure GA4 admin settings (Enhanced measurement off, Google signals off, retention)

## Phase 09 - CI/CD

See [CI/CD and OIDC](docs/cicd.md). Prepared and verified offline; the IAM plans are not applied.

- [x] Design OIDC trust with immutable repository subjects and separate plan, apply and deploy identities
- [x] Implement the AWS and Azure identity roots with offline tests (6 and 5 tests)
- [x] Prepare saved plans: AWS 7 additions, Azure 12 additions (hashes in the evidence)
- [x] Implement PR checks (secret scan, script tests, frontend, backend with DynamoDB Local, Terraform offline matrix, read-only plan workflow)
- [x] Implement merge-to-main deployment (backend only when changed, frontend, live verification) and the hash-gated infrastructure apply workflow
- [x] Commit non-secret production inputs for clean-checkout reproducibility
- [x] Verify real OIDC subject format with the diagnostics workflow (main and pull_request, matching the plans)
- [x] Verify CI on a clean GitHub runner (all jobs passed)
- [ ] Review and apply the AWS and Azure identity plans
- [ ] Set repository variables and enable `CICD_ENABLED`
- [ ] Verify real pull request and merge runs, and that a wrong hash refuses to apply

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

## Phase 07C hosting recovery and acceptance

Azure Static Web Apps rejected every deployment token on two resources, so the frontend is hosted on private S3 and CloudFront (see [frontend hosting](docs/frontend-hosting.md)). The production origin is applied across Azure CORS, the Entra redirect URI and the photo bucket CORS. The owner completed real Microsoft sign-in, one synthetic upload, automatic Lambda processing, READY state, gallery and profile display, like and unlike, signed media access and deletion; see the [acceptance evidence](docs/evidence/azure/phase07c-acceptance.md). The two failed Static Web Apps were destroyed and the eight obsolete sample images deleted ([cleanup evidence](docs/evidence/azure/phase07c-cleanup.md)). Untested acceptance limitations: second-account ownership isolation, silent token renewal and logout, and expired signed-URL rejection. Next: apply the GA4 CSP plan, then Phase 09 (CI/CD with Azure and AWS OIDC).
