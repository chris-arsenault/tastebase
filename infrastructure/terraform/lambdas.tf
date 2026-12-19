# ── Platform context ────────────────────────────────────────

module "ctx" {
  source = "git::https://github.com/chris-arsenault/ahara-tf-patterns.git//modules/platform-context"
}

data "aws_ssm_parameter" "agent_issuer" {
  name = "/ahara-auth/agent-issuer"
}

# ── ALB APIs ────────────────────────────────────────────────

module "api" {
  source   = "git::https://github.com/chris-arsenault/ahara-tf-patterns.git//modules/alb-api"
  prefix   = local.prefix
  hostname = local.api_hostname

  vpc     = module.ctx.vpc
  alb     = module.ctx.alb
  cognito = module.ctx.cognito

  # Enforce tastebase app access on authenticated web API routes.
  jwt_claims = [
    { name = "client_id", values = [local.web_client_id] },
    { name = "ahara_apps", format = "string-array", values = ["tastebase"] },
    { name = "token_use", values = ["access"] },
  ]

  environment = local.common_env

  # The edge module (edge.tf) owns the hostname record.
  dns_record = false
  # RFC 9728 metadata naming ahara-auth's shared OAuth discovery endpoint and
  # the full MCP URL, read by chat agents after a 401 from /mcp.
  protected_resource = {
    priority             = 216
    resource             = "https://${local.api_hostname}/mcp"
    authorization_server = nonsensitive(data.aws_ssm_parameter.agent_issuer.value)
  }

  iam_policy = [jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject"]
        Resource = "${aws_s3_bucket.media.arn}/*"
      },
      {
        Effect   = "Allow"
        Action   = ["bedrock:InvokeModel"]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "transcribe:StartTranscriptionJob",
          "transcribe:GetTranscriptionJob"
        ]
        Resource = "*"
      },
      {
        Effect   = "Allow"
        Action   = ["lambda:InvokeFunction"]
        Resource = module.processing.function_arn
      },
      {
        Effect   = "Allow"
        Action   = ["cloudfront:CreateInvalidation"]
        Resource = module.frontend.distribution_arn
      }
    ]
  })]

  lambdas = {
    tastings-api = {
      binary = "${path.module}/../../backend/target/lambda/tastings-api/bootstrap"
      routes = [
        { priority = 210, paths = ["/tastings", "/tastings/*"], methods = ["GET", "HEAD"], authenticated = false },
        { priority = 211, paths = ["/tastings", "/tastings/*"], authenticated = true },
      ]
      environment = { PROCESSING_FUNCTION_NAME = module.processing.function_name }
    }
    recipes-api = {
      binary = "${path.module}/../../backend/target/lambda/recipes-api/bootstrap"
      routes = [
        { priority = 212, paths = ["/recipes", "/recipes/*"], methods = ["GET", "HEAD"], authenticated = false },
        { priority = 213, paths = ["/recipes", "/recipes/*"], authenticated = true },
      ]
      environment = {
        PROCESSING_FUNCTION_NAME   = module.processing.function_name
        CLOUDFRONT_DISTRIBUTION_ID = module.frontend.distribution_id
      }
    }
    books-api = {
      binary = "${path.module}/../../backend/target/lambda/books-api/bootstrap"
      routes = [
        # This specific public route must run before the authenticated /books/* rule.
        { priority = 209, paths = ["/books/public", "/books/publications"], methods = ["GET", "HEAD"], authenticated = false },
        { priority = 215, paths = ["/books", "/books/*"], authenticated = true },
      ]
    }
    mcp-server = {
      binary = "${path.module}/../../backend/target/lambda/mcp-server/bootstrap"
      routes = [
        # Chat agents sign in through the shared pool by CIMD; the token must
        # be for this API and the account must have the tastebase app.
        {
          priority      = 214
          paths         = ["/mcp"]
          authenticated = true
          jwt_claims = [
            { name = "aud", values = ["https://${local.api_hostname}/mcp"] },
            { name = "ahara_apps", format = "string-array", values = ["tastebase"] },
            { name = "token_use", values = ["access"] },
          ]
        },
      ]
    }
  }
}

# ── Processing (async, not HTTP-triggered) ──────────────────

module "processing" {
  source   = "git::https://github.com/chris-arsenault/ahara-tf-patterns.git//modules/lambda"
  name     = "${local.prefix}-processing"
  binary   = "${path.module}/../../backend/target/lambda/processing/bootstrap"
  role_arn = module.api.role_arn
  timeout  = 300

  vpc = module.ctx.vpc

  environment = merge(local.common_env, {
    BEDROCK_MODEL_ID = "us.anthropic.claude-haiku-5-5"
  })
}
