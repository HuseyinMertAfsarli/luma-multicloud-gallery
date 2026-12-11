output "photo_bucket" { value = aws_s3_bucket.private.id }
output "photo_table" { value = aws_dynamodb_table.photos.name }
output "processor_name" { value = aws_lambda_function.processor.function_name }
output "future_backend_policy_arn" { value = aws_iam_policy.future_backend.arn }
