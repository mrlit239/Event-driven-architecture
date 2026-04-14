# Live Demo Script

Tài liệu này dùng khi chạy `demo/eda_demo_ui.html`.

## Mục tiêu sau demo

Sau khi xem xong, người nghe nên hiểu 4 ý:

1. Event-driven không làm biến mất công việc, mà tách việc nhận request khỏi việc hoàn tất toàn bộ nghiệp vụ.
2. Kafka giúp biến áp lực tăng tải thành backlog nội bộ có thể quan sát được.
3. Mỗi service có thể xử lý độc lập hơn, nên chậm hay lỗi cục bộ không nhất thiết làm sập cả luồng.
4. Flash sale phù hợp với cách này vì người dùng có thể chấp nhận trạng thái trung gian như `PENDING`.

## Cách mở màn

Nói ngắn gọn:

> Tôi không demo một hệ thống quá to. Tôi chỉ demo đúng một câu hỏi: khi flash sale tăng tải rất mạnh, vì sao Event-Driven Architecture với Kafka lại dễ thở hơn cách gọi sync chain.

Sau đó chọn kịch bản `Bình thường`.

## Kịch bản 1: Bình thường

### Bước 1

Nói:

> Người dùng bấm mua ở storefront. Ở thời điểm này hệ thống mới chỉ nhận request, chưa cần hoàn tất cả chuỗi nghiệp vụ.

### Bước 2

Nói:

> `order-service` làm phần ngắn nhất là ghi nhận order ban đầu và lưu trạng thái `PENDING`.

Nhấn:

- người dùng chưa phải chờ inventory và payment xong
- đây là điểm đầu tiên khác với sync chain

### Bước 3

Nói:

> Sau khi ghi nhận đơn, `order-service` phát `order.created` lên Kafka. Từ đây phần chờ được đưa vào nội bộ hệ thống.

Nhấn:

- Kafka là nơi giữ event
- backlog bắt đầu hình thành ở bên trong, không đổ thẳng ra HTTP

### Bước 4

Nói:

> `inventory-service` nghe `order.created` và xử lý độc lập. Nó không cần storefront gọi trực tiếp.

### Bước 5

Nói:

> Chỉ sau khi giữ được hàng thì payment mới chạy. Đây là luồng hợp lý cho flash sale vì không nên thanh toán một đơn chắc chắn hết hàng.

### Bước 6

Nói:

> Khi đã có kết quả từ inventory và payment, `order-service` mới tổng hợp để chốt `CONFIRMED`.

Nhấn:

- trạng thái cuối không xuất hiện ngay từ đầu
- đây là `eventual consistency`

### Bước 7

Nói:

> `notification-service` và `analytics-service` xử lý sau cùng. Đây là phần rất hợp để đưa sang event-driven vì không nên làm chậm request ban đầu của người dùng.

## Kịch bản 2: Spike

Chuyển sang tab `Spike`.

Mở đầu:

> Đây là tình huống flash sale thật: rất nhiều request vào trong vài giây.

### Điểm cần nói

- `order-service` vẫn cố gắng nhận đơn nhanh và phát `order.created`
- Kafka bắt đầu tích backlog
- consumer lag tăng lên nhưng hệ thống chưa đổ ngay ở phía request

Câu chốt:

> Sync chain dễ biến tăng tải thành timeout cho người dùng. Event-driven đổi nó thành backlog nội bộ có thể nhìn thấy và xử lý dần.

## Kịch bản 3: Payment slow

Chuyển sang tab `Payment slow`.

Mở đầu:

> Bây giờ không phải traffic tăng, mà là một service phía sau bị chậm.

### Điểm cần nói

- storefront và order-service vẫn nhận đơn
- inventory vẫn có thể chạy bình thường
- điểm nghẽn chỉ xuất hiện ở `payment-service`
- lag tăng ở payment, nhưng chưa kéo chết cả luồng ngay

Câu chốt:

> Khác biệt lớn nhất là ai phải chờ và chờ ở đâu. Ở đây hệ thống nội bộ chờ nhau qua backlog, chứ không bắt người dùng đứng chờ trên HTTP request.

## Kịch bản 4: Notification down

Chuyển sang tab `Notification down`.

Mở đầu:

> Đây là ví dụ rõ nhất về cô lập lỗi.

### Điểm cần nói

- core flow vẫn hoàn tất: giữ hàng, thanh toán, xác nhận đơn
- `notification-service` bị down chỉ làm chậm phần gửi thông báo
- `analytics-service` vẫn có thể tiếp tục chạy

Câu chốt:

> Một service phụ lỗi không nhất thiết làm hỏng nghiệp vụ lõi nếu thiết kế luồng event hợp lý.

## Câu kết sau demo

Nói ngắn gọn:

> Event-Driven Architecture phù hợp với flash sale vì nó giúp hệ thống nhận tải tốt hơn, tách các phần xử lý ra rõ hơn, và biến áp lực tăng tải thành backlog có thể quan sát thay vì timeout lan thẳng đến người dùng.
