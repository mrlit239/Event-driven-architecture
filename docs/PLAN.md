# Implementation Plan

## What exists now

- Monorepo scaffold with `pnpm` workspace.
- 5 NestJS services and 2 Next.js apps.
- Shared contracts and utility packages.
- Docker Compose with Kafka KRaft, PostgreSQL, Kafka UI, Prometheus, Grafana, Jaeger, and Portainer.
- k6 load-test script and reset script starter.

## Recommended next steps

1. Add OpenTelemetry instrumentation so Jaeger shows full traces per order.
2. Add a Kafka exporter or JMX exporter if you want true broker lag metrics inside Grafana.
3. Add compensation logic for payment success after inventory rejection.
4. Expand Admin CMS with richer scenario history and service controls.
5. Add integration tests for `order.created -> order.confirmed`.

## Team split

- Backend core: order, inventory, payment, schema, Kafka contracts.
- Frontend: storefront, admin-cms, live orders UX.
- Infra/observability: compose, Prometheus, Grafana, Kafka UI, Jaeger, Portainer.
- Demo/testing: k6, reset flow, seed data, walkthrough, slides.
