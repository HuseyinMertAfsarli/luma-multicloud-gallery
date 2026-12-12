# AWS Phase 04A preflight and cost model

## Phase 04C deployed cost baseline

The separate Terraform state bucket and the reviewed 20-resource application stack are deployed in Stockholm. The application includes one photo bucket, one on-demand table, one Lambda, one CloudWatch log group with seven-day retention, one 15-minute EventBridge schedule and its target, and the required resource settings and IAM policies. Lambda has no concurrency reservation. The low-traffic estimate below remains approximately USD 0.60 monthly before credits. The refreshed AWS Budgets check showed USD 0.00 in visible actual spend and a USD 5 monthly limit. AWS Free Tier reported an active Free plan and USD 176.67 in remaining credits. Billing data and credit balances can lag. All three budget email contacts are active. Actual alert delivery remains unverified. [Timestamped cost snapshot](evidence/aws/cost-final.json)

## Account checks on 11 December 2026

- AWS CLI 2.43.4 successfully called STS using the existing short-lived console login. The configured region is `eu-north-1`. The read-only EC2 availability-zone check succeeded there and returned three zones. The same check in `eu-west-1` returned `UnauthorizedOperation` with an explicit Organizations SCP denial. This only tested the specific regional call. S3, DynamoDB, Lambda and IAM inventory queries succeeded and returned no matching Luma buckets, tables, functions or roles. No AWS resource was created or modified.
- AWS Free Tier API reported plan `FREE`, status `ACTIVE`, and USD 136.67 available, with a reported expiry of 20 May 2027. Confirm enrollment and eligibility again before deployment. AWS lists Lambda, DynamoDB, EventBridge and S3 among supported services, subject to feature, account and region restrictions. Listing resources establishes read access only. Creation, service role pass, bucket-notification changes and state-lock writes remain unverified. [AWS Free Tier plans](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html) · [Supported sign-up services](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html)
- The monthly Luma AWS budget is USD 5. AWS Budgets returned actual thresholds of 85% and 100%, and a forecast threshold of 100%. Every threshold has an email subscriber. Recipient delivery and acknowledgement remain unverified. The project owner reported a USD 5 Azure budget. Azure budget configuration and delivery were outside this preflight. Confirm both notification paths before resource creation.
- The Lambda account and unreserved execution limits reported 10. The Terraform default leaves function reservation unset. A function-level reservation requires sufficient account headroom for Lambda's unreserved pool. The tested Terraform CLI is 1.17.3 and both stacks lock AWS 6.75.0. Native `aws login` is supported at these versions. Offline Terraform validation cannot prove provider login, S3 backend auth or write access. [Lambda concurrency limits](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html) · [Terraform and AWS provider authentication](https://docs.aws.amazon.com/prescriptive-guidance/latest/terraform-aws-provider-best-practices/security.html)
- Stockholm is documented for the selected regional services. IAM manages global identities and policies. AWS Budgets is an account service. [S3 endpoints](https://docs.aws.amazon.com/general/latest/gr/s3.html) · [DynamoDB endpoints](https://docs.aws.amazon.com/general/latest/gr/ddb.html) · [Lambda endpoints](https://docs.aws.amazon.com/general/latest/gr/lambda-service.html) · [EventBridge endpoints](https://docs.aws.amazon.com/general/latest/gr/ev.html) · [CloudWatch Logs endpoints](https://docs.aws.amazon.com/general/latest/gr/cwl_region.html)

## Proposed resource inventory

Example names below use environment `student`. Expand the approved global bucket names locally. All chargeable resources are in `eu-north-1`. The two IAM policies and Lambda role are account-global.

| Resource | Purpose and billing | Main cost risk | Authorized cleanup |
| --- | --- | --- | --- |
| Configurable state bucket and public-access, encryption, owner, version, TLS and lifecycle settings | Three state paths and native lock objects. Standard storage and requests | Repeated writes and retained encrypted versions | Archive states and migrate bootstrap to local before emptying version history and removing the bucket |
| Configurable photo bucket and public-access, encryption, owner, version, TLS, CORS and lifecycle settings | Private original, display and thumbnail objects. Standard storage, requests and internet transfer | Signed-form replay, retained versions, unplanned original/media traffic | Stop writers, drain reconciliation, back up permitted photos, then remove all versions and delete markers |
| S3 original notification and two Lambda invoke permissions | Invoke processor by exact bucket/account or reconciliation rule. No standalone billing | Recursive or unrelated events increase Lambda and storage metering | Disable notification/target before removing permissions and function |
| `luma-student-photos` | DynamoDB Standard on-demand table. Requests, storage and transactional write amplification | Write contention, scraping and growing tombstone/idempotency data | Archive as approved, then review deletion protection and the destruction plan |
| `luma-student-processor` Lambda and async invoke config | 512 MiB, Python 3.12 x86-64, 30 seconds. Requests and GB-seconds | Replays, malformed image bursts, throttles and retries | Disable triggers, drain, and delete approved function/config |
| `/aws/lambda/luma-student-processor` | CloudWatch Logs with seven-day retention. Ingestion and storage | Excessive diagnostic output | Archive necessary operational evidence and remove log group |
| `luma-student-reconcile` rule and processor target | 15-minute EventBridge scheduled rule, approximately 2,880 targets per 30 days | A shorter interval or overloaded retries | Disable target/rule before removing the processor |
| Processor role and inline policy | Exact table, original version reads, authorized version cleanup, derivative writes and log streams. No standalone billing | Excess permission or misconfigured trust | Remove after processor teardown |
| Unattached `luma-student-backend` policy | Same table access, POST signing under `original/`, GET signing under derivative paths. No standalone billing | Accidental assignment or writes outside applicant workload | Confirm attached principals and remove after API teardown |

The only future trust described here is the deployment boundary. GitHub OIDC needs the approved repository and branch/environment, stack-scoped state objects, narrowly scoped Terraform deployment privileges and `iam:PassRole` for the specific execution role. Azure-to-AWS federation needs an approved issuer, subject, audience, rotation mechanism and role. The processor trusts Lambda only. No IAM users, static access keys, NAT, VMs, provisioned concurrency, custom KMS keys, or premium monitoring are defined.

## Low-traffic estimate

Illustrative gross monthly allowances before eligible Free Tier usage or credits. Assume 50 uploads (at most 250 MiB of originals in the first month), 1 GiB combined retained media and state, up to 10,000 DynamoDB request units, 5,000 S3 requests, 1 GiB browser egress, 2,880 scheduled invocations and 50 photo invocations with a two-second average at 512 MiB, plus under 50 MiB of logs. This is a planning allowance using rounded prices and includes headroom for Stockholm request and duration rates. Verify the actual regional price and metered usage in Phase 04B.

| Meter | Illustrative monthly allowance |
| --- | ---: |
| S3 storage, requests and transfer | USD 0.25 |
| DynamoDB storage and requests | USD 0.10 |
| Lambda requests and duration, including the scheduled sweep | USD 0.10 |
| CloudWatch Logs and EventBridge | USD 0.15 |
| **Modeled AWS total** | **USD 0.60** |

DynamoDB provisioned capacity can fit the applicable Standard free-tier allowance (up to 25 read and 25 write capacity units across eligible tables) but needs throughput planning and can throttle when undersized. On demand leaves no idle capacity bill and absorbs the occasional burst at student traffic levels. DynamoDB transaction operations consume additional units. Use actual Free Tier reporting and gross usage to monitor costs. [DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/) · [S3 pricing](https://aws.amazon.com/s3/pricing/) · [Lambda pricing](https://aws.amazon.com/lambda/pricing/) · [EventBridge pricing](https://aws.amazon.com/eventbridge/pricing/) · [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)

The project target is USD 0–5 with a USD 30 assignment maximum. AWS Budgets sends alerts and imposes no spending cap. Repeated POSTs within an authorization window, unbounded public traffic, excessive logs or sustained retention can exceed the estimate. Keep exposure limited until real usage is observed. Reconfirm credits and region controls, verify alert delivery, and have an authorized operator ready to disable new uploads, then drain and remove resources in the [deployment runbook](../infra/aws/README.md). Check Azure costs independently.
