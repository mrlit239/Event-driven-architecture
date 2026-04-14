# Phân Tích Sâu Về Event-Driven Architecture

## 1. Event-Driven Architecture là gì?

Event-Driven Architecture (EDA) là phong cách kiến trúc trong đó các thành phần giao tiếp với nhau thông qua `event`. Event là một sự thật đã xảy ra trong quá khứ, thường được đặt tên ở thì quá khứ như `OrderCreated`, `PaymentAuthorized`, `ShipmentCreated`.

Điểm cốt lõi của EDA không nằm ở message broker, mà nằm ở cách hệ thống phản ứng với thay đổi trạng thái:

- Một service phát ra sự kiện khi trạng thái nghiệp vụ thay đổi.
- Các service khác lắng nghe và tự quyết định có phản ứng hay không.
- Producer không cần biết ai sẽ consume event đó.

Vì vậy, EDA làm giảm coupling theo thời gian chạy. Producer chỉ cam kết một `event contract`, không cần gọi trực tiếp từng downstream service.

## 2. Cấu trúc cốt lõi của EDA

Một hệ EDA thực tế thường có 6 khối chính:

### 2.1 Producer

Producer là thành phần tạo ra event. Nó thường là một service domain như:

- `OrderService` phát `OrderCreated`
- `PaymentService` phát `PaymentAuthorized`
- `InventoryService` phát `InventoryReserved`

Producer cần chịu trách nhiệm:

- phát đúng event semantic
- đảm bảo event chỉ được phát sau khi business state đã commit
- gắn metadata như `event_id`, `correlation_id`, `causation_id`, timestamp, version

### 2.2 Event Broker / Event Router

Đây là lớp trung gian nhận event và phân phối cho consumer. Một số lựa chọn phổ biến:

- Kafka: mạnh về event streaming, throughput lớn, replay
- RabbitMQ: mạnh về queue và routing
- Pulsar: phù hợp khi cần multi-tenant và tiered storage
- NATS: nhẹ, latency thấp
- SQS/SNS: managed service, tối ưu cho cloud architecture

Broker giải quyết:

- fan-out event đến nhiều consumer
- retry, dead-letter
- partitioning
- ordering trong từng partition hoặc từng queue
- retention và replay nếu công nghệ hỗ trợ

### 2.3 Consumer

Consumer là thành phần xử lý event. Consumer có thể:

- cập nhật read model
- kích hoạt workflow tiếp theo
- gọi hệ thống ngoài
- gửi email / notification
- tính toán analytics

Một điểm quan trọng: consumer phải giả định rằng message có thể được giao lại nhiều lần. Vì vậy, consumer nên `idempotent`.

### 2.4 Event Contract / Schema

EDA thất bại rất nhanh nếu event không có schema rõ ràng. Contract tốt cần có:

- tên event rõ nghĩa nghiệp vụ
- schema version
- metadata tracing
- business key để partition và idempotency
- payload đủ dùng cho downstream

Các chiến lược payload phổ biến:

- `Event notification`: chỉ báo "đã có gì đó xảy ra", payload ít
- `Event-carried state transfer`: mang đủ dữ liệu để consumer không cần gọi ngược
- `Domain event + integration event`: event nội bộ khác event chia sẻ ra ngoài biên domain

### 2.5 Storage / Event Log

Không phải mọi EDA đều là Event Sourcing, nhưng hầu hết đều cần lưu lịch sử event, ít nhất để:

- audit
- replay
- debug incident
- xây dựng read model

### 2.6 Observability và Governance

EDA khó debug hơn request/response vì call chain không còn tuyến tính. Bắt buộc phải có:

- correlation ID
- distributed tracing
- metrics theo topic, lag, retry, dead letter
- schema registry hoặc quy trình quản trị schema

## 3. Luồng dữ liệu điển hình

Ví dụ thương mại điện tử:

1. `OrderService` nhận lệnh tạo đơn.
2. Service commit dữ liệu đơn hàng.
3. Sau khi commit, service phát `OrderCreated`.
4. `PaymentService` nhận event và xử lý thanh toán.
5. Nếu thành công, phát `PaymentAuthorized`.
6. `InventoryService` nhận event, giữ hàng và phát `InventoryReserved`.
7. `ShippingService` tạo vận đơn và phát `ShipmentCreated`.
8. `NotificationService` gửi mail/SMS cho khách.

Điểm cần nhấn mạnh:

- Không service nào cần biết toàn bộ pipeline.
- Workflow được hình thành từ chuỗi event nối nhau.
- Mỗi service chỉ cần biết event đầu vào và event đầu ra của mình.

## 4. EDA khác gì request/response truyền thống?

