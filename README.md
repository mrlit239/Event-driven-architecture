# Flash Sale MVP

MVP demo cho bài toán flash sale event-driven, được đóng gói theo monorepo `pnpm` và chạy local bằng Docker Compose.

## Mục tiêu demo

- Chứng minh Kafka hấp thụ burst traffic tốt hơn flow gọi đồng bộ.
- Chứng minh một service chậm hoặc lỗi không làm sập toàn bộ luồng đặt hàng.
- Chứng minh có thể quan sát order, queue, trace, metrics và container trong lúc demo.

## Thành phần chính

- `storefront`: giao diện bấm mua hàng.
- `admin-cms`: tạo campaign, bật scenario, xem live orders và mở công cụ quan sát.
- `order-service`: nhận request đặt hàng, lưu order, phát event và hợp nhất kết quả.
- `inventory-service`: giữ tồn kho.
- `payment-service`: thanh toán mô phỏng.
- `notification-service`: gửi thông báo mô phỏng.
- `analytics-service`: tổng hợp số liệu nghiệp vụ.
- `kafka-1`, `kafka-2`, `kafka-3`: Kafka KRaft 3 node.
- `postgres`: lưu order, campaign, reservation và payment.
- `prometheus`, `grafana`, `jaeger`, `kafka-ui`, `portainer`: bộ công cụ quan sát.

## Cấu trúc thư mục

```text
apps/
  storefront/
  admin-cms/
  order-service/
  inventory-service/
  payment-service/
  notification-service/
  analytics-service/
packages/
  shared-types/
  kafka-contracts/
  common-utils/
docker/
  compose.yml
scripts/
  load-test/
  reset-demo/
docs/
  PLAN.md
  DEMO-SCRIPT.md
```

## Chạy nhanh

1. Cài dependency:

```bash
corepack pnpm install
```

2. Build monorepo:

```bash
corepack pnpm build
```

3. Dựng toàn bộ stack:

```bash
docker compose -f docker/compose.yml up -d --build
```

4. Kiểm tra container:

```bash
docker compose -f docker/compose.yml ps
```

## Đường dẫn chính

- `Storefront`: `http://127.0.0.1:3005`
- `Admin CMS`: `http://127.0.0.1:3007`
- `Order Service`: `http://127.0.0.1:3000`
- `Inventory Service`: `http://127.0.0.1:3001`
- `Payment Service`: `http://127.0.0.1:3002`
- `Notification Service`: `http://127.0.0.1:3003`
- `Analytics Service`: `http://127.0.0.1:3004`
- `Kafka UI`: `http://127.0.0.1:8080`
- `Prometheus`: `http://127.0.0.1:9090`
- `Grafana`: `http://127.0.0.1:3006`
- `Jaeger`: `http://127.0.0.1:16686`
- `Portainer`: `http://127.0.0.1:9000`

## Tài khoản demo

- `Grafana`: `admin` / `admin`
- `Portainer`: `admin` / `FlashSaleDemo@2026`

Portainer được cấu hình sẵn bằng `--admin-password-file`, nên sau khi dựng stack mới sẽ không còn rơi vào màn timeout của lần cài đầu nếu bạn mở chậm hơn vài phút.

## Luồng nghiệp vụ MVP

1. Người dùng bấm `Mua ngay` trên storefront.
2. `order-service` tạo order `PENDING`.
3. `order-service` publish `order.created`.
4. `inventory-service` giữ tồn kho và publish `inventory.reserved` hoặc `inventory.rejected`.
5. Chỉ khi đã giữ được tồn kho, `payment-service` mới xử lý thanh toán mô phỏng và publish `payment.succeeded` hoặc `payment.failed`.
6. `order-service` cập nhật `CONFIRMED` hoặc `CANCELLED`.
7. `notification-service` gửi thông báo mô phỏng.
8. `analytics-service` ghi nhận sự kiện và expose metrics.

## Cách demo trong 5-10 phút

### 1. Kịch bản bình thường

- Mở `Admin CMS` và `Storefront`.
- Trong `Admin CMS`, tạo một campaign hoặc dùng campaign seed sẵn.
- Trên `Storefront`, bấm mua 1-2 đơn.
- Xem `Đơn Hàng Realtime` trong `Admin CMS`: đơn đi từ `Đang chờ` sang `Đã xác nhận`.
- Mở `Jaeger` để xem trace của đơn.

### 2. Kịch bản spike

- Trên máy demo này, nên dùng mặc định `500 đơn/giây` trong `6 giây` ở `Admin CMS`.
- Mở `Grafana` và `Kafka UI`.
- Theo dõi request count tăng mạnh, message topic tăng, consumer lag tăng rồi giảm dần khi consumer xử lý hết hàng đợi.

