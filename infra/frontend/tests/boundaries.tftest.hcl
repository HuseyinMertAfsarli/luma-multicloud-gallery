mock_provider "aws" {
  mock_data "aws_cloudfront_cache_policy" {
    defaults = { id = "00000000-0000-0000-0000-000000000000" }
  }
}

variables {
  aws_account_id = "000000000000"
}

override_resource {
  target          = aws_cloudfront_function.spa_rewrite
  override_during = plan
  values          = { arn = "arn:aws:cloudfront::000000000000:function/luma-student-spa-rewrite" }
}

override_resource {
  target          = aws_s3_bucket.frontend
  override_during = plan
  values          = { arn = "arn:aws:s3:::luma-frontend-d67ec4aa3fed" }
}

override_resource {
  target          = aws_cloudfront_distribution.frontend
  override_during = plan
  values = {
    arn         = "arn:aws:cloudfront::000000000000:distribution/EEXAMPLE"
    domain_name = "dexample.cloudfront.net"
  }
}

run "private_encrypted_frontend_bucket" {
  command = plan
  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.frontend.block_public_acls,
      aws_s3_bucket_public_access_block.frontend.block_public_policy,
      aws_s3_bucket_public_access_block.frontend.ignore_public_acls,
      aws_s3_bucket_public_access_block.frontend.restrict_public_buckets,
      aws_s3_bucket_ownership_controls.frontend.rule[0].object_ownership == "BucketOwnerEnforced",
      one(aws_s3_bucket_server_side_encryption_configuration.frontend.rule).apply_server_side_encryption_by_default[0].sse_algorithm == "AES256",
      !aws_s3_bucket.frontend.force_destroy,
      aws_s3_bucket.frontend.bucket != "luma-photos-d67ec4aa3fed",
      aws_s3_bucket.frontend.bucket != "luma-tfstate-d67ec4aa3fed",
    ])
    error_message = "The frontend bucket must be private, encrypted, owner-enforced and separate from photos and state."
  }
}

run "bucket_policy_is_https_only_and_distribution_scoped" {
  command = plan
  assert {
    condition = alltrue([
      data.aws_iam_policy_document.frontend_bucket.statement[0].effect == "Deny",
      one(data.aws_iam_policy_document.frontend_bucket.statement[0].condition).variable == "aws:SecureTransport",
      join(",", one(data.aws_iam_policy_document.frontend_bucket.statement[0].condition).values) == join(",", ["false"]),
      join(",", data.aws_iam_policy_document.frontend_bucket.statement[1].actions) == join(",", ["s3:GetObject"]),
      join(",", one(data.aws_iam_policy_document.frontend_bucket.statement[1].principals).identifiers) == join(",", ["cloudfront.amazonaws.com"]),
      one(data.aws_iam_policy_document.frontend_bucket.statement[1].condition).variable == "AWS:SourceArn",
      join(",", one(data.aws_iam_policy_document.frontend_bucket.statement[1].condition).values) == join(",", ["arn:aws:cloudfront::000000000000:distribution/EEXAMPLE"]),
      length(data.aws_iam_policy_document.frontend_bucket.statement) == 2,
    ])
    error_message = "Only the distribution may read objects, and plain HTTP is denied."
  }
}

run "distribution_uses_oac_https_and_targeted_spa_routing" {
  command = plan
  assert {
    condition = alltrue([
      aws_cloudfront_origin_access_control.frontend.signing_behavior == "always",
      aws_cloudfront_origin_access_control.frontend.signing_protocol == "sigv4",
      aws_cloudfront_distribution.frontend.default_root_object == "index.html",
      aws_cloudfront_distribution.frontend.default_cache_behavior[0].viewer_protocol_policy == "redirect-to-https",
      aws_cloudfront_distribution.frontend.price_class == "PriceClass_100",
      aws_cloudfront_distribution.frontend.viewer_certificate[0].cloudfront_default_certificate,
      length(aws_cloudfront_distribution.frontend.custom_error_response) == 0,
      aws_cloudfront_distribution.frontend.ordered_cache_behavior[0].path_pattern == "/assets/*",
      length(aws_cloudfront_distribution.frontend.ordered_cache_behavior[0].function_association) == 0,
      aws_cloudfront_function.spa_rewrite.runtime == "cloudfront-js-2.0",
      strcontains(aws_cloudfront_function.spa_rewrite.code, "indexOf('.') === -1"),
    ])
    error_message = "Use OAC, HTTPS redirection and extension-based SPA rewriting without catch-all error pages."
  }
}

run "security_headers_allow_only_exact_origins" {
  command = plan
  assert {
    condition = alltrue([
      strcontains(local.csp, "connect-src 'self' https://func-luma-student-e2luma.azurewebsites.net"),
      strcontains(local.csp, "https://login.microsoftonline.com"),
      strcontains(local.csp, "frame-src 'self' https://login.microsoftonline.com;"),
      strcontains(local.csp, "frame-ancestors 'self'"),
      !strcontains(local.csp, "frame-ancestors *"),
      !strcontains(local.csp, "https://login.microsoftonline.com *"),
      !strcontains(local.csp, "*"),
      strcontains(local.csp, "script-src 'self' https://www.googletagmanager.com;"),
      strcontains(local.csp, "https://region1.google-analytics.com"),
      !strcontains(local.csp, "google.com"),
      !strcontains(local.csp, "doubleclick"),
      !strcontains(local.csp, "'unsafe-inline' https"),
      !strcontains(local.csp, "'unsafe-eval'"),
      aws_cloudfront_response_headers_policy.frontend.security_headers_config[0].frame_options[0].frame_option == "SAMEORIGIN",
    ])
    error_message = "CSP must name exact origins for the API, S3 media and Microsoft sign-in, with no wildcards."
  }
}

run "reject_photo_bucket_reuse" {
  command = plan
  variables { frontend_bucket_name = "luma-photos-d67ec4aa3fed" }
  expect_failures = [var.frontend_bucket_name]
}