| Tiêu chí | Request/Response đồng bộ | Event-Driven Architecture |
| --- | --- | --- |
| Coupling | Producer biết rõ downstream | Producer không cần biết ai consume |
| Latency | Tức thời, caller chờ kết quả | Bất đồng bộ, thường eventual consistency |
| Failure propagation | Lỗi lan ngược trực tiếp | Có thể cô lập bằng queue/retry |
| Traceability | Dễ debug hơn | Khó hơn, cần tracing tốt |
| Scale | Scale theo call path | Scale độc lập từng consumer |
| Tích hợp | Mỗi tích hợp thêm là thêm dependency | Chỉ cần subscribe event phù hợp |

EDA không thay thế hoàn toàn sync API. Trong nhiều hệ thống, hai mô hình cùng tồn tại:

- sync API cho command/query trực tiếp
- async event cho integration và background workflow

## 5. Các pattern quan trọng trong EDA

### 5.1 Event Notification

Event chỉ báo một sự kiện đã xảy ra, ví dụ:

```json
{
  "event_name": "CustomerUpdated",
  "customer_id": "C123"
}
```

Ưu điểm:

- payload nhỏ
- contract đơn giản

Nhược điểm:

- consumer thường phải gọi ngược lại service nguồn để lấy dữ liệu
- tăng coupling runtime

### 5.2 Event-Carried State Transfer

Event mang đủ dữ liệu để consumer xử lý ngay:

```json
{
  "event_name": "OrderCreated",
  "order_id": "O1001",
  "customer_id": "C123",
  "total": 199.0,
  "items": [
    {"sku": "BOOK-EDA", "qty": 1}
  ]
}
```

Ưu điểm:

- giảm call-back sang producer
- downstream xử lý nhanh và độc lập hơn

Nhược điểm:

- payload lớn hơn
- cần quản trị schema chặt hơn

### 5.3 Event Sourcing

State của aggregate được xây dựng bằng cách replay chuỗi event, thay vì chỉ lưu snapshot cuối cùng.

Phù hợp khi:

- cần audit mạnh
- cần replay / temporal query
- domain có giá trị cao về lịch sử

Không nên áp dụng chỉ vì "hiện đại". Event Sourcing làm tăng đáng kể độ khó thiết kế và vận hành.

### 5.4 CQRS

Tách mô hình ghi (`command side`) và mô hình đọc (`query side`). Trong EDA, read model thường được cập nhật bằng event.

Ví dụ:

- command side: tạo đơn, hủy đơn
- query side: dashboard trạng thái đơn hàng, báo cáo giao hàng

### 5.5 Saga

Saga là cách quản lý transaction phân tán bằng chuỗi bước local transaction + compensating action.

Hai kiểu phổ biến:

- `Choreography`: service tự phản ứng theo event
- `Orchestration`: có một saga orchestrator điều phối các bước

Choreography:

- đơn giản ở giai đoạn đầu
- dễ bị lan logic nếu flow dài

Orchestration:

- dễ nhìn workflow hơn
- tạo thêm dependency vào orchestrator

### 5.6 Transactional Outbox

Đây là pattern gần như bắt buộc khi producer vừa phải commit database vừa phải publish event.

Nếu không có outbox, có thể xảy ra:

- database commit thành công nhưng publish event thất bại
- hoặc event đã publish nhưng transaction DB rollback

Outbox giải quyết bằng cách:

- ghi business data và outbox record trong cùng transaction
- một process riêng đọc outbox và publish ra broker

## 6. Lợi ích thực tế của EDA

### 6.1 Giảm coupling giữa các service

`OrderService` không cần biết hiện có 2 hay 12 consumer đang nghe `OrderCreated`. Điều này giúp mở rộng tích hợp mà không phải sửa service nguồn.

### 6.2 Scale độc lập

Nếu `NotificationService` tải cao, chỉ cần scale consumer đó, không buộc scale toàn bộ chuỗi.

### 6.3 Tăng khả năng phản ứng thời gian thực

Rất phù hợp cho:

- fraud detection
- recommendation
- observability pipeline
- user activity tracking
- workflow logistics

### 6.4 Tăng khả năng audit và replay

Khi event được lưu giữ tốt, ta có thể:

- dựng lại timeline incident
- replay để build lại read model
- phân tích hành vi nghiệp vụ sau này

## 7. Trade-off và rủi ro

### 7.1 Eventual Consistency

EDA hiếm khi cho strong consistency xuyên nhiều service. Sau `OrderCreated`, chưa chắc UI lập tức thấy `ShipmentCreated`. Người dùng và product team phải chấp nhận độ trễ này.

### 7.2 Duplicate Delivery

Nhiều broker bảo đảm `at-least-once delivery`, tức là consumer có thể nhận lại cùng một event. Không thiết kế idempotency thì rất dễ:

- trừ kho hai lần
- gửi mail hai lần
- tạo shipment trùng

### 7.3 Ordering

Không phải hệ nào cũng bảo đảm order toàn cục. Thường chỉ có order trong từng partition hoặc cùng business key. Nếu chọn sai partition key, consumer có thể thấy sequence sai.

### 7.4 Debug khó hơn

