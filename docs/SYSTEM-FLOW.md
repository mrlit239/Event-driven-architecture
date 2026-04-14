# Luồng Hệ Thống Và Kiến Trúc Event-Driven

Tài liệu này mô tả:

- hệ thống flash sale MVP đang chạy như thế nào
- luồng đơn hàng đi qua các service ra sao
- đoạn nào trong code đang thể hiện kiến trúc event-driven
- kiến trúc đó đem lại tác dụng gì trong bài demo này
- những giới hạn hiện tại cần hiểu đúng khi thuyết trình

Các mốc code bên dưới là tham chiếu tại thời điểm tài liệu được viết.

## 1. Toàn cảnh hệ thống

Các thành phần chính:

- `storefront`: giao diện người dùng bấm mua hàng
- `admin-cms`: điều khiển kịch bản demo và xem đơn hàng realtime
- `order-service`: nhận request tạo đơn, lưu đơn, publish event, hợp nhất kết quả cuối
- `inventory-service`: nhận event đơn mới, thử giữ tồn kho
- `payment-service`: chỉ thanh toán sau khi đã giữ được tồn kho
- `notification-service`: gửi thông báo mô phỏng sau khi đơn được xác nhận
- `analytics-service`: consume toàn bộ event để tổng hợp số liệu
- `Kafka`: xương sống event backbone
- `PostgreSQL`: lưu đơn hàng, tồn kho, payment, timeline
- `Prometheus + Grafana + Jaeger + Kafka UI + Portainer`: quan sát hệ thống trong demo

Hạ tầng Kafka 3 node KRaft được dựng trong [docker/compose.yml](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/docker/compose.yml:1), cụ thể các broker nằm ở [docker/compose.yml](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/docker/compose.yml:4), [docker/compose.yml](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/docker/compose.yml:33), [docker/compose.yml](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/docker/compose.yml:62).

## 2. Danh sách event chính

Các topic Kafka được định nghĩa tập trung tại [packages/kafka-contracts/src/index.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/packages/kafka-contracts/src/index.ts:1):

- `order.created`
- `inventory.reserved`
- `inventory.rejected`
- `payment.succeeded`
- `payment.failed`
- `order.confirmed`
- `order.cancelled`
- `notification.sent`

Các contract event nằm cùng file này ở [packages/kafka-contracts/src/index.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/packages/kafka-contracts/src/index.ts:14).

Điểm quan trọng là toàn bộ service dùng chung một bộ tên topic và payload type. Điều đó giúp code đồng nhất và tránh việc mỗi service hiểu event theo một kiểu khác nhau.

## 3. Sơ đồ luồng chính

```mermaid
sequenceDiagram
    participant U as User
    participant S as Storefront
    participant O as Order Service
    participant K as Kafka
    participant I as Inventory Service
    participant P as Payment Service
    participant N as Notification Service
    participant A as Analytics Service

    U->>S: Bấm "Mua ngay"
    S->>O: POST /orders
    O->>O: Lưu order PENDING vào Postgres
    O->>K: publish order.created
    O-->>S: Trả về order PENDING sớm

    K->>I: consume order.created
    I->>O: POST /internal/inventory/reserve

    alt Giữ được tồn kho
        I->>K: publish inventory.reserved
        K->>P: consume inventory.reserved
        P->>O: POST /internal/payments/record
        P->>K: publish payment.succeeded
        K->>O: consume payment.succeeded
        O->>O: update order CONFIRMED
        O->>K: publish order.confirmed
        K->>N: consume order.confirmed
        N->>K: publish notification.sent
        K->>O: consume notification.sent
    else Hết hàng
        I->>K: publish inventory.rejected
        K->>O: consume inventory.rejected
        O->>O: update order CANCELLED
        O->>K: publish order.cancelled
    end

    K->>A: consume tất cả topic
```

## 4. Luồng thành công từng bước

### Bước 1: Storefront gọi tạo đơn

Frontend gọi `POST /orders` vào `order-service`.

Endpoint nằm ở [apps/order-service/src/app.controller.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/app.controller.ts:52).

### Bước 2: Order Service lưu đơn ở trạng thái `PENDING`

`order-service` tạo order trong Postgres và thêm dòng đầu tiên vào timeline là `order.created`.

Phần này nằm ở:

