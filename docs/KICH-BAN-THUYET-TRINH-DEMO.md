# KỊCH BẢN THUYẾT TRÌNH DEMO HỆ THỐNG FLASH SALE EVENT-DRIVEN

Dùng cho phần demo 5-10 phút trong bài tập lớn thạc sĩ.

## 1. Mục tiêu phần thuyết trình

- Chứng minh kiến trúc event-driven với Kafka phù hợp hơn kiến trúc gọi đồng bộ trong bài toán flash sale.
- Cho thấy hệ thống vẫn tiếp nhận đơn khi traffic tăng mạnh hoặc khi một service bị chậm hoặc lỗi.
- Cho thấy toàn bộ quá trình xử lý đơn có thể quan sát được qua UI, Kafka UI, Grafana và Jaeger.

## 2. Câu mở đầu gợi ý

> Trong bài toán flash sale, vấn đề khó nhất không chỉ là tạo đơn hàng, mà là làm sao hệ thống vẫn nhận đơn ổn định khi có lượng truy cập tăng đột biến, đồng thời một service phụ bị chậm hoặc bị lỗi cũng không làm sập toàn bộ luồng xử lý. Nhóm em xây dựng một MVP e-commerce flash sale tối giản để minh họa điều đó bằng kiến trúc event-driven với Kafka.

## 3. Giới thiệu nhanh kiến trúc

> Hệ thống của nhóm em gồm một storefront để người dùng bấm mua, một admin CMS để điều khiển kịch bản demo, năm service nghiệp vụ gồm order, inventory, payment, notification, analytics, một PostgreSQL để lưu dữ liệu, và Kafka 3 node KRaft làm event backbone. Ngoài ra còn có Grafana, Prometheus, Jaeger, Kafka UI và Portainer để quan sát hệ thống trong lúc demo.

> Ý tưởng chính là request tạo đơn không gọi đồng bộ xuyên suốt qua mọi service. Order service chỉ ghi nhận đơn ở trạng thái pending rồi phát event order.created lên Kafka. Các service downstream sẽ consume event và xử lý độc lập.

## 4. Giải thích ngắn vì sao event-driven tốt hơn sync chain

> Nếu dùng kiến trúc đồng bộ, request checkout sẽ phải đi lần lượt qua inventory, payment, notification và analytics trước khi trả response cho người dùng. Khi đó độ trễ của người dùng sẽ bằng tổng độ trễ của cả chuỗi, và chỉ cần một service chậm thì toàn bộ request cũng chậm theo.

> Với kiến trúc event-driven trong demo này, order service chỉ cần lưu order và phát event order.created. Kafka sẽ hấp thụ burst traffic thành backlog, còn các consumer downstream xử lý dần theo tốc độ mà chúng chịu được. Nói cách khác, hệ thống chuyển việc chờ đợi từ phía người dùng sang hàng đợi nội bộ của hệ thống.

> Điểm khác biệt quan trọng là trong sync chain, burst traffic thường biến thành timeout ở lớp HTTP. Còn trong event-driven, burst traffic biến thành consumer lag có thể quan sát và xử lý dần. Đó là lý do kiến trúc này phù hợp hơn với flash sale trong bài demo.

## 5. Script thuyết trình theo timeline

### 5.1 Phần mở đầu, khoảng 1 phút

> Đầu tiên, em xin giới thiệu mục tiêu của demo. Nhóm em muốn chứng minh ba ý chính. Thứ nhất, event-driven với Kafka hấp thụ traffic tăng đột biến tốt hơn gọi đồng bộ. Thứ hai, một service chậm hoặc lỗi không làm sập toàn bộ luồng đặt hàng. Thứ ba, toàn bộ quá trình xử lý đơn hàng có thể quan sát được rất rõ trong lúc demo.

> Đây là bản MVP nên nhóm em ưu tiên dễ hiểu, dễ chạy bằng Docker, dễ chia việc trong nhóm, và đủ trực quan để demo trong khoảng 5 đến 10 phút.

### 5.2 Trình bày màn hình tổng quan, khoảng 1 phút

> Ở đây em đang mở đồng thời Storefront, Admin CMS, Kafka UI, Grafana và Jaeger. Storefront dùng để bấm mua hàng. Admin CMS dùng để bật scenario và xem đơn realtime. Kafka UI cho thấy các topic và consumer lag. Grafana cho thấy số liệu hệ thống. Jaeger cho thấy trace của một đơn hàng đi qua nhiều service.

> Portainer được dùng như công cụ vận hành để kiểm tra container hoặc dừng một service khi cần minh họa lỗi.

### 5.3 Kịch bản 1: Normal flow, khoảng 1-2 phút

1. Từ Storefront, bấm mua một sản phẩm còn hàng.
2. Chuyển sang khung timeline của đơn trong Storefront hoặc Admin CMS.
3. Giải thích khi timeline chạy.

