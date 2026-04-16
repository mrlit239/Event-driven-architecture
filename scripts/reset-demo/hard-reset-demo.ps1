param(
  [string]$ComposeFile = "docker/compose.yml",
  [int]$StartupTimeoutSeconds = 240
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot

function Invoke-Step {
  param(
    [string]$Label,
    [scriptblock]$Action
  )

  Write-Host ""
  Write-Host "==> $Label" -ForegroundColor Cyan
  & $Action
  if ($LASTEXITCODE -ne 0) {
    throw "Step failed: $Label"
  }
}

function Wait-HttpOk {
  param(
    [string]$Url,
    [int]$TimeoutSeconds = 120
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)

  while ((Get-Date) -lt $deadline) {
    try {
      $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 10
      if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300) {
        return $true
      }
    } catch {
      Start-Sleep -Seconds 2
      continue
    }

    Start-Sleep -Seconds 2
  }

  return $false
}

try {
  Invoke-Step "Stop and remove the full demo stack, including volumes" {
    docker compose -f $ComposeFile down --volumes --remove-orphans
  }

  Invoke-Step "Rebuild and start the full demo stack from scratch" {
    docker compose -f $ComposeFile up -d --build
  }

  $healthChecks = @(
    "http://127.0.0.1:3000/health",
    "http://127.0.0.1:3001/health",
    "http://127.0.0.1:3002/health",
    "http://127.0.0.1:3003/health",
    "http://127.0.0.1:3004/health",
    "http://127.0.0.1:3005",
    "http://127.0.0.1:3007",
    "http://127.0.0.1:8080",
    "http://127.0.0.1:3006",
    "http://127.0.0.1:16686"
  )

  Write-Host ""
  Write-Host "==> Wait for key services to come back" -ForegroundColor Cyan
  foreach ($url in $healthChecks) {
    $ok = Wait-HttpOk -Url $url -TimeoutSeconds $StartupTimeoutSeconds
    if (-not $ok) {
      throw "Service did not become ready in time: $url"
    }
    Write-Host "Ready: $url" -ForegroundColor Green
  }

  Write-Host ""
  Write-Host "Hard reset completed. The demo stack is running from a clean state." -ForegroundColor Green
  Write-Host "Storefront:  http://127.0.0.1:3005"
  Write-Host "Admin CMS:   http://127.0.0.1:3007"
  Write-Host "Kafka UI:    http://127.0.0.1:8080"
  Write-Host "Grafana:     http://127.0.0.1:3006"
  Write-Host "Jaeger:      http://127.0.0.1:16686"
  Write-Host "Portainer:   http://127.0.0.1:9000"
} finally {
  Pop-Location
}