- [apps/order-service/src/database.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/database.service.ts:155)
- [apps/order-service/src/database.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/database.service.ts:170)

Điểm quan trọng:

- request HTTP không chờ inventory, payment, notification chạy xong
- user nhận phản hồi ngay khi order đã được ghi nhận

### Bước 3: Order Service publish `order.created`

Ngay sau khi lưu order, `order-service` publish event vào Kafka tại [apps/order-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/app.service.ts:184) và [apps/order-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/app.service.ts:207).

Logic publish Kafka dùng `kafkajs` nằm ở [apps/order-service/src/kafka.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/kafka.service.ts:31).

Đây là điểm thể hiện rất rõ kiến trúc event-driven:

- `order-service` không gọi trực tiếp `inventory-service` hay `payment-service`
- nó chỉ phát một fact: "đơn hàng đã được tạo"
- các service khác tự subscribe fact đó

### Bước 4: Inventory Service consume `order.created`

`inventory-service` subscribe `order.created` tại [apps/inventory-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/inventory-service/src/app.service.ts:60) đến [apps/inventory-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/inventory-service/src/app.service.ts:67).

Khi nhận event, service này:

1. gọi API nội bộ của `order-service` để ghi quyết định giữ hàng vào DB
2. publish lại `inventory.reserved` hoặc `inventory.rejected`

Đoạn xử lý nằm ở:

- [apps/inventory-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/inventory-service/src/app.service.ts:89)
- [apps/inventory-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/inventory-service/src/app.service.ts:111)
- [apps/inventory-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/inventory-service/src/app.service.ts:120)

Lưu ý quan trọng:

- trong phiên bản hiện tại, payment chỉ bắt đầu sau khi inventory đã `RESERVED`
- điều này sát thực tế flash sale hơn kiểu thanh toán xong rồi mới phát hiện hết hàng

### Bước 5: Payment Service consume `inventory.reserved`

`payment-service` không còn consume `order.created`, mà consume `inventory.reserved` tại [apps/payment-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/payment-service/src/app.service.ts:218) đến [apps/payment-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/payment-service/src/app.service.ts:224).

Phần xử lý chính nằm ở [apps/payment-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/payment-service/src/app.service.ts:247).

Tại đây service:

1. nhận event `inventory.reserved`
2. nếu đang bật scenario `payment-slow` thì sleep 3 giây
3. gọi API nội bộ để ghi payment vào DB
4. publish `payment.succeeded`

Điểm thể hiện event-driven:

- payment không do request người dùng kích hoạt trực tiếp
- payment được kích hoạt bởi event nghiệp vụ trước đó
- đây là kiểu xử lý theo chuỗi event thay vì theo chuỗi HTTP sync

### Bước 6: Order Service consume các kết quả downstream

`order-service` subscribe lại các event downstream tại [apps/order-service/src/kafka.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/kafka.service.ts:60).

Khi nhận `inventory.reserved`, `inventory.rejected`, `payment.succeeded`, `payment.failed`, `notification.sent`, nó cập nhật timeline và trạng thái đơn trong DB ở [apps/order-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/app.service.ts:100).

Các hàm cập nhật DB nằm ở:

- inventory status: [apps/order-service/src/database.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/database.service.ts:419)
- payment status: [apps/order-service/src/database.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/database.service.ts:432)
- notification status: [apps/order-service/src/database.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/database.service.ts:445)
- append timeline: [apps/order-service/src/database.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/database.service.ts:517)

Quyết định cuối cùng `CONFIRMED` hoặc `CANCELLED` được tính trong [apps/order-service/src/database.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/database.service.ts:453).

Hiện tại rule là:

- nếu `inventory = REJECTED` hoặc `payment = FAILED` thì order thành `CANCELLED`
- nếu `inventory = RESERVED` và `payment = SUCCEEDED` thì order thành `CONFIRMED`

Sau đó `order-service` lại publish `order.confirmed` hoặc `order.cancelled` trong [apps/order-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/app.service.ts:277).

Đây chính là vai trò orchestration nhẹ của `order-service`.

### Bước 7: Notification Service consume `order.confirmed`

`notification-service` subscribe `order.confirmed` tại [apps/notification-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/notification-service/src/app.service.ts:65).

Nếu không bật scenario `notification-down`, nó publish `notification.sent`. Đoạn này nằm ở:

- [apps/notification-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/notification-service/src/app.service.ts:95)
- [apps/notification-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/notification-service/src/app.service.ts:108)

Điểm đáng nói trong demo:

- notification là service phụ
- nếu service này down, core flow vẫn không bị fail
- order vẫn có thể `CONFIRMED`

### Bước 8: Analytics Service consume tất cả event

`analytics-service` subscribe toàn bộ topic tại [apps/analytics-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/analytics-service/src/app.service.ts:63) đến [apps/analytics-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/analytics-service/src/app.service.ts:68).

Điều này phục vụ quan sát hệ thống:

- đếm số event theo topic
- cập nhật metrics cho Grafana/Prometheus
- giúp giải thích luồng đơn hàng bằng số liệu thật

## 5. Chỗ nào trong code thể hiện rõ kiến trúc event-driven

### 5.1 Hạ tầng event backbone

Kafka cluster 3 node KRaft trong [docker/compose.yml](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/docker/compose.yml:4).

Ý nghĩa:

- có broker trung tâm để truyền event
- các service không phải gọi trực tiếp nhau theo chuỗi cứng

### 5.2 Topic và event contract dùng chung

[packages/kafka-contracts/src/index.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/packages/kafka-contracts/src/index.ts:1)

Ý nghĩa:

- mọi service nói cùng một “ngôn ngữ event”
- dễ chia việc theo module

### 5.3 Publish event thay vì gọi sync chain

[apps/order-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/app.service.ts:207)

Ý nghĩa:

- user request kết thúc sớm
- phần xử lý nặng đi qua queue

### 5.4 Consume event độc lập ở từng service

- Inventory consume `order.created`: [apps/inventory-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/inventory-service/src/app.service.ts:63)
- Payment consume `inventory.reserved`: [apps/payment-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/payment-service/src/app.service.ts:220)
- Notification consume `order.confirmed`: [apps/notification-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/notification-service/src/app.service.ts:68)
- Analytics consume toàn bộ topic: [apps/analytics-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/analytics-service/src/app.service.ts:65)

Ý nghĩa:

- mỗi service chỉ quan tâm event liên quan đến mình
- service có thể scale và fail độc lập

### 5.5 Order timeline được xây từ event

[apps/order-service/src/database.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/database.service.ts:517)

Ý nghĩa:

- timeline hiển thị trong UI là lịch sử event thực
- rất phù hợp để demo “một đơn đã đi qua các service nào”

### 5.6 Scenario demo thể hiện bất đồng bộ

- `payment-slow`: [apps/payment-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/payment-service/src/app.service.ts:249)
- `notification-down`: [apps/notification-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/notification-service/src/app.service.ts:98)
- spike background: [apps/order-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/order-service/src/app.service.ts:291)

Ý nghĩa:

- có thể chứng minh trực tiếp việc service chậm hoặc lỗi không làm gãy toàn bộ request chain ngay lập tức

## 6. Kiến trúc event-driven đem lại tác dụng gì trong bài demo này

### 6.1 Hấp thụ burst traffic tốt hơn sync chain

Nếu dùng kiến trúc đồng bộ, request checkout phải đi lần lượt:

`storefront -> order-service -> inventory-service -> payment-service -> notification-service -> analytics-service`

Như vậy:

- latency user bằng tổng thời gian của cả chuỗi
- chỉ cần một service chậm là request gốc chậm theo
- khi tải tăng, timeout sẽ xuất hiện ngay ở lớp HTTP

Với kiến trúc hiện tại:

- `order-service` chỉ cần lưu order và publish `order.created`
- Kafka hấp thụ burst thành backlog
- downstream consumer xử lý dần
- consumer lag có thể quan sát bằng Kafka UI và Grafana

Đây là lý do kiến trúc này hợp với flash sale hơn trong bài demo.

### 6.2 Cô lập lỗi tốt hơn

Ví dụ trong demo:

- nếu `payment-service` chậm, order mới vẫn tiếp tục được nhận
- nếu `notification-service` lỗi, đơn đã thanh toán và giữ hàng vẫn có thể `CONFIRMED`
- nếu inventory hết hàng, đơn bị hủy ở đúng bước tồn kho, không kéo sập các service khác

Nói cách khác:

- lỗi của service phụ không nhất thiết phá hỏng toàn hệ thống
- ảnh hưởng được cô lập vào đúng phần nghiệp vụ liên quan

