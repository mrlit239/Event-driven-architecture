# TỔNG HỢP LÝ THUYẾT KIẾN TRÚC EVENT-DRIVEN VÀ LIÊN HỆ DEMO FLASH SALE

Dùng cho bài thuyết trình khoảng 10-15 phút, bao gồm cả phần lý thuyết và phần liên hệ với demo của nhóm.

## 1. Mở đầu

> Trong các hệ thống thương mại điện tử, đặc biệt là bài toán flash sale, thách thức lớn nhất không chỉ là xử lý đúng nghiệp vụ, mà còn là làm sao hệ thống vẫn hoạt động ổn định khi lượng truy cập tăng đột biến trong thời gian rất ngắn. Khi đó, nếu mọi service gọi nhau theo chuỗi đồng bộ, chỉ cần một mắt xích chậm là toàn bộ request có thể tăng độ trễ hoặc timeout theo.

> Vì vậy, nhóm em chọn tiếp cận bằng kiến trúc event-driven với Kafka để xây dựng một hệ thống flash sale MVP. Trong phần trình bày này, em sẽ đi từ lý thuyết cơ bản của event-driven architecture, giải thích vì sao nó phù hợp với flash sale, sau đó liên hệ trực tiếp với demo mà nhóm đã xây dựng.

## 2. Kiến trúc event-driven là gì

> Kiến trúc event-driven là một cách thiết kế hệ thống trong đó các thành phần giao tiếp với nhau thông qua event, thay vì gọi đồng bộ trực tiếp theo chuỗi cứng. Một event có thể hiểu là một sự kiện đã xảy ra trong hệ thống, ví dụ như “đơn hàng đã được tạo”, “tồn kho đã được giữ”, “thanh toán đã thành công”, hoặc “thông báo đã được gửi”.

> Trong mô hình này, service phát sinh sự kiện sẽ publish event lên một event backbone, còn các service khác quan tâm đến sự kiện đó sẽ subscribe để xử lý phần việc của mình. Điều quan trọng là publisher không cần biết cụ thể ai sẽ xử lý event, và consumer cũng không cần nằm trong cùng một request chain với publisher.

> Vì vậy, event-driven giúp hệ thống tách rời các thành phần nghiệp vụ, tăng tính linh hoạt và đặc biệt phù hợp với những bài toán có lưu lượng lớn, nhiều bước xử lý phụ trợ và cần quan sát luồng xử lý rõ ràng.

## 3. Các thành phần cơ bản của mô hình event-driven

### 3.1 Event

> Event là thông tin mô tả một việc đã xảy ra. Event thường có tên, dữ liệu liên quan và thời điểm xảy ra. Ví dụ trong bài demo này, event `order.created` mang thông tin như `orderId`, `productId`, `quantity`, `salePrice` và `createdAt`.

### 3.2 Producer

> Producer là thành phần phát event. Trong demo của nhóm, `order-service` là producer của `order.created`, `inventory-service` là producer của `inventory.reserved` hoặc `inventory.rejected`, `payment-service` là producer của `payment.succeeded`, và `notification-service` là producer của `notification.sent`.

### 3.3 Broker hoặc event backbone

> Broker là nơi trung gian nhận event từ producer và phân phối đến các consumer. Trong hệ thống của nhóm, Kafka đóng vai trò event backbone. Đây là thành phần rất quan trọng vì nó giúp producer và consumer không cần biết trực tiếp nhau, đồng thời cung cấp khả năng lưu hàng đợi, phân vùng, replication và theo dõi consumer lag.

### 3.4 Consumer

> Consumer là service nhận event và xử lý tiếp. Ví dụ trong demo, `inventory-service` consume `order.created`, `payment-service` consume `inventory.reserved`, `notification-service` consume `order.confirmed`, còn `analytics-service` consume gần như toàn bộ event để phục vụ quan sát hệ thống.

## 4. So sánh event-driven với kiến trúc gọi đồng bộ

> Để hiểu rõ giá trị của event-driven, cần so sánh với kiến trúc đồng bộ, hay còn gọi là sync chain.

> Với kiến trúc đồng bộ, luồng xử lý checkout thường là:

`storefront -> order-service -> inventory-service -> payment-service -> notification-service -> analytics-service`

