# Loads cloudflare.env, then deploys the Worker.
# Usage:  .\deploy.ps1
$ErrorActionPreference = "Stop"
$envFile = Join-Path $PSScriptRoot "cloudflare.env"
if (-not (Test-Path $envFile)) { throw "cloudflare.env not found" }

Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*#' -or $_ -notmatch '=') { return }
  $k, $v = $_ -split '=', 2
  [Environment]::SetEnvironmentVariable($k.Trim(), $v.Trim(), "Process")
}

Write-Host "Deploying asalan-hms to Cloudflare..." -ForegroundColor Cyan
npx wrangler deploy
if ($LASTEXITCODE -ne 0) { throw "Deployment failed" }

# Receipt QR signing salt is a secret, not a committed var.
# It must be applied after the deploy that removes the matching [vars] entry.
if ($env:HMS_VERIFY_SALT) {
  Write-Host "Updating receipt signing secret..." -ForegroundColor Cyan
  $env:HMS_VERIFY_SALT | npx wrangler secret put HMS_VERIFY_SALT --name asalan-hms
  if ($LASTEXITCODE -ne 0) { throw "Secret update failed" }
}
