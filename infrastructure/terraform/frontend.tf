locals {
  recipe_og_query = "SELECT r.title, r.description, ri.image_url FROM recipes r LEFT JOIN LATERAL (SELECT image_url FROM recipe_images WHERE recipe_id = r.id ORDER BY created_at DESC LIMIT 1) ri ON true"

  recipe_og_routes = [
    for pattern in ["/recipes/:slug", "/recipes/:slug/reviews/:review_id"] : {
      pattern     = pattern
      query       = local.recipe_og_query
      match_field = "title"
      title       = "{{title}}"
      description = "{{description}}"
      image       = "{{image_url}}"
      og_type     = "article"
    }
  ]
}

# Frontend: S3 static assets + OG Lambda for dynamic HTML via CloudFront

module "frontend" {
  source         = "git::https://github.com/chris-arsenault/ahara-tf-patterns.git//modules/website"
  prefix         = local.prefix
  hostname       = local.frontend_hostname
  site_directory = "${path.module}/../../frontend/dist"

  # og_config is set → website module needs vpc (for OG Lambda) + og_artifact
  vpc         = module.ctx.vpc
  og_artifact = module.ctx.og_server

  runtime_config = {
    apiBaseUrl      = "https://${local.api_hostname}"
    authIssuer      = module.ctx.cognito_issuer
    authDomain      = module.ctx.cognito_domain
    cognitoClientId = module.cognito_app.client_id
  }

  og_config = {
    site_name = "Tastebase"

    defaults = {
      title       = "Tastings, Recipes & Books"
      description = "Keep tasting notes, recipes, and book reviews in one place."
      image       = "/tastebase-social.png"
    }

    routes = local.recipe_og_routes

    environment = local.db_env
  }
}
