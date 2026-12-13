variable "environment" {
  type    = string
  default = "student"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,19}$", var.environment))
    error_message = "Use a short lowercase environment name."
  }
}
variable "aws_account_id" {
  type        = string
  description = "Approved 12-digit target account, used to scope the bucket invocation permission."
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Supply a 12-digit account ID."
  }
}
variable "browser_origins" {
  type        = set(string)
  description = "Exact browser origins allowed by the photo bucket CORS. The default is the production CloudFront frontend; local development must override it explicitly."
  default     = ["https://drps8bpm1kvvf.cloudfront.net"]
  validation {
    condition = length(var.browser_origins) > 0 && length(var.browser_origins) <= 8 && alltrue([
      for origin in var.browser_origins : can(regex("^https://[a-z0-9.-]+(:[0-9]+)?$|^http://(localhost|127[.]0[.]0[.]1):[0-9]+$", origin))
    ])
    error_message = "Supply exact HTTPS origins or HTTP loopback origins without paths or wildcards."
  }
}
variable "lambda_zip" {
  type        = string
  description = "Path to the locally built Linux x86-64 deployment archive."
}
variable "reserved_concurrency" {
  type        = number
  default     = null
  description = "Set to 1–5 only when the account permits reservation. Null uses account concurrency."
  validation {
    condition     = var.reserved_concurrency == null ? true : contains([1, 2, 3, 4, 5], var.reserved_concurrency)
    error_message = "Use null or reserve 1–5 executions."
  }
}