Nếu muốn chạy spike sát thực tế hơn qua HTTP ingress thật vào `POST /orders`, dùng:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/load-test/run-spike.ps1
```

Muốn chỉnh tốc độ hoặc thời lượng:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/load-test/run-spike.ps1 -RatePerSecond 500 -DurationSeconds 2
```

Lưu ý: bản k6 phụ thuộc khá nhiều vào cấu hình máy demo. Nếu thấy `dropped_iterations`, hãy tăng `-PreAllocatedVUs` và `-MaxVUs`.

### Nhịp demo đề xuất cho máy này

- Benchmark sạch ở `1.000 req/s` trong `2 giây` cho kết quả `2001/2001` request thành công, `0%` lỗi, `p95 ~ 6.83s`, và toàn bộ đơn được xác nhận sau khoảng `35 giây`.
- Nếu muốn backlog thoát trong khoảng `15-20 giây` để demo mượt hơn, có thể nội suy: `1.000 x (18 / 35) ≈ 514 req/s`.
- Vì vậy mặc định hợp lý trên máy này là `500 req/s` cho ingress thật, và `500 đơn/giây trong 6 giây` cho spike nội bộ trên CMS để vẫn nhìn rõ lag.
- Nếu muốn demo căng hơn, có thể tăng lên `700 req/s`. Mốc `1.000 req/s` nên xem là chế độ showcase khi máy đủ khỏe.

### Cách giải thích lợi ích event-driven

- Kiến trúc đồng bộ: request checkout phải chờ lần lượt `inventory -> payment -> notification -> analytics`, nên latency của user bằng tổng độ trễ downstream. Chỉ cần một service chậm là cả chain tăng timeout.
- Kiến trúc event-driven hiện tại: `order-service` ghi đơn và phát `order.created`, `inventory-service` giành slot tồn kho trước, rồi `payment-service` chỉ xử lý các đơn đã `inventory.reserved`. User nhận phản hồi sớm hơn, còn phần nặng được chuyển sang queue.
- Kafka biến burst traffic thành backlog có thể quan sát được bằng `lag`, thay vì biến nó thành lỗi ngay ở lớp HTTP.
- Khi `payment-service` chậm hoặc `notification-service` lỗi, nghiệp vụ lõi vẫn tiếp tục. Đồng thời, đơn hết hàng sẽ dừng ngay ở bước tồn kho thay vì bị “thanh toán xong mới hủy”, nên demo sát thực tế flash sale hơn.

### 3. Kịch bản thanh toán chậm

- Trong `Admin CMS`, bấm `Thanh toán chậm`.
- Đặt thêm vài đơn mới.
- Theo dõi đơn xử lý chậm hơn, queue và lag tăng lên, nhưng hệ thống vẫn chạy.

### 4. Kịch bản notification lỗi

- Trong `Admin CMS`, bấm `Notification lỗi`.
- Hoặc dùng `Portainer` để stop `notification-service`.
- Đặt thêm đơn mới.
- Theo dõi đơn vẫn `Đã xác nhận`, nhưng notification gặp lỗi mà không làm hư core flow.

## Quan sát hệ thống khi demo

- `Grafana`: tổng đơn, đơn thành công, đơn hủy, response time và thông số service.
- `Kafka UI`: topic, consumer group, lag và message flow.
- `Jaeger`: trace đi qua `order-service`, Kafka, inventory, payment, notification và analytics.
- `Portainer`: trạng thái container, stop/restart service để demo lỗi.

## Lệnh hữu ích

Chạy lại riêng frontend:

```bash
docker compose -f docker/compose.yml up -d --build storefront admin-cms
```

Xem log nhanh:

```bash
docker compose -f docker/compose.yml logs -f order-service
```

Reset demo:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/reset-demo/reset-demo.ps1
```

Script trên sẽ xóa dữ liệu Postgres và reset offset Kafka consumer group về cuối topic để lần demo tiếp theo bắt đầu sạch.

Nếu muốn reset sạch cả dữ liệu Postgres, trace Jaeger và volume:

```bash
docker compose -f docker/compose.yml down -v
```

Hoặc chạy hard reset một phát để xóa toàn bộ stack, volume và dựng lại môi trường demo sạch từ đầu:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/reset-demo/hard-reset-demo.ps1
```

Lệnh ngắn hơn qua `pnpm`:

```powershell
pnpm demo:reset:hard
```

## Tình trạng hiện tại

- Luồng order chạy end-to-end qua Kafka.
- UI đã chuyển sang tiếng Việt có dấu và dùng `127.0.0.1` cho các link demo.
- Jaeger đã có trace thật sự qua nhiều service.
- Grafana, Prometheus, Kafka UI và Portainer đã được provision để demo local.
