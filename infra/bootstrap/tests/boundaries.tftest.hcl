mock_provider "aws" {}

variables {
  aws_account_id    = "000000000000"
  state_bucket_name = "luma-test-offline-state"
}

run "private_recoverable_state" {
  command = plan
  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.private.block_public_acls,
      aws_s3_bucket_public_access_block.private.block_public_policy,
      aws_s3_bucket_public_access_block.private.ignore_public_acls,
      aws_s3_bucket_public_access_block.private.restrict_public_buckets,
      !aws_s3_bucket.private.force_destroy,
      aws_s3_bucket_versioning.private.versioning_configuration[0].status == "Enabled",
      output.state_keys.aws != output.state_keys.azure,
      output.state_keys.bootstrap != output.state_keys.aws,
    ])
    error_message = "State access and separate state paths must be preserved."
  }
}
