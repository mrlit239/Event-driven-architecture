# KỊCH BẢN THUYẾT TRÌNH NGẮN DEMO FLASH SALE EVENT-DRIVEN

Dùng để cầm đọc nhanh trong lúc demo, mục tiêu khoảng 1-2 trang Word.

## 1. Mở đầu

> Hôm nay em trình bày một MVP flash sale e-commerce theo kiến trúc event-driven với Kafka. Mục tiêu của demo là chứng minh ba ý chính: hệ thống hấp thụ traffic tăng đột biến tốt hơn kiến trúc gọi đồng bộ, một service chậm hoặc lỗi không làm sập toàn bộ luồng đặt hàng, và toàn bộ quá trình xử lý đơn hàng có thể quan sát được rõ qua dashboard, trace và Kafka UI.

## 2. Giới thiệu kiến trúc rất ngắn

> Hệ thống gồm storefront để bấm mua, admin CMS để điều khiển demo, năm service nghiệp vụ là order, inventory, payment, notification, analytics, một PostgreSQL để lưu dữ liệu, và Kafka 3 node KRaft làm event backbone.

> Điểm quan trọng là request tạo đơn không gọi đồng bộ xuyên suốt qua mọi service. Order service chỉ ghi nhận đơn ở trạng thái pending rồi phát event order.created lên Kafka. Các service downstream sẽ consume event và xử lý độc lập.

## 3. Luồng bình thường

> Đầu tiên em demo luồng bình thường. Khi người dùng bấm mua trên storefront, order service tạo đơn pending và phát event order.created. Inventory service nhận event này để giữ tồn kho. Nếu giữ tồn kho thành công thì payment service mới tiếp tục thanh toán. Khi cả inventory và payment đều thành công, order service cập nhật đơn sang confirmed và phát event order.confirmed. Sau đó notification service gửi thông báo mô phỏng, còn analytics service ghi nhận số liệu.

> Ở đây em muốn nhấn mạnh là người dùng không phải chờ toàn bộ chuỗi inventory, payment, notification chạy xong mới nhận phản hồi ban đầu. Hệ thống chấp nhận đơn trước, còn phần downstream xử lý tiếp qua Kafka.

## 4. Giải thích vì sao event-driven tốt hơn sync chain

> Nếu dùng kiến trúc đồng bộ, request checkout sẽ phải đi lần lượt qua inventory, payment, notification và analytics trước khi trả về cho người dùng. Khi đó độ trễ của người dùng sẽ bằng tổng độ trễ của cả chuỗi, và chỉ cần một service chậm thì request gốc cũng chậm theo.

> Với kiến trúc hiện tại, order service chỉ cần lưu order và phát event order.created. Kafka hấp thụ burst traffic thành backlog, còn các consumer downstream xử lý dần theo tốc độ mà chúng chịu được. Nói ngắn gọn, sync chain biến tải tăng đột biến thành timeout ở phía người dùng, còn event-driven biến tải tăng đột biến thành hàng đợi nội bộ có thể quan sát và xử lý dần.

## 5. Kịch bản Spike

> Tiếp theo em chạy kịch bản spike để mô phỏng traffic flash sale tăng đột biến. Lúc này request vào order service tăng nhanh, nhưng hệ thống không cần hoàn tất toàn bộ nghiệp vụ trong cùng một request. Order service vẫn tiếp nhận đơn, Kafka nhận event, và lag ở consumer tăng lên rồi giảm dần khi downstream xử lý xong.

> Đây là điểm cho thấy Kafka đang đóng vai trò bộ đệm. Nếu triển khai bằng sync chain, tải tăng mạnh sẽ dễ đẩy timeout ra ngay ở lớp HTTP.

## 6. Kịch bản Payment slow

> Ở kịch bản này, em bật payment slow để payment service xử lý chậm hơn. Điều em muốn chứng minh là khi một service downstream bị chậm, hệ thống vẫn tiếp tục nhận đơn mới. Order vẫn được ghi nhận, Kafka vẫn nhận event, chỉ có phần xử lý phía sau bị chậm lại và lag tăng lên.

## 7. Kịch bản Notification down

> Ở kịch bản này, em làm cho notification service bị lỗi. Tuy nhiên đơn hàng vẫn có thể confirmed nếu tồn kho và thanh toán thành công. Điều đó cho thấy notification là service phụ, và lỗi của nó không làm hỏng nghiệp vụ lõi là nhận đơn, giữ hàng và xác nhận đơn.

## 8. Cách giải thích khi gặp inventory.rejected

> Nếu trong lúc demo xuất hiện inventory.rejected, điều đó có nghĩa là đơn hàng không giành được slot tồn kho. Đây là kết quả nghiệp vụ đúng trong bối cảnh flash sale, không phải lỗi Kafka. Với phiên bản hiện tại, payment chỉ chạy sau khi inventory đã reserved, nên nếu hết hàng thì timeline sẽ dừng ở inventory.rejected rồi order.cancelled.

## 9. Câu kết luận

> Từ demo này, nhóm em rút ra rằng trong bài toán flash sale, event-driven với Kafka phù hợp hơn kiến trúc gọi đồng bộ vì nó tách việc tiếp nhận đơn khỏi các xử lý downstream, hấp thụ burst traffic tốt hơn, cô lập lỗi tốt hơn và quan sát được rõ hơn.

> Nói ngắn gọn, hệ thống không cố gắng hoàn tất mọi việc trong một request đồng bộ, mà chuyển phần nặng sang các consumer độc lập phía sau Kafka. Đó là lý do kiến trúc này phù hợp với bài toán flash sale trong phạm vi demo của nhóm em.
