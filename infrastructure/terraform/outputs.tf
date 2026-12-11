output "mcp_server_url" {
  description = "MCP server URL — the only connector setting in Claude.ai and ChatGPT"
  value       = "https://${local.api_hostname}/mcp"
}

output "frontend_url" {
  value = "https://${local.frontend_hostname}"
}

output "api_url" {
  value = "https://${local.api_hostname}"
}
