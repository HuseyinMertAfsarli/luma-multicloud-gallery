# Luma - Development Roadmap

## Phase 00 - Environment Preparation

- [x] Select application topic
- [x] Design initial multi-cloud architecture
- [x] Install development tools
- [x] Authenticate GitHub CLI
- [ ] Verify AWS account
- [ ] Verify Azure subscription
- [ ] Verify Entra ID permissions
- [ ] Configure AWS budget alert
- [ ] Configure Azure budget alert

## Phase 01 - Repository and Documentation

- [x] Initialize Git repository
- [x] Create GitHub repository
- [x] Create directory structure
- [x] Configure .gitignore
- [x] Create initial README
- [ ] Create PROJECT_SPEC.md
- [ ] Create ROADMAP.md
- [ ] Commit project documentation

## Phase 02 - Frontend

- [ ] Initialize React and TypeScript
- [ ] Configure Tailwind CSS
- [ ] Create design system
- [ ] Create landing page
- [ ] Create explore page
- [ ] Create photo cards
- [ ] Create upload interface
- [ ] Create profile page
- [ ] Create liked photos page
- [ ] Add responsive layouts
- [ ] Run frontend tests

## Phase 03 - Backend

- [ ] Initialize Python Azure Functions
- [ ] Define API endpoints
- [ ] Implement photo repository
- [ ] Implement upload authorization
- [ ] Implement likes and unlikes
- [ ] Implement ownership validation
- [ ] Implement input validation
- [ ] Run backend unit tests

## Phase 04 - AWS Infrastructure

- [ ] Configure Terraform remote state
- [ ] Configure IAM permissions
- [ ] Create private S3 bucket
- [ ] Create DynamoDB tables
- [ ] Create Lambda function
- [ ] Configure S3 event notification
- [ ] Configure CloudWatch logs
- [ ] Validate AWS infrastructure

## Phase 05 - Azure Infrastructure

- [ ] Create resource group
- [ ] Configure Static Web Apps
- [ ] Configure Azure Functions
- [ ] Configure Key Vault
- [ ] Configure Managed Identity
- [ ] Configure monitoring
- [ ] Validate Azure infrastructure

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