### 6.3 Dễ quan sát hơn

Bài demo này tận dụng event-driven để quan sát rất rõ:

- Kafka UI: thấy topic, consumer group, lag
- Grafana/Prometheus: thấy request count, event count, business metric
- Jaeger: thấy trace qua nhiều service
- UI timeline: thấy từng bước `order.created -> inventory.reserved -> payment.succeeded -> order.confirmed -> notification.sent`

Nếu toàn bộ flow là gọi sync kín bên trong, phần “câu chuyện của một đơn hàng” sẽ khó nhìn hơn nhiều.

### 6.4 Dễ chia việc trong nhóm

Event-driven trong repo này cũng giúp chia việc rõ:

- một người làm `inventory-service`
- một người làm `payment-service`
- một người làm `notification-service`
- một người làm observability và dashboard

Miễn là thống nhất contract event, các nhóm có thể phát triển tương đối độc lập.

## 7. So sánh ngắn với kiến trúc gọi đồng bộ

| Tiêu chí | Sync chain | Event-driven hiện tại |
|---|---|---|
| Độ trễ user | Cao hơn vì chờ toàn chuỗi | Thấp hơn vì trả về sau khi ghi order |
| Burst traffic | Dễ timeout ngay ở HTTP | Có thể dồn vào Kafka backlog |
| Cô lập lỗi | Một mắt xích chậm kéo cả chuỗi | Lỗi được cô lập tốt hơn |
| Quan sát luồng | Khó nhìn | Rõ qua topic, lag, trace, timeline |
| Demo flash sale | Kém thuyết phục hơn | Thuyết phục hơn |

## 8. Điều cần hiểu đúng về repo hiện tại

Repo này là MVP demo event-driven, không phải hệ phân tán production hoàn chỉnh.

### 8.1 Đây là event-driven nhưng chưa hoàn toàn “thuần event”

`inventory-service` và `payment-service` vẫn gọi các API nội bộ của `order-service` để ghi DB:

- inventory gọi tại [apps/inventory-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/inventory-service/src/app.service.ts:91)
- payment gọi tại [apps/payment-service/src/app.service.ts](C:/Users/thanh/OneDrive/Documents/code/Demo_event-driven/apps/payment-service/src/app.service.ts:254)

Nói cách khác:

- phối hợp giữa các service là event-driven qua Kafka
- nhưng phần ghi trạng thái tập trung vẫn dùng HTTP nội bộ về `order-service`

Điều này là chấp nhận được cho MVP vì:

- code dễ hiểu hơn
- ít bảng DB hơn
- demo nhanh hơn

### 8.2 Chưa có saga đầy đủ hoặc refund thực sự

Hiện tại bài demo tập trung vào:

- nhận đơn
- giữ hàng
- thanh toán mô phỏng
- xác nhận đơn
- gửi thông báo

Các phần như refund, retry nhiều tầng, dead-letter queue, idempotency production-grade vẫn chưa phải trọng tâm của bản này.

### 8.3 Analytics chủ yếu phục vụ observability demo

`analytics-service` đang consume event để tổng hợp số liệu và expose metric, chưa phải data pipeline lớn hay BI hoàn chỉnh.

## 9. Cách nói gọn khi thuyết trình

Có thể dùng đoạn sau:

> Trong hệ thống này, request tạo đơn không gọi đồng bộ qua toàn bộ inventory, payment, notification và analytics. Thay vào đó, `order-service` ghi nhận đơn rồi phát `order.created` lên Kafka. Các service downstream tự consume event và xử lý độc lập. Nhờ vậy hệ thống hấp thụ burst traffic tốt hơn, cô lập lỗi tốt hơn, và toàn bộ quá trình của một đơn hàng có thể quan sát rõ bằng topic, lag, trace và timeline.

## 10. Kết luận

Phần “event-driven” của repo này không nằm ở một file duy nhất, mà nằm ở cả chuỗi sau:

1. có Kafka làm backbone
2. có topic contract dùng chung
3. `order-service` publish fact nghiệp vụ thay vì gọi sync chain
4. mỗi service downstream subscribe event của riêng mình
5. `order-service` hợp nhất kết quả downstream thành trạng thái cuối
6. observability đọc được câu chuyện đó qua metrics, trace và timeline

Đó chính là giá trị lớn nhất của kiến trúc event-driven trong bài demo flash sale này.