> Ở bước này, order service nhận request, lưu order ở trạng thái pending và phát event order.created lên Kafka. Sau đó inventory service consume event này để giữ tồn kho. Nếu giữ tồn kho thành công thì payment service mới tiếp tục thanh toán. Khi cả inventory và payment đều thành công, order service cập nhật đơn sang confirmed và phát event order.confirmed. Sau đó notification service gửi thông báo mô phỏng và analytics service ghi nhận số liệu.

> Điểm em muốn nhấn mạnh là người dùng không phải chờ toàn bộ chuỗi service chạy xong rồi mới nhận được phản hồi ban đầu. Hệ thống chấp nhận đơn trước, rồi downstream xử lý tiếp qua Kafka.

4. Mở Jaeger.

> Trong Jaeger, mình thấy rõ trace của một đơn đi qua order service, Kafka publish, inventory consume, payment consume, order confirm và notification. Điều này giúp minh họa rất trực quan kiến trúc event-driven.

### 5.4 Kịch bản 2: Spike traffic, khoảng 2 phút

1. Trong Admin CMS, chạy kịch bản Spike.
2. Chuyển sang Grafana và Kafka UI.

> Trong kịch bản này, em mô phỏng một lượng request tăng đột biến giống bối cảnh flash sale. Lúc này request vào order service tăng nhanh, nhưng thay vì gọi đồng bộ xuyên qua toàn bộ inventory, payment và notification, order service chỉ cần ghi order và phát event vào Kafka.

> Trên Kafka UI, mình có thể thấy message ở các topic tăng nhanh và consumer lag tăng lên. Lag tăng ở đây không đồng nghĩa hệ thống sập. Nó cho thấy Kafka đang đóng vai trò bộ đệm để hấp thụ burst traffic. Sau đó các consumer sẽ xử lý dần cho đến khi lag giảm về mức thấp hoặc về 0.

> Nếu cùng bài toán này được triển khai bằng sync chain, lượng request tăng đột biến sẽ giữ rất nhiều HTTP request sống cùng lúc, khiến timeout xuất hiện sớm hơn và dễ lan ra toàn hệ thống.

### 5.5 Kịch bản 3: Payment slow, khoảng 1-2 phút

1. Trong Admin CMS, bật scenario Payment slow.
2. Tạo thêm một vài đơn mới.

> Ở kịch bản này, payment service bị làm chậm giả lập khoảng 3 giây. Em muốn chứng minh rằng khi một service downstream bị chậm, hệ thống vẫn tiếp tục nhận đơn mới. Các order mới vẫn được tạo, Kafka vẫn nhận event, chỉ có phần xử lý phía sau bị chậm lại và lag tăng lên.

> Nói cách khác, service chậm không lập tức biến thành lỗi ở request người dùng. Đây là khác biệt rất quan trọng giữa event-driven và sync chain.

### 5.6 Kịch bản 4: Notification down, khoảng 1 phút

1. Trong Admin CMS, bật Notification down hoặc dừng notification-service bằng Portainer.
2. Tạo thêm một đơn mới.

> Ở kịch bản này, notification service bị lỗi, nhưng đơn hàng vẫn có thể confirmed nếu tồn kho và thanh toán thành công. Điều đó chứng minh notification là service phụ, và lỗi của nó không làm hỏng nghiệp vụ lõi là nhận đơn, giữ hàng và xác nhận đơn.

> Nếu thiết kế theo sync chain và notification nằm trong cùng request path, thì lỗi ở service này có thể làm fail luôn checkout request. Trong event-driven, lỗi được cô lập tốt hơn.

## 6. Cách giải thích trường hợp inventory.rejected

> Nếu trong lúc demo xuất hiện inventory.rejected, điều đó có nghĩa là đơn hàng không giành được slot tồn kho. Đây không phải lỗi Kafka, mà là kết quả nghiệp vụ đúng trong bối cảnh flash sale. Với phiên bản hiện tại, payment chỉ chạy sau khi inventory đã reserved, nên nếu hết hàng thì timeline sẽ dừng ở inventory.rejected rồi order.cancelled, không còn tình huống thanh toán xong rồi mới phát hiện hết hàng.

## 7. Câu kết luận gợi ý

> Từ demo này, nhóm em rút ra rằng trong bài toán flash sale, event-driven với Kafka phù hợp hơn kiến trúc gọi đồng bộ vì nó tách việc tiếp nhận đơn khỏi các xử lý downstream, hấp thụ burst traffic tốt hơn, cô lập lỗi tốt hơn và quan sát được rõ hơn. Người dùng không phải chờ toàn bộ chuỗi service hoàn tất, còn hệ thống có thể xử lý dần thông qua hàng đợi và consumer.