> Điều này có nghĩa là request của người dùng phải chờ toàn bộ chuỗi xử lý hoàn thành rồi mới nhận phản hồi cuối cùng. Khi đó độ trễ của người dùng sẽ gần bằng tổng độ trễ của tất cả các service phía sau. Nếu inventory mất 100 mili giây, payment mất 300 mili giây, notification mất 200 mili giây, thì request user đã phải chờ hàng trăm mili giây đến vài giây. Chỉ cần một service chậm bất thường, cả request chain cũng chậm theo.

> Trong khi đó, với event-driven, request người dùng không cần chờ toàn bộ chuỗi xử lý kết thúc. Service đầu tiên chỉ cần ghi nhận trạng thái ban đầu, publish event và trả phản hồi sớm. Những công việc downstream sẽ được xử lý bất đồng bộ thông qua queue hoặc broker.

> Vì vậy, khác biệt lớn nhất không phải là công việc biến mất, mà là vị trí và cách hệ thống phải chờ. Sync chain buộc người dùng chờ trong vòng đời của request HTTP. Event-driven chuyển phần chờ đó vào nội bộ hệ thống, cụ thể là vào backlog trên Kafka.

## 5. Vì sao event-driven phù hợp với flash sale

> Flash sale có một số đặc điểm rất đặc thù.

> Thứ nhất, traffic tăng đột biến trong thời gian ngắn. Có thể trong vài giây, lượng request tăng lên gấp nhiều lần bình thường.

> Thứ hai, một request tạo đơn kéo theo rất nhiều bước xử lý phụ trợ như kiểm tra tồn kho, giữ hàng, thanh toán, gửi thông báo và ghi nhận analytics.

> Thứ ba, trong nhiều trường hợp, hệ thống không nhất thiết phải trả trạng thái cuối cùng ngay trong response đầu tiên. Người dùng có thể chấp nhận trạng thái trung gian như `PENDING`, sau đó chuyển sang `CONFIRMED` hoặc `CANCELLED`.

> Chính vì ba đặc điểm này, event-driven phù hợp hơn sync chain. Thay vì ép mọi bước xử lý phải hoàn tất ngay trong cùng một request, hệ thống có thể nhận đơn trước, rồi xử lý dần thông qua các consumer độc lập. Điều này giúp hấp thụ burst traffic tốt hơn, cô lập lỗi tốt hơn và quan sát được rõ hơn.

## 6. Vai trò của Kafka trong kiến trúc event-driven

> Trong demo của nhóm, Kafka là thành phần trung tâm. Kafka không chỉ là nơi truyền message, mà còn chính là bộ đệm giúp hệ thống chịu tải tốt hơn.

> Khi traffic tăng đột biến, `order-service` không cần hoàn tất toàn bộ nghiệp vụ ngay. Nó chỉ cần lưu order rồi publish `order.created`. Kafka nhận event đó và giữ lại trong topic. Các consumer downstream như inventory hoặc payment sẽ xử lý dần theo tốc độ mà chúng chịu được.

> Nói cách khác, Kafka biến burst traffic thành backlog có thể quan sát được. Nếu nhìn bằng Kafka UI hoặc Grafana, ta sẽ thấy consumer lag tăng lên trong giai đoạn cao tải, sau đó giảm dần khi hệ thống xử lý xong. Đây là một biểu hiện rất rõ của khả năng chịu tải tốt hơn so với kiến trúc đồng bộ.

> Nếu dùng sync chain, traffic tăng mạnh thường không biến thành backlog có thể kiểm soát, mà biến trực tiếp thành timeout, connection bị giữ quá lâu, thread hoặc worker bị chiếm dụng, và cuối cùng là lỗi lan ngay ra phía người dùng.

## 7. Lợi ích chính của event-driven architecture

### 7.1 Hấp thụ burst traffic tốt hơn

> Đây là lợi ích quan trọng nhất trong bài toán flash sale. Service đầu vào chỉ cần xử lý phần ngắn nhất là nhận request và ghi nhận order. Những phần nặng hơn sẽ được đẩy vào Kafka để xử lý sau. Nhờ đó, hệ thống có thể nhận lượng lớn request trong thời gian ngắn mà không buộc mỗi request phải chờ toàn bộ nghiệp vụ hoàn thành.

### 7.2 Cô lập lỗi tốt hơn

