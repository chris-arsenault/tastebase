# CloudFront in front of the API: adds the WWW-Authenticate challenge to the
# ALB's 401s so chat agents find the sign-in metadata, and swaps Ahara API
# keys for tokens.
module "edge" {
  source = "git::https://github.com/chris-arsenault/ahara-tf-patterns.git//modules/edge"

  hostname        = local.api_hostname
  certificate_arn = module.api.certificate_arn
  alb             = module.ctx.alb
}

# The API's A record pointed at the ALB. Moving it into the edge module
# updates it in place to CloudFront, so the hostname never goes away.
moved {
  from = module.api.aws_route53_record.this[0]
  to   = module.edge.aws_route53_record.this["A"]
}
