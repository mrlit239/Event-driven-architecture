# Demo Script

## 1. Warm-up

- Open `Storefront`, `Admin CMS`, `Grafana`, `Kafka UI`, and `Portainer`.
- In Admin CMS, show live health cards so the audience sees all services are online.

## 2. Normal flow

- From Storefront, buy one product.
- In Admin CMS, open the order timeline.
- In Kafka UI, show `order.created`, then `inventory.reserved`, then `payment.succeeded`, and finally `order.confirmed`.
- In Grafana, show business counters increase.

## 3. Spike

- On this demo machine, click `Run Spike` to launch a synthetic burst at `500 orders/s` for `6s`.
- For the most realistic ingress test, run `powershell -ExecutionPolicy Bypass -File scripts/load-test/run-spike.ps1`.
- Switch to Kafka UI and Grafana.
- Explain the comparison clearly:
- With a synchronous chain, each checkout request would wait for inventory, payment, notification, and analytics before returning, so a slow dependency would push latency and timeout directly onto the user.
- With the current event-driven design, `order-service` persists the order and emits `order.created`, inventory claims the stock first, and payment only runs after `inventory.reserved`. Kafka absorbs the burst while downstream consumers drain the backlog independently.
- Show that lag becomes a visible buffer, not an immediate system-wide failure.

## 4. Payment slow

- In Admin CMS, click `Payment slow`.
- Create new orders from Storefront.
- Show that orders continue entering the system while payment processing slows down after stock has already been reserved.

## 5. Notification down

- In Admin CMS, click `Notification down`.
- Submit another order.
- Show that the order still reaches `CONFIRMED` even though notifications stop.

## 6. Close

- Use the thesis line: event-driven design decouples bursty order intake from slower downstream work, isolates failures, and improves observability during flash-sale traffic.
