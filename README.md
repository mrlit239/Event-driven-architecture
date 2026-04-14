# Event-Driven Architecture cho Flash Sale

Bộ tài liệu này được làm lại theo nội dung trong file `TONG-HOP-LY-THUYET-EVENT-DRIVEN-VA-DEMO.docx`.

Mục tiêu của bộ này là:

- giải thích vì sao Event-Driven Architecture phù hợp với bài toán flash sale
- có slide dễ thuyết trình
- có demo trực quan để người xem hiểu ngay `Storefront -> order-service -> Kafka -> downstream services`

## File quan trọng

- `slides/event-driven-architecture.pptx`: bản PowerPoint mới nhất
- `slides/build_deck.py`: script sinh lại slide
- `demo/eda_demo_ui.html`: giao diện demo trực quan
- `demo/eda_demo_ui.js`: logic của 4 kịch bản demo
- `demo/eda_demo_ui.css`: phần nhìn của demo
- `demo/run_ui_demo.py`: local server để chạy demo
- `docs/presenter-notes.md`: ghi chú nói theo từng slide
- `docs/live-demo-script.md`: lời dẫn khi chạy demo

## 4 kịch bản demo

Demo UI hiện có 4 kịch bản đúng với phần lý thuyết:

1. `Bình thường`
   Luồng chuẩn: `order.created -> inventory.reserved -> payment.succeeded -> order.confirmed`
2. `Spike`
   Traffic tăng đột biến, Kafka giữ backlog để hệ thống không đổ ngay từ HTTP request.
3. `Payment slow`
   `payment-service` chậm, nhưng storefront và order-service vẫn tiếp tục nhận đơn.
4. `Notification down`
   `notification-service` lỗi, nhưng luồng nghiệp vụ chính vẫn hoàn tất.

## Chạy demo UI

```powershell
python demo/run_ui_demo.py
```

Sau đó mở:

```text
http://127.0.0.1:8765/demo/eda_demo_ui.html
```

Nếu không muốn tự mở trình duyệt:

```powershell
python demo/run_ui_demo.py --no-open
```

## Sinh lại slide

```powershell
python slides/build_deck.py
```

Script sẽ ưu tiên ghi ra:

- `slides/event-driven-architecture.pptx`
- nếu file đang bị mở thì dùng tên dự phòng hoặc file export có timestamp

## Cách dùng khi thuyết trình

Nên đi theo đúng mạch này:

1. Flash sale khó vì traffic tăng đột biến và request sync chain rất dễ timeout.
2. Event-driven không xóa việc phải xử lý, mà đổi chỗ phải chờ.
3. `order-service` nhận đơn trước, ghi `PENDING`, rồi phát `order.created`.
4. Kafka giữ backlog, consumer xử lý dần.
5. Khi một service chậm hoặc lỗi, hệ thống vẫn có cơ hội sống tiếp nếu luồng được tách tốt.