> Nói ngắn gọn, sync chain biến tải tăng đột biến thành timeout ở phía người dùng, còn event-driven biến tải tăng đột biến thành backlog có thể quan sát và xử lý dần. Đó là lý do kiến trúc này hợp với flash sale trong phạm vi bài demo của nhóm em.

## 8. Câu trả lời ngắn nếu giảng viên hỏi thêm

- Hỏi: Event-driven có làm hệ thống nhanh hơn không?
> Trả lời: Không nhất thiết nhanh hơn về tổng thời gian hoàn thành toàn bộ nghiệp vụ, nhưng nhanh hơn ở thời gian chấp nhận request và ổn định hơn khi có burst traffic.

- Hỏi: Vậy cuối cùng vẫn phải chờ payment và notification, khác gì sync chain?
> Trả lời: Khác ở chỗ người dùng không phải chờ trong vòng đời của request HTTP. Hệ thống chờ nội bộ qua queue, không ép toàn bộ downstream phải xong trước khi trả phản hồi ban đầu.

- Hỏi: Demo này đã thuần event-driven chưa?
> Trả lời: Đây là MVP nên phần phối hợp giữa các service là event-driven qua Kafka, nhưng trạng thái đơn vẫn được ghi tập trung về order service qua các API nội bộ để code dễ hiểu và dễ demo hơn.

## 9. Checklist trước khi demo

- Mở sẵn các URL: Storefront, Admin CMS, Kafka UI, Grafana, Jaeger, Portainer.
- Đảm bảo đang ở mode normal trước khi bắt đầu.
- Nếu dữ liệu cũ quá nhiều, chạy script reset demo để dọn trạng thái trước khi thuyết trình.
- Chọn sản phẩm còn hàng khi demo normal flow.
- Trong phần spike, ưu tiên mức tải phù hợp với máy hiện tại để dashboard và lag hiển thị đẹp.

## 11. Bản đồ màn hình Admin CMS mới (để nói đúng trọng tâm)

Khi demo với giao diện Admin CMS mới, nên bám đúng thứ tự quan sát này:

1. **Khối “Bảng theo dõi luồng event”**

   - Hiển thị 5 stage cốt lõi của core flow:
     - `order.created`
     - `inventory.reserved`
     - `payment.succeeded`
     - `order.confirmed`
     - `notification.sent`
   - Mỗi stage có bộ đếm event đã đi qua, giúp giải thích trực quan “đơn đang ở bước nào”.
   - Nếu có event mới, giao diện highlight stage vừa xảy ra để người nghe theo kịp mạch.

2. **Khối “Kịch bản demo”**

   - Nút được đánh số đúng thứ tự thuyết trình:
     - `1) Bình thường`
     - `2) Spike`
     - `3) Payment slow`
     - `4) Notification down`
   - Có trạng thái active để tránh nhầm mode khi đang nói.

3. **Khối “Thiết lập Spike” + “Trạng thái Spike Job”**

   - Cho phép chỉnh `ratePerSecond`, `durationSeconds`, `batchIntervalMs`, `quantity` ngay trên UI.
   - Khi chạy spike, theo dõi:
     - job đang `RUNNING` hay đã `COMPLETED`
     - số đơn accepted/failed
     - thời điểm bắt đầu/kết thúc

4. **Khối “Đơn hàng realtime” + “Timeline đơn đang chọn”**

   - Danh sách đơn có mô tả trạng thái chờ theo ngữ nghĩa nghiệp vụ:
     - chờ inventory
     - đã giữ hàng, chờ payment
     - đã có inventory + payment, chờ chốt đơn
   - Timeline hiển thị đúng câu chuyện event cho từng đơn để nối với phần lý thuyết.

5. **Khối “Dịch vụ”**

   - Dùng để xác nhận service nào đang healthy và đang ở mode nào (`normal`, `payment-slow`, `notification-down`).
   - Rất hữu ích khi chuyển giữa các kịch bản để tránh bị hỏi “đã bật mode chưa?”.

## 12. Script nói ngắn theo từng khối UI

Có thể dùng nhanh 4 câu sau khi mở Admin CMS:

1. "Bên trái là flow event 5 bước từ `order.created` tới `notification.sent`, mỗi bước có counter realtime."
2. "Ở giữa là nút bật kịch bản theo đúng thứ tự demo: bình thường, spike, payment chậm, notification lỗi."
3. "Bên dưới là bảng đơn realtime và timeline từng đơn để thấy đơn đang kẹt ở đâu trong luồng."
4. "Khối service health bên phải giúp kiểm tra mode của từng service để chắc chắn demo đúng trạng thái."

## 13. Câu chốt một dòng

> Trong flash sale, event-driven giúp hệ thống nhận đơn ổn định hơn dưới tải cao, cô lập lỗi tốt hơn khi service phụ gặp vấn đề, và quan sát được toàn bộ luồng xử lý rõ hơn so với kiến trúc gọi đồng bộ.
