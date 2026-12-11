mock_provider "aws" {}

variables {
  aws_account_id    = "000000000000"
  photo_bucket_name = "luma-test-offline-photos"
  browser_origins   = ["http://localhost:5173", "https://gallery.example.invalid"]
  lambda_zip        = "main.tf"
}

run "private_media_and_bounded_processor" {
  command = plan
  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.private.block_public_acls,
      aws_s3_bucket_public_access_block.private.block_public_policy,
      aws_s3_bucket_public_access_block.private.ignore_public_acls,
      aws_s3_bucket_public_access_block.private.restrict_public_buckets,
      !aws_s3_bucket.private.force_destroy,
      aws_s3_bucket_versioning.private.versioning_configuration[0].status == "Enabled",
      toset(one(aws_s3_bucket_cors_configuration.photos.cors_rule).allowed_methods) == toset(["GET", "POST"]),
      one(aws_s3_bucket_notification.originals.lambda_function).filter_prefix == "original/",
      aws_lambda_permission.originals.source_account == var.aws_account_id,
      aws_lambda_function.processor.runtime == "python3.12",
      one(aws_lambda_function.processor.architectures) == "x86_64",
      aws_lambda_function.processor.timeout == 30,
      aws_cloudwatch_event_rule.sweep.schedule_expression == "rate(15 minutes)",
      aws_cloudwatch_log_group.processor.retention_in_days == 7,
      aws_dynamodb_table.photos.deletion_protection_enabled,
      aws_dynamodb_table.photos.billing_mode == "PAY_PER_REQUEST",
    ])
    error_message = "Storage, data protection, or processing limits changed."
  }
}

run "rejects_non_exact_browser_origin" {
  command = plan
  variables {
    browser_origins = ["https://*.example.invalid"]
  }
  expect_failures = [var.browser_origins]
}
