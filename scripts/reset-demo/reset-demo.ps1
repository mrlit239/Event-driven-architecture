param(
  [string]$ComposeFile = "docker/compose.yml"
)

$appServices = @(
  "order-service",
  "inventory-service",
  "payment-service",
  "notification-service",
  "analytics-service"
)

$consumerGroups = @(
  "order-service-group",
  "inventory-service-group",
  "payment-service-group",
  "notification-service-group",
  "analytics-service-group"
)

docker compose -f $ComposeFile stop @appServices | Out-Null
docker compose -f $ComposeFile exec -T postgres psql -U flashsale -d flash_sale_demo -c "TRUNCATE TABLE inventory_reservations, payments, order_timeline, orders, campaigns, products RESTART IDENTITY CASCADE;"

foreach ($group in $consumerGroups) {
  docker exec kafka-1 kafka-consumer-groups --bootstrap-server kafka-1:29092 --group $group --reset-offsets --all-topics --to-latest --execute 2>$null | Out-Null

  if ($LASTEXITCODE -eq 0) {
    Write-Host "Reset offset to latest for $group"
  }
}

docker compose -f $ComposeFile up -d @appServices | Out-Null

Write-Host "Demo data and Kafka consumer offsets reset. Services restarted so order-service can seed default products again."