Một lỗi nghiệp vụ có thể đi qua 5 service và 3 topic khác nhau. Nếu thiếu `correlation_id`, việc điều tra gần như mù.

### 7.5 Schema Evolution

Đổi payload mà không có versioning hoặc compatibility policy sẽ làm gãy downstream.

## 8. Checklist thiết kế production

### 8.1 Đặt tên event

- dùng thì quá khứ: `OrderCreated`
- không dùng tên kỹ thuật kiểu `DoPayment`
- event phải mô tả fact, không mô tả command

### 8.2 Thiết kế metadata chuẩn

Nên có:

- `event_id`
- `event_type`
- `occurred_at`
- `correlation_id`
- `causation_id`
- `schema_version`
- `aggregate_id` hoặc business key

### 8.3 Thiết kế idempotency

Consumer phải lưu dấu:

- event_id đã xử lý
- hoặc business key + trạng thái

### 8.4 Retry và Dead Letter Queue

- retry cho lỗi tạm thời
- dead letter cho lỗi không phục hồi
- phải có playbook xử lý dead letter

### 8.5 Chọn partition key đúng

Ví dụ với đơn hàng, nên partition theo `order_id` nếu muốn các event của cùng đơn được xử lý theo đúng thứ tự tương đối.

### 8.6 Theo dõi độ trễ

Không chỉ đo error rate. Cần đo:

- consumer lag
- time từ event A đến event B
- số lần retry
- dead letter rate

## 9. Anti-pattern thường gặp

### 9.1 Dùng event như RPC trá hình

Ví dụ phát event rồi vẫn chờ phản hồi ngay để trả về client. Đây là thiết kế nửa vời, vừa mang độ phức tạp async vừa không tận dụng lợi ích async.

### 9.2 Event quá nghèo dữ liệu

Nếu mọi consumer đều phải gọi ngược lại producer, hệ thống quay về coupling như cũ.

### 9.3 Phát quá nhiều event hạt mịn

Event quá chi tiết làm topic bùng nổ, tracing khó, business semantics mờ nhạt.

### 9.4 Không có ownership schema

Nếu ai cũng sửa event tùy ý, chỉ cần một đổi nhỏ là nhiều consumer chết dây chuyền.

### 9.5 Không có chiến lược replay

Nếu read model bị lỗi hoặc consumer bug, không biết replay từ đâu, giữ bao lâu, replay thế nào thì vận hành sẽ rất đau.

## 10. Khi nào nên dùng EDA?

EDA phù hợp khi:

- có nhiều bounded context cần phản ứng theo cùng một business event
- cần tích hợp nhiều hệ thống
- workload bất đồng bộ, bursty, cần scale độc lập
- cần audit hoặc lịch sử mạnh
- chấp nhận eventual consistency

## 11. Khi nào không nên lạm dụng EDA?

Không nên dùng EDA làm kiến trúc mặc định cho mọi thứ nếu:

- hệ thống còn nhỏ, luồng đơn giản
- đội ngũ chưa có kinh nghiệm vận hành message broker
- bài toán cần transaction đồng bộ, strong consistency cao
- domain chủ yếu CRUD, không có nhu cầu integration phức tạp

## 12. Công nghệ nào phù hợp?

### Kafka / Redpanda

Phù hợp khi:

- throughput lớn
- cần replay
- cần retention dài
- cần analytics / stream processing

### RabbitMQ

Phù hợp khi:

- queue-based workflow
- routing linh hoạt
- background jobs hoặc integration vừa và nhỏ

### SNS/SQS, EventBridge

Phù hợp khi:

- chạy trên AWS
- muốn giảm gánh nặng vận hành
- ưu tiên managed service

### NATS

Phù hợp khi:

- latency thấp
- hệ thống microservice nhẹ
- yêu cầu hạ tầng đơn giản

## 13. Demo đi kèm trong thư mục này minh họa gì?

Demo `demo/eda_demo.py` minh họa các điểm cốt lõi:

- publish/subscribe nhiều consumer
- retry khi `PaymentService` lỗi tạm thời
- idempotency ở từng service
- event-carried state transfer
- eventual consistency qua read model
- hai outcome khác nhau: đơn thành công và đơn bị hủy do thiếu hàng

Demo này cố ý dùng in-memory event bus để dễ trình bày. Trong production, bus thật sẽ là Kafka, RabbitMQ, Pulsar, NATS hoặc dịch vụ cloud tương đương.

## 14. Kết luận

EDA là kiến trúc rất mạnh khi hệ thống cần tính phản ứng, mở rộng và tích hợp cao. Nhưng giá trị của nó chỉ xuất hiện khi đội ngũ thiết kế tốt:

- semantic event
- schema governance
- idempotency
- observability
- retry / dead-letter
- outbox

Nếu không có các yếu tố đó, EDA rất dễ biến thành distributed monolith khó debug hơn monolith cũ.