> Trong kiến trúc đồng bộ, nếu một service ở giữa chuỗi bị lỗi, request gốc thường cũng lỗi theo. Trong khi đó, với event-driven, từng service có thể thất bại hoặc chậm mà không nhất thiết làm sập toàn bộ hệ thống. Ví dụ trong demo của nhóm, nếu `notification-service` bị down, đơn hàng vẫn có thể được xác nhận nếu inventory và payment thành công.

### 7.3 Quan sát dễ hơn

> Event-driven tạo ra một chuỗi sự kiện rất rõ ràng. Điều này giúp việc quan sát hệ thống trực quan hơn. Ta có thể dùng Kafka UI để xem topic và lag, Grafana để xem metric, Jaeger để xem trace, và UI của hệ thống để xem timeline của từng đơn hàng.

### 7.4 Dễ mở rộng hơn

> Khi có thêm nghiệp vụ mới, ta có thể thêm consumer mới mà không nhất thiết phải sửa logic của producer. Ví dụ nếu sau này muốn thêm fraud detection hoặc recommendation, có thể subscribe các event sẵn có thay vì viết lại toàn bộ request chain.

### 7.5 Dễ chia việc trong nhóm

> Vì các service giao tiếp qua event contract chung, nhóm có thể chia việc theo module rõ ràng. Một người làm inventory, một người làm payment, một người làm notification, một người làm observability. Điều này rất phù hợp với bối cảnh bài tập lớn thạc sĩ.

## 8. Những đánh đổi của event-driven

> Tuy có nhiều lợi ích, event-driven không phải là giải pháp hoàn hảo cho mọi bài toán.

> Thứ nhất, hệ thống thường rơi vào mô hình eventual consistency. Nghĩa là trạng thái cuối cùng không xuất hiện ngay lập tức. Người dùng có thể thấy đơn ở trạng thái `PENDING` trước khi chuyển sang `CONFIRMED`.

> Thứ hai, việc debug đôi khi khó hơn vì luồng không còn nằm trong một request duy nhất mà trải qua nhiều topic và nhiều consumer.

> Thứ ba, muốn triển khai production-grade cần xử lý nhiều vấn đề như idempotency, retry, dead-letter queue, outbox, saga hoặc compensation.

> Trong demo này, nhóm em chấp nhận các đánh đổi đó vì đây là bản MVP tập trung vào việc chứng minh ý tưởng kiến trúc và khả năng demo trực quan.

## 9. Liên hệ với hệ thống demo của nhóm

> Hệ thống của nhóm gồm các thành phần chính sau: storefront, admin CMS, order-service, inventory-service, payment-service, notification-service, analytics-service, PostgreSQL và Kafka 3 node KRaft.

> Các event chính của hệ thống gồm:

- `order.created`
- `inventory.reserved`
- `inventory.rejected`
- `payment.succeeded`
- `payment.failed`
- `order.confirmed`
- `order.cancelled`
- `notification.sent`

> Đây là một chuỗi event ngắn gọn nhưng đủ để minh họa rõ luồng nghiệp vụ.

## 10. Luồng hệ thống trong demo

> Khi người dùng bấm “Mua ngay” trên storefront, request được gửi tới `order-service`. Service này tạo order ở trạng thái `PENDING`, lưu vào PostgreSQL và phát event `order.created`.

> `inventory-service` nhận `order.created` và thử giữ tồn kho. Nếu giữ được, nó phát `inventory.reserved`. Nếu không giữ được, nó phát `inventory.rejected`.

> Trong phiên bản hiện tại của demo, `payment-service` chỉ bắt đầu xử lý khi đã có `inventory.reserved`. Đây là một điều chỉnh quan trọng để sát thực tế flash sale hơn. Nếu tồn kho không giữ được thì đơn sẽ bị hủy ngay, thay vì thanh toán xong rồi mới phát hiện hết hàng.

> Khi `payment-service` xử lý thành công, nó phát `payment.succeeded`. Lúc này `order-service` tổng hợp trạng thái từ inventory và payment để quyết định đơn `CONFIRMED` hay `CANCELLED`.

> Nếu đơn được xác nhận, `notification-service` tiếp tục consume `order.confirmed` và phát `notification.sent`. Đồng thời `analytics-service` consume các event để đếm số liệu và phục vụ dashboard.

## 11. Phần demo thực tế nên trình bày như thế nào

### 11.1 Kịch bản bình thường

> Ở kịch bản bình thường, em bấm mua một sản phẩm còn hàng trên storefront. Sau đó em chuyển sang timeline để cho thấy đơn đi qua các bước `order.created`, `inventory.reserved`, `payment.succeeded`, `order.confirmed` và `notification.sent`.

