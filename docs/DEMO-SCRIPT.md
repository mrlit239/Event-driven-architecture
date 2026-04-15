# Demo Script (Admin CMS mới)

## 1) Warm-up (30-45 giây)

- Mở sẵn: `Storefront`, `Admin CMS`, `Grafana`, `Kafka UI`, `Jaeger`.
- Trong Admin CMS, bấm `1) Bình thường` để reset mode.
- Chỉ vào 3 khối chính để khán giả hiểu ngay màn hình:
  - `Bảng theo dõi luồng event`
  - `Kịch bản demo`
  - `Đơn hàng realtime` + `Timeline đơn đang chọn`

## 2) Kịch bản bình thường (1-2 phút)

- Từ Storefront, bấm mua 1 sản phẩm còn hàng.
- Quay về Admin CMS, chọn đúng đơn ở `Đơn hàng realtime`.
- Mở `Timeline đơn đang chọn` và nói theo thứ tự:
  - `order.created`
  - `inventory.reserved`
  - `payment.succeeded`
  - `order.confirmed`
  - `notification.sent`
- Trong `Bảng theo dõi luồng event`, chỉ số từng stage tăng tương ứng để chứng minh luồng thật.

## 3) Kịch bản Spike (1.5-2 phút)

- Ở khối `Thiết lập Spike`, giữ mặc định `500 req/s`, `6s`, `100ms`, `quantity=1`.
- Bấm `2) Spike`.
- Theo dõi ngay trên Admin CMS:
  - `Trạng thái Spike Job` chuyển `Đang chạy`
  - `Đơn đã nhận` tăng liên tục
  - các ô `PENDING chờ inventory/payment` tăng rồi giảm
- Chuyển sang Kafka UI/Grafana để chỉ consumer lag tăng rồi hạ.
- Câu chốt: sync chain dễ timeout ở HTTP; event-driven chuyển áp lực thành backlog nội bộ có thể quan sát.

## 4) Kịch bản Payment slow (1-2 phút)

- Bấm `3) Payment slow`.
- Tạo thêm vài đơn từ Storefront.
- Quay lại Admin CMS, nhấn mạnh:
  - nhiều đơn có trạng thái `PENDING`
  - mô tả đơn hiển thị "Tồn kho đã giữ xong, đang chờ payment-service xử lý"
  - `payment-service` đang ở mode `Thanh toán chậm`
- Ý chính: service chậm bị cô lập theo điểm nghẽn, hệ thống vẫn nhận đơn.

## 5) Kịch bản Notification down (1 phút)

- Bấm `4) Notification down`.
- Tạo thêm 1 đơn mới.
- Trong timeline, nhấn rằng core flow vẫn đi đến `order.confirmed`.
- Nếu `notification.sent` thiếu hoặc chậm, đó là lỗi service phụ, không phá nghiệp vụ lõi.

## 6) Kết và reset (20-30 giây)

- Bấm lại `1) Bình thường` để trả môi trường về trạng thái ổn định.
- Câu kết đề xuất:
  - Event-driven không làm công việc biến mất.
  - Nó đổi chỗ phải chờ: từ user HTTP sang backlog nội bộ.
  - Nhờ vậy flash sale chịu tải tốt hơn, cô lập lỗi tốt hơn, và demo quan sát rõ hơn.
