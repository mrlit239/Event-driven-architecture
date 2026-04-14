param(
  [int]$RatePerSecond = 500,
  [int]$DurationSeconds = 2,
  [int]$PreAllocatedVUs = 1000,
  [int]$MaxVUs = 2500,
  [string]$ProductId = "",
  [string]$OrderServiceUrl = "http://127.0.0.1:3000"
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Resolve-Path (Join-Path $scriptDir "..\..")

for ($attempt = 1; $attempt -le 30; $attempt++) {
  try {
    $health = Invoke-RestMethod -UseBasicParsing -Uri "$OrderServiceUrl/health"

    if ($health.healthy) {
      break
    }
  }
  catch {
    if ($attempt -eq 30) {
      throw "Order service chua san sang sau 30 lan kiem tra health."
    }
  }

  Start-Sleep -Seconds 1
}

if (-not $ProductId) {
  $products = Invoke-RestMethod -UseBasicParsing -Uri "$OrderServiceUrl/products"

  if (-not $products -or $products.Count -eq 0) {
    throw "Khong tim thay san pham flash sale de chay spike."
  }

  $ProductId = $products[0].id
}

Write-Host ("Running spike: {0} orders/s trong {1}s cho product {2}" -f $RatePerSecond, $DurationSeconds, $ProductId)

$localK6 = Get-Command k6 -ErrorAction SilentlyContinue

if ($localK6) {
  $env:ORDER_SERVICE_URL = $OrderServiceUrl
  $env:PRODUCT_ID = $ProductId
  $env:TARGET_RPS = "$RatePerSecond"
  $env:DURATION_SECONDS = "$DurationSeconds"
  $env:PRE_ALLOCATED_VUS = "$PreAllocatedVUs"
  $env:MAX_VUS = "$MaxVUs"

  & $localK6.Source run (Join-Path $scriptDir "spike.js")
  exit $LASTEXITCODE
}

Push-Location $repoRoot
try {
  docker compose -f docker/compose.yml --profile tools run --rm `
    -e ORDER_SERVICE_URL=http://order-service:3000 `
    -e PRODUCT_ID=$ProductId `
    -e TARGET_RPS=$RatePerSecond `
    -e DURATION_SECONDS=$DurationSeconds `
    -e PRE_ALLOCATED_VUS=$PreAllocatedVUs `
    -e MAX_VUS=$MaxVUs `
    k6 run /scripts/spike.js
}
finally {
  Pop-Location
}