> Tiếp theo, em mở Jaeger để cho thấy trace của một đơn đi qua nhiều service. Mục tiêu của phần này là giúp người xem hình dung rõ cách một event được lan qua hệ thống.

### 11.2 Kịch bản spike

> Ở kịch bản spike, em chạy một burst traffic để mô phỏng tình huống flash sale. Khi đó em sẽ chuyển sang Grafana và Kafka UI để chỉ ra rằng số request tăng lên, message ở các topic tăng lên, consumer lag tăng lên, nhưng hệ thống không sập ngay.

> Điểm cần nhấn mạnh là Kafka đang đóng vai trò bộ đệm. Thay vì timeout ở lớp HTTP, hệ thống chuyển phần áp lực đó thành backlog có thể quan sát và xử lý dần.

### 11.3 Kịch bản payment slow

> Trong kịch bản này, payment service được làm chậm giả lập. Em sẽ tạo thêm đơn mới để cho thấy hệ thống vẫn nhận đơn, nhưng phần xử lý phía sau chậm hơn và lag tăng lên. Điều này chứng minh một service chậm không làm chết toàn bộ hệ thống ngay lập tức.

### 11.4 Kịch bản notification down

> Ở kịch bản này, notification service bị dừng hoặc được bật trạng thái lỗi. Khi đặt thêm đơn mới, hệ thống vẫn có thể xác nhận đơn nếu phần lõi là inventory và payment thành công. Nhờ đó có thể chứng minh rằng service phụ bị lỗi không nhất thiết làm hỏng nghiệp vụ lõi.

## 12. Cách trả lời câu hỏi “Cuối cùng vẫn phải chờ event, vậy khác gì sync chain?”

> Đây là câu hỏi rất hay và thường xuất hiện khi nói về event-driven.

> Đúng là cuối cùng hệ thống vẫn phải thực hiện đầy đủ các bước như giữ hàng, thanh toán, thông báo. Nhưng khác biệt lớn nhất nằm ở chỗ ai phải chờ và chờ ở đâu.

> Với sync chain, người dùng phải chờ trong vòng đời của request HTTP. Nghĩa là request chỉ hoàn thành khi mọi bước downstream cũng hoàn thành.

> Với event-driven, người dùng chỉ chờ cho đến khi hệ thống chấp nhận đơn và ghi nhận nó. Sau đó hệ thống xử lý tiếp ở phía sau thông qua queue.

> Vì vậy:

- sync chain biến tải tăng thành timeout ở phía người dùng
- event-driven biến tải tăng thành backlog nội bộ

> Đây là khác biệt cốt lõi. Event-driven không xóa bỏ công việc, mà tách việc nhận request khỏi việc hoàn tất toàn bộ nghiệp vụ.

## 13. Kết luận

> Từ góc độ lý thuyết, event-driven architecture là mô hình phù hợp với những hệ thống có nhiều bước xử lý, tải tăng đột biến và yêu cầu cô lập lỗi tốt. Trong bài toán flash sale, điều đó càng rõ ràng hơn vì hệ thống vừa phải tiếp nhận số lượng đơn lớn trong thời gian ngắn, vừa phải xử lý nhiều nghiệp vụ phía sau như tồn kho, thanh toán, thông báo và analytics.

> Từ góc độ demo thực tế, kiến trúc event-driven với Kafka đã giúp nhóm em minh họa được ba giá trị chính: hấp thụ burst traffic tốt hơn, cô lập lỗi tốt hơn, và quan sát luồng xử lý rõ hơn.

> Nói ngắn gọn, lý do kiến trúc này phù hợp với flash sale là vì nó không ép toàn bộ hệ thống phải hoàn tất mọi công việc trong cùng một request đồng bộ, mà chia chúng thành các bước bất đồng bộ có thể mở rộng, chịu tải và quan sát tốt hơn.

## 14. Câu chốt để kết thúc phần trình bày

> Trong bài toán flash sale, event-driven không làm cho nghiệp vụ biến mất, mà làm cho hệ thống tiếp nhận tải tốt hơn, cô lập lỗi tốt hơn và cho phép downstream xử lý dần thông qua Kafka. Đó là lý do nó phù hợp hơn kiến trúc gọi đồng bộ trong phạm vi demo mà nhóm em xây dựng.
