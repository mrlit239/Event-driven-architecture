const scenarios = {
  normal: {
    label: "Kịch bản bình thường",
    badge: "NORMAL",
    summary:
      "Mô phỏng luồng cơ bản của một đơn flash sale còn hàng: order được nhận nhanh, sau đó inventory, payment, notification và analytics xử lý dần thông qua Kafka.",
    intro:
      "Đây là kịch bản dễ nhất để giải thích EDA: một đơn hàng đi qua các bước order.created, inventory.reserved, payment.succeeded, order.confirmed và notification.sent.",
    defaultStatus: "Chờ chạy",
    orderTitle: "FS-1001",
    steps: [
      {
        title: "Người dùng bấm Mua ngay trên storefront",
        summary: "Request đi vào hệ thống flash sale ở thời điểm cao tải.",
        insight:
          "Điều quan trọng ở đây là storefront không cần tự gọi lần lượt sang inventory, payment và notification.",
        talkTrack:
          "Tôi bắt đầu từ storefront để mọi người thấy đây vẫn là hành động mua hàng rất bình thường, nhưng cách hệ thống xử lý phía sau sẽ khác sync chain.",
        eventName: "HTTP request",
        eventMeta: "Storefront -> order-service",
        liveBadge: "Bắt đầu nhận đơn",
        activeNodes: ["storefront", "order"],
        activeConnectors: ["storefront-order"],
        queue: ["Request vào order-service"],
        concepts: ["Người dùng chưa phải chờ toàn bộ nghiệp vụ", "Điểm bắt đầu của request"],
        payload: {
          user_action: "BUY_NOW",
          product_id: "SKU-FLASH-001",
          quantity: 1,
          user_id: "user-01",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đã gửi yêu cầu mua hàng", note: "Mới chỉ bắt đầu request, chưa cần có kết quả cuối cùng ngay." },
          { label: "Kafka đang thấy gì", value: "Chưa có event", note: "Kafka chưa tham gia cho đến khi order-service ghi nhận đơn." },
          { label: "Lag hiện tại", value: "0", note: "Chưa có backlog vì hệ thống vừa bắt đầu xử lý." },
          { label: "Điều được chứng minh", value: "Bắt đầu từ HTTP request", note: "EDA không thay storefront, nó thay cách xử lý phía sau request." },
        ],
        orderState: { status: "Đang nhận request", tone: "info", timeline: ["BUY_NOW"] },
      },
      {
        title: "order-service tạo đơn PENDING và lưu vào PostgreSQL",
        summary: "Service đầu vào chỉ làm phần việc ngắn nhất: ghi nhận order ban đầu.",
        insight:
          "Đây là lý do EDA hợp với flash sale. Service đầu vào không cố hoàn tất mọi nghiệp vụ trong cùng request.",
        talkTrack:
          "Ở bước này order-service mới chỉ nhận đơn, lưu trạng thái PENDING rồi chuẩn bị phát event. Người dùng chưa phải chờ inventory hay payment xong.",
        eventName: "order.created chuẩn bị phát",
        eventMeta: "order-service -> PostgreSQL",
        liveBadge: "Đã nhận đơn",
        activeNodes: ["order", "postgres"],
        activeConnectors: ["order-postgres"],
        queue: ["Order PENDING đã lưu"],
        concepts: ["Nhận đơn trước", "Ghi nhận trạng thái ban đầu"],
        payload: {
          order_id: "FS-1001",
          status: "PENDING",
          product_id: "SKU-FLASH-001",
          quantity: 1,
          sale_price: 99000,
          created_at: "2026-04-14T15:00:01+07:00",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn đã được ghi nhận", note: "Hệ thống đã có thể chuẩn bị trả phản hồi sớm thay vì chờ hết cả chuỗi." },
          { label: "Kafka đang thấy gì", value: "Sắp nhận order.created", note: "Event tiếp theo sẽ đưa phần việc nặng xuống Kafka." },
          { label: "Lag hiện tại", value: "0", note: "Chưa có backlog đáng kể." },
          { label: "Điều được chứng minh", value: "Tách nhận đơn khỏi xử lý toàn bộ nghiệp vụ", note: "Đây là điểm khác với sync chain." },
        ],
        orderState: { status: "PENDING", tone: "info", timeline: ["BUY_NOW", "ORDER_PENDING"] },
      },
      {
        title: "order-service phát event order.created lên Kafka",
        summary: "Từ đây, phần chờ được chuyển vào nội bộ hệ thống thay vì giữ người dùng trên HTTP.",
        insight:
          "Khác biệt lớn nhất không phải là công việc biến mất, mà là vị trí và cách hệ thống phải chờ.",
        talkTrack:
          "Đây là khoảnh khắc rất quan trọng trong bài nói: sync chain bắt người dùng chờ trên HTTP, còn event-driven chuyển phần chờ vào backlog nội bộ trên Kafka.",
        eventName: "order.created",
        eventMeta: "Publisher: order-service · Backbone: Kafka",
        liveBadge: "Kafka đã nhận event",
        activeNodes: ["order", "kafka"],
        activeConnectors: ["order-kafka"],
        queue: ["Topic: order.created"],
        concepts: ["Kafka là backbone", "Chuyển áp lực vào backlog nội bộ"],
        payload: {
          event: "order.created",
          orderId: "FS-1001",
          productId: "SKU-FLASH-001",
          quantity: 1,
          salePrice: 99000,
          createdAt: "2026-04-14T15:00:01+07:00",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Có thể nhận phản hồi sớm", note: "Người dùng không cần chờ toàn bộ inventory và payment hoàn tất." },
          { label: "Kafka đang thấy gì", value: "Đã có order.created", note: "Kafka bắt đầu đóng vai trò bộ đệm và nơi trung gian." },
          { label: "Lag hiện tại", value: "1 message", note: "Backlog nhỏ xuất hiện là điều bình thường." },
          { label: "Điều được chứng minh", value: "Tải tăng có nơi để hấp thụ", note: "Kafka biến áp lực thành backlog có thể quan sát." },
        ],
        orderState: { status: "PENDING", tone: "info", timeline: ["BUY_NOW", "ORDER_PENDING", "order.created"] },
      },
      {
        title: "inventory-service consume order.created và giữ tồn kho",
        summary: "Inventory xử lý độc lập ở phía sau, không nằm trong cùng request chain với storefront.",
        insight:
          "Đây là ví dụ rõ nhất cho việc consumer tự làm phần việc của mình khi nghe được event.",
        talkTrack:
          "inventory-service không bị storefront gọi trực tiếp. Nó chỉ cần lắng nghe order.created và xử lý theo hợp đồng event đã thống nhất.",
        eventName: "inventory.reserved",
        eventMeta: "Consumer: inventory-service",
        liveBadge: "Tồn kho xử lý độc lập",
        activeNodes: ["kafka", "inventory"],
        activeConnectors: ["kafka-inventory"],
        queue: ["order.created -> inventory-service", "inventory.reserved"],
        concepts: ["Consumer xử lý độc lập", "Không cần request chain cứng"],
        payload: {
          event: "inventory.reserved",
          orderId: "FS-1001",
          productId: "SKU-FLASH-001",
          quantity: 1,
          reservedAt: "2026-04-14T15:00:02+07:00",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn vẫn đang ở trạng thái chờ xử lý", note: "Người dùng không cần nhìn thấy từng bước nội bộ ngay lập tức." },
          { label: "Kafka đang thấy gì", value: "order.created đã được consume", note: "Tiếp tục có inventory.reserved cho bước downstream kế tiếp." },
          { label: "Lag hiện tại", value: "Thấp", note: "Consumer đang xử lý kịp tốc độ đầu vào." },
          { label: "Điều được chứng minh", value: "Tách phần giữ hàng ra khỏi HTTP request", note: "Hệ thống linh hoạt hơn khi tải tăng." },
        ],
        orderState: { status: "Đã giữ tồn kho", tone: "info", timeline: ["BUY_NOW", "ORDER_PENDING", "order.created", "inventory.reserved"] },
      },
      {
        title: "payment-service chỉ chạy sau khi đã giữ được hàng",
        summary: "Đây là điều chỉnh quan trọng trong demo để sát thực tế flash sale hơn.",
        insight:
          "Nếu tồn kho không giữ được thì hệ thống hủy sớm, không cần thanh toán rồi mới phát hiện hết hàng.",
        talkTrack:
          "Nhóm em cho payment-service chạy sau inventory.reserved để tránh làm việc thừa ở các đơn chắc chắn không thành công.",
        eventName: "payment.succeeded",
        eventMeta: "Consumer: payment-service",
        liveBadge: "Thanh toán xử lý sau inventory",
        activeNodes: ["kafka", "payment"],
        activeConnectors: ["kafka-payment"],
        queue: ["inventory.reserved -> payment-service", "payment.succeeded"],
        concepts: ["Luồng nghiệp vụ hợp lý hơn", "Giảm bước xử lý thừa"],
        payload: {
          event: "payment.succeeded",
          orderId: "FS-1001",
          amount: 99000,
          processedAt: "2026-04-14T15:00:03+07:00",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn đang tiến gần đến kết quả cuối", note: "Trạng thái có thể vẫn là PENDING trên UI, nhưng hệ thống đang xử lý phía sau." },
          { label: "Kafka đang thấy gì", value: "inventory.reserved -> payment.succeeded", note: "Các bước được nối với nhau bằng event." },
          { label: "Lag hiện tại", value: "Thấp", note: "Hệ thống xử lý kịp ở kịch bản bình thường." },
          { label: "Điều được chứng minh", value: "Không thanh toán cho đơn hết hàng", note: "Luồng sát thực tế flash sale hơn." },
        ],
        orderState: { status: "Đã thanh toán", tone: "info", timeline: ["BUY_NOW", "ORDER_PENDING", "order.created", "inventory.reserved", "payment.succeeded"] },
      },
      {
        title: "order-service tổng hợp kết quả để xác nhận đơn",
        summary: "Khi đã có kết quả từ inventory và payment, order-service có thể chuyển đơn sang CONFIRMED.",
        insight:
          "Đơn cuối cùng được xác nhận sau khi hệ thống đã xử lý dần qua nhiều event, không phải trong một lần gọi trực tiếp nối tiếp.",
        talkTrack:
          "Đây là chỗ để nhấn mạnh eventual consistency: trạng thái cuối cùng xuất hiện sau, chứ không có ngay khi người dùng vừa bấm mua.",
        eventName: "order.confirmed",
        eventMeta: "order-service tổng hợp trạng thái từ inventory + payment",
        liveBadge: "Đơn đã được xác nhận",
        activeNodes: ["kafka", "order"],
        activeConnectors: ["kafka-order"],
        queue: ["payment.succeeded -> order-service", "order.confirmed"],
        concepts: ["Eventual consistency", "Kết quả cuối đến sau"],
        payload: {
          event: "order.confirmed",
          orderId: "FS-1001",
          finalStatus: "CONFIRMED",
          confirmedAt: "2026-04-14T15:00:03+07:00",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn chuyển sang CONFIRMED", note: "Trạng thái cuối cùng xuất hiện sau khi các bước phía sau hoàn tất." },
          { label: "Kafka đang thấy gì", value: "order.confirmed được phát tiếp", note: "Notification và analytics có thể tiếp tục tiêu thụ event này." },
          { label: "Lag hiện tại", value: "Thấp", note: "Chuỗi xử lý gần như hoàn tất." },
          { label: "Điều được chứng minh", value: "Trạng thái cuối đến sau", note: "EDA không xóa bỏ công việc, mà cho phép nó hoàn tất dần." },
        ],
        orderState: {
          status: "CONFIRMED",
          tone: "success",
          timeline: ["BUY_NOW", "ORDER_PENDING", "order.created", "inventory.reserved", "payment.succeeded", "order.confirmed"],
        },
      },
      {
        title: "notification-service và analytics-service consume event cuối",
        summary: "Các service phụ tiếp tục chạy nhưng không còn làm chậm request gốc của người dùng.",
        insight:
          "Notification và analytics là các bước phụ rất phù hợp để xử lý bất đồng bộ qua event.",
        talkTrack:
          "Nếu các service như notification hay analytics chạy chậm, chúng không nên kéo chậm bước nhận đơn ban đầu của người dùng.",
        eventName: "notification.sent",
        eventMeta: "notification-service + analytics-service",
        liveBadge: "Hoàn tất toàn bộ luồng",
        activeNodes: ["kafka", "notification", "analytics"],
        activeConnectors: ["kafka-notification", "kafka-analytics"],
        queue: ["order.confirmed -> notification-service", "analytics consume nhiều event"],
        concepts: ["Service phụ xử lý sau", "Dễ mở rộng thêm consumer mới"],
        payload: {
          event: "notification.sent",
          orderId: "FS-1001",
          channel: "email",
          analyticsUpdated: true,
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn đã hoàn tất", note: "Người dùng không phải chờ notification và analytics ngay từ đầu." },
          { label: "Kafka đang thấy gì", value: "Luồng cơ bản đã xử lý xong", note: "Backlog gần như về 0." },
          { label: "Lag hiện tại", value: "0", note: "Hệ thống đã bắt kịp." },
          { label: "Điều được chứng minh", value: "Thêm service phụ không làm nặng request ban đầu", note: "Đây là một trong các lợi ích lớn nhất của EDA." },
        ],
        orderState: {
          status: "CONFIRMED",
          tone: "success",
          timeline: ["BUY_NOW", "ORDER_PENDING", "order.created", "inventory.reserved", "payment.succeeded", "order.confirmed", "notification.sent"],
        },
      },
    ],
  },
  spike: {
    label: "Kịch bản spike",
    badge: "SPIKE",
    summary:
      "Mô phỏng burst traffic để chứng minh Kafka biến tải tăng thành backlog có thể quan sát được, thay vì timeout lan thẳng ra phía người dùng.",
    intro:
      "Kịch bản này bám đúng phần lý thuyết flash sale: traffic tăng rất mạnh trong thời gian ngắn, nhưng hệ thống vẫn còn cách hấp thụ áp lực.",
    defaultStatus: "Đang chờ burst",
    orderTitle: "500 đơn trong 5 giây",
    steps: [
      {
        title: "Burst traffic đổ vào storefront",
        summary: "Trong vài giây, số request tăng đột biến giống đúng bối cảnh flash sale.",
        insight: "Flash sale khó ở chỗ traffic tăng đột ngột chứ không tăng đều theo thời gian.",
        talkTrack: "Tôi sẽ nhấn rằng flash sale không chỉ khó ở nghiệp vụ, mà khó ở tốc độ tăng tải trong khoảng thời gian rất ngắn.",
        eventName: "Burst traffic",
        eventMeta: "500 request / 5 giây",
        liveBadge: "Traffic tăng đột biến",
        activeNodes: ["storefront", "order"],
        activeConnectors: ["storefront-order"],
        queue: ["500 request đang vào order-service"],
        concepts: ["Flash sale có burst traffic", "Áp lực bắt đầu từ đầu vào"],
        payload: {
          requests_per_5s: 500,
          product: "SKU-FLASH-001",
          note: "burst traffic simulation",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Nhiều người cùng bấm mua", note: "Áp lực xuất hiện ngay từ lớp HTTP." },
          { label: "Kafka đang thấy gì", value: "Sắp nhận rất nhiều order.created", note: "Kafka chưa là nút cổ chai đầu tiên, nó là nơi hấp thụ phía sau." },
          { label: "Lag hiện tại", value: "0 → tăng", note: "Lag bắt đầu tăng khi producer đẩy event xuống nhanh hơn consumer xử lý." },
          { label: "Điều được chứng minh", value: "Flash sale không có traffic ổn định", note: "Hệ thống phải chịu được spike chứ không chỉ load đều." },
        ],
        orderState: { status: "500 request đang đến", tone: "warning", timeline: ["BURST_TRAFFIC"] },
      },
      {
        title: "order-service nhận đơn nhanh và phát hàng loạt order.created",
        summary: "Service đầu vào chỉ làm phần ngắn nhất rồi đẩy phần nặng xuống Kafka.",
        insight: "Đây là lợi ích quan trọng nhất trong bài toán flash sale: nhận đơn trước, xử lý dần phía sau.",
        talkTrack: "order-service không cố hoàn tất inventory và payment ngay. Nó tạo order PENDING rồi phát event xuống Kafka.",
        eventName: "order.created x N",
        eventMeta: "Nhiều event được đẩy vào topic",
        liveBadge: "Kafka bắt đầu đầy lên",
        activeNodes: ["order", "postgres", "kafka"],
        activeConnectors: ["order-postgres", "order-kafka"],
        queue: ["Topic order.created tăng nhanh", "Backlog bắt đầu hình thành"],
        concepts: ["Nhận đơn trước", "Kafka là bộ đệm"],
        payload: {
          topic: "order.created",
          produced_events: 500,
          order_status: "PENDING",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Hệ thống vẫn nhận đơn", note: "Không bắt người dùng chờ mọi bước phía sau hoàn tất." },
          { label: "Kafka đang thấy gì", value: "Backlog tăng mạnh", note: "Topic order.created tích tụ message." },
          { label: "Lag hiện tại", value: "Tăng rõ rệt", note: "Consumer lag tăng là biểu hiện dễ thấy trên Kafka UI hoặc Grafana." },
          { label: "Điều được chứng minh", value: "Tải tăng biến thành backlog", note: "Đây là điểm khác cốt lõi với sync chain." },
        ],
        orderState: { status: "Nhiều đơn đang PENDING", tone: "warning", timeline: ["BURST_TRAFFIC", "500 x order.created"] },
      },
      {
        title: "inventory và payment xử lý dần theo tốc độ chịu được",
        summary: "Consumer không cần xử lý hết ngay lập tức, chúng bắt kịp dần theo thời gian.",
        insight: "Kafka giúp biến burst traffic thành backlog có thể quan sát và xử lý dần.",
        talkTrack: "Nếu đây là sync chain, người dùng sẽ bị giữ trên HTTP. Ở đây lag tăng nhưng hệ thống vẫn còn cơ hội hấp thụ tải.",
        eventName: "consumer lag tăng",
        eventMeta: "inventory-service + payment-service xử lý dần",
        liveBadge: "Backlog đang được tiêu hóa",
        activeNodes: ["kafka", "inventory", "payment"],
        activeConnectors: ["kafka-inventory", "kafka-payment"],
        queue: ["inventory.reserved tăng dần", "payment.succeeded tăng dần"],
        concepts: ["Consumer xử lý theo sức chịu tải", "Lag tăng không đồng nghĩa hệ thống sập ngay"],
        payload: {
          consumer_group: ["inventory-service", "payment-service"],
          lag: "high",
          processing_mode: "catching_up",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Một phần đơn vẫn đang PENDING", note: "Trạng thái trung gian là chấp nhận được trong flash sale." },
          { label: "Kafka đang thấy gì", value: "Backlog còn cao nhưng được tiêu hóa dần", note: "Kafka đang làm đúng vai trò bộ đệm." },
          { label: "Lag hiện tại", value: "Cao", note: "Đây là lúc nên chỉ Kafka UI hoặc Grafana khi demo thật." },
          { label: "Điều được chứng minh", value: "Hệ thống chưa timeout hàng loạt", note: "Áp lực ở phía sau, không dội thẳng ra ngoài ngay." },
        ],
        orderState: { status: "Đang catch up", tone: "warning", timeline: ["BURST_TRAFFIC", "500 x order.created", "LAG_HIGH", "PROCESSING"] },
      },
      {
        title: "Backlog giảm dần khi consumer bắt kịp",
        summary: "Sau giai đoạn cao tải, lag giảm xuống và trạng thái đơn hàng dần ổn định.",
        insight: "Đây là hình ảnh trực quan của việc Kafka biến spike thành hàng chờ có thể giải quyết dần.",
        talkTrack: "Khi hệ thống xử lý xong, lag giảm xuống. Điều này dễ nhìn hơn nhiều so với việc chỉ thấy request timeout trong kiến trúc đồng bộ.",
        eventName: "lag giảm dần",
        eventMeta: "Kafka backlog được xử lý xong",
        liveBadge: "Hệ thống bắt kịp",
        activeNodes: ["kafka", "inventory", "payment", "analytics"],
        activeConnectors: ["kafka-inventory", "kafka-payment", "kafka-analytics"],
        queue: ["Backlog giảm", "Lag giảm", "Dashboard cập nhật số liệu"],
        concepts: ["Quan sát được backlog", "Hệ thống hồi phục sau spike"],
        payload: {
          backlog_state: "draining",
          lag_state: "decreasing",
          dashboards: ["Kafka UI", "Grafana"],
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Các đơn dần có kết quả cuối", note: "Trạng thái chuyển dần từ PENDING sang CONFIRMED hoặc CANCELLED." },
          { label: "Kafka đang thấy gì", value: "Backlog giảm", note: "Hàng chờ được giải quyết thay vì phình mãi." },
          { label: "Lag hiện tại", value: "Giảm dần", note: "Dấu hiệu hệ thống đang bắt kịp." },
          { label: "Điều được chứng minh", value: "Kafka hấp thụ burst traffic tốt hơn", note: "Đây là giá trị nổi bật nhất trong bài toán flash sale." },
        ],
        orderState: { status: "Lag giảm, đơn đang chốt dần", tone: "info", timeline: ["BURST_TRAFFIC", "500 x order.created", "LAG_HIGH", "PROCESSING", "LAG_DOWN"] },
      },
    ],
  },
  paymentSlow: {
    label: "Kịch bản payment slow",
    badge: "PAYMENT SLOW",
    summary:
      "Mô phỏng payment-service chậm để chứng minh một service chậm không làm chết toàn bộ hệ thống ngay lập tức.",
    intro:
      "Kịch bản này bám sát đúng phần lý thuyết: payment được làm chậm giả lập, lag tăng lên ở phía payment nhưng order-service vẫn còn nhận đơn.",
    defaultStatus: "Chờ thanh toán chậm",
    orderTitle: "FS-2008",
    steps: [
      {
        title: "order.created và inventory.reserved diễn ra bình thường",
        summary: "Đơn vẫn đi vào hệ thống như bình thường cho đến trước bước payment.",
        insight: "Một service chậm không có nghĩa là cả hệ thống đều chậm ngay từ đầu.",
        talkTrack: "Tôi cho thấy order-service và inventory-service vẫn hoạt động bình thường. Điểm nghẽn chỉ xuất hiện khi tới payment-service.",
        eventName: "inventory.reserved",
        eventMeta: "order-service + inventory-service",
        liveBadge: "Tiền đề vẫn bình thường",
        activeNodes: ["order", "postgres", "kafka", "inventory"],
        activeConnectors: ["order-postgres", "order-kafka", "kafka-inventory"],
        queue: ["order.created", "inventory.reserved"],
        concepts: ["Không phải chỗ nào cũng chậm", "Điểm nghẽn xuất hiện cục bộ"],
        payload: {
          orderId: "FS-2008",
          orderStatus: "PENDING",
          inventoryStatus: "RESERVED",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn đã được nhận", note: "Phản hồi đầu vào vẫn nhanh như bình thường." },
          { label: "Kafka đang thấy gì", value: "inventory.reserved đã xuất hiện", note: "Bước kế tiếp sẽ chuyển sang payment-service." },
          { label: "Lag hiện tại", value: "Thấp", note: "Trước khi payment chậm, hệ thống chưa có backlog đáng kể." },
          { label: "Điều được chứng minh", value: "Điểm nghẽn có thể cục bộ", note: "Không phải service nào cũng bị ảnh hưởng cùng lúc." },
        ],
        orderState: { status: "Đã giữ hàng", tone: "info", timeline: ["order.created", "inventory.reserved"] },
      },
      {
        title: "payment-service bị làm chậm giả lập",
        summary: "Order mới vẫn vào được hệ thống, nhưng phần payment ở phía sau chậm lại.",
        insight: "EDA giúp tách phần nhận request khỏi phần xử lý chậm phía sau.",
        talkTrack: "Nếu là sync chain, payment chậm sẽ lập tức kéo request user chậm theo. Ở đây payment chậm nhưng storefront vẫn còn nhận đơn.",
        eventName: "payment processing slow",
        eventMeta: "payment-service xử lý chậm",
        liveBadge: "Payment chậm",
        activeNodes: ["kafka", "payment"],
        warningNodes: ["payment"],
        activeConnectors: ["kafka-payment"],
        warningConnectors: ["kafka-payment"],
        queue: ["inventory.reserved đang chờ payment-service"],
        concepts: ["Service chậm không kéo chết tất cả ngay", "Backlog dồn ở payment"],
        payload: {
          consumer: "payment-service",
          simulated_delay_ms: 3000,
          affected_topic: "inventory.reserved",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn mới vẫn được nhận", note: "Request đầu vào không bị giữ trên HTTP quá lâu." },
          { label: "Kafka đang thấy gì", value: "Backlog dồn ở payment", note: "Topic hoặc consumer group liên quan đến payment bắt đầu tích tụ." },
          { label: "Lag hiện tại", value: "Tăng ở payment-service", note: "Đây là điểm nên chỉ trên Grafana hoặc Kafka UI trong demo thật." },
          { label: "Điều được chứng minh", value: "Một service chậm không kéo chết toàn bộ ngay", note: "Áp lực được cô lập rõ hơn." },
        ],
        orderState: { status: "PENDING lâu hơn", tone: "warning", timeline: ["order.created", "inventory.reserved", "WAITING_PAYMENT"] },
      },
      {
        title: "Backlog ở payment tăng nhưng hệ thống vẫn còn sống",
        summary: "Đơn chờ lâu hơn phía sau, nhưng đó là backlog nội bộ chứ chưa phải timeout hàng loạt phía người dùng.",
        insight: "Đây chính là câu trả lời sống động cho việc event-driven khác sync chain ở chỗ ai phải chờ và chờ ở đâu.",
        talkTrack: "Người dùng không bị giữ trong một request HTTP dài, mà hệ thống tự gánh phần chờ đó ở nội bộ bằng Kafka backlog.",
        eventName: "payment lag high",
        eventMeta: "Lag tăng nhưng storefront chưa sập",
        liveBadge: "Lag tăng ở payment",
        activeNodes: ["storefront", "order", "kafka", "payment"],
        warningNodes: ["payment"],
        activeConnectors: ["storefront-order", "order-kafka", "kafka-payment"],
        warningConnectors: ["kafka-payment"],
        queue: ["payment backlog cao", "order mới vẫn vào"],
        concepts: ["Ai phải chờ và chờ ở đâu", "Backlog nội bộ thay vì timeout ngoài"],
        payload: {
          lag_state: "high",
          storefront_health: "still_accepting_orders",
          order_status: "PENDING",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn chờ lâu hơn nhưng hệ thống chưa sập", note: "Tình huống này thực tế hơn là sập toàn bộ ngay lập tức." },
          { label: "Kafka đang thấy gì", value: "Backlog payment tăng", note: "Kafka giữ áp lực ở nội bộ." },
          { label: "Lag hiện tại", value: "Cao", note: "Có thể quan sát trực tiếp trên dashboard." },
          { label: "Điều được chứng minh", value: "Cô lập điểm nghẽn tốt hơn", note: "Service chậm không kéo toàn bộ request chain chết ngay." },
        ],
        orderState: { status: "Đang chờ payment", tone: "warning", timeline: ["order.created", "inventory.reserved", "WAITING_PAYMENT", "PAYMENT_LAG_HIGH"] },
      },
      {
        title: "payment-service xử lý xong, hệ thống bắt kịp",
        summary: "Khi payment bắt kịp, lag giảm và các đơn chờ phía sau dần có kết quả.",
        insight: "Khi nhìn lag giảm dần, người xem sẽ dễ hiểu Kafka đang đóng vai trò bộ đệm ra sao.",
        talkTrack: "Kịch bản này không nhằm chứng minh hệ thống luôn nhanh, mà chứng minh hệ thống chịu được service chậm tốt hơn.",
        eventName: "payment.succeeded",
        eventMeta: "payment-service đã bắt kịp",
        liveBadge: "Hệ thống bắt kịp sau payment slow",
        activeNodes: ["kafka", "payment", "order"],
        activeConnectors: ["kafka-payment", "kafka-order"],
        queue: ["payment.succeeded", "order.confirmed"],
        concepts: ["Lag có thể tăng rồi giảm", "Backlog được xử lý dần"],
        payload: {
          event: "payment.succeeded",
          lag_state: "decreasing",
          final_status: "CONFIRMED",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn dần được xác nhận", note: "Kết quả cuối đến muộn hơn nhưng vẫn đi đúng hướng." },
          { label: "Kafka đang thấy gì", value: "Backlog được tiêu hóa", note: "Hàng chờ giảm xuống khi payment bắt kịp." },
          { label: "Lag hiện tại", value: "Giảm dần", note: "Dấu hiệu hệ thống đã phục hồi." },
          { label: "Điều được chứng minh", value: "Hệ thống không chết ngay khi một service chậm", note: "Đây là ưu điểm về cô lập lỗi và chịu tải." },
        ],
        orderState: { status: "CONFIRMED", tone: "success", timeline: ["order.created", "inventory.reserved", "WAITING_PAYMENT", "PAYMENT_LAG_HIGH", "payment.succeeded", "order.confirmed"] },
      },
    ],
  },
  notificationDown: {
    label: "Kịch bản notification down",
    badge: "NOTIFY DOWN",
    summary:
      "Mô phỏng notification-service bị lỗi để chứng minh service phụ hỏng không nhất thiết làm hỏng nghiệp vụ lõi.",
    intro:
      "Kịch bản này giúp nói rõ về cô lập lỗi: inventory và payment vẫn thành công, order vẫn có thể CONFIRMED dù notification-service đang down.",
    defaultStatus: "Chờ lỗi notification",
    orderTitle: "FS-3012",
    steps: [
      {
        title: "Đơn đi qua inventory và payment thành công",
        summary: "Phần lõi của nghiệp vụ vẫn chạy bình thường.",
        insight: "Đây là nền để chứng minh notification là service phụ, không phải chỗ quyết định nghiệp vụ lõi có thành công hay không.",
        talkTrack: "Tôi muốn người xem thấy rõ: lõi ở đây là nhận đơn, giữ hàng, thanh toán và chốt đơn; notification là bước phụ đi sau.",
        eventName: "order.confirmed",
        eventMeta: "Core flow đã thành công",
        liveBadge: "Nghiệp vụ lõi đã xong",
        activeNodes: ["order", "inventory", "payment", "kafka"],
        activeConnectors: ["order-kafka", "kafka-inventory", "kafka-payment", "kafka-order"],
        queue: ["order.confirmed chờ notification-service"],
        concepts: ["Phân biệt service lõi và service phụ", "Core flow đi trước"],
        payload: {
          orderId: "FS-3012",
          core_state: "CONFIRMED",
          next_event: "order.confirmed",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn có thể đã được xác nhận", note: "Nghiệp vụ lõi đã hoàn tất." },
          { label: "Kafka đang thấy gì", value: "order.confirmed đang chờ tiêu thụ", note: "notification-service là consumer tiếp theo." },
          { label: "Lag hiện tại", value: "Thấp trước khi notification lỗi", note: "Điểm nghẽn chưa xuất hiện ở đây." },
          { label: "Điều được chứng minh", value: "Core flow tách khỏi service phụ", note: "Rất quan trọng trong thiết kế event-driven." },
        ],
        orderState: { status: "CONFIRMED", tone: "success", timeline: ["order.created", "inventory.reserved", "payment.succeeded", "order.confirmed"] },
      },
      {
        title: "notification-service bị down hoặc lỗi",
        summary: "Consumer phụ không xử lý được event cuối cùng.",
        insight: "Event-driven cho phép một service phụ thất bại mà không nhất thiết kéo sập toàn bộ hệ thống ngay.",
        talkTrack: "Nếu notification-service bị down, chuyện tệ là email chưa gửi được; nhưng điều đó không nên làm đơn hàng đã thanh toán bị hỏng ngay lập tức.",
        eventName: "notification-service down",
        eventMeta: "Consumer phụ không tiêu thụ được order.confirmed",
        liveBadge: "Notification lỗi",
        activeNodes: ["kafka", "notification"],
        warningNodes: ["notification"],
        activeConnectors: ["kafka-notification"],
        warningConnectors: ["kafka-notification"],
        queue: ["order.confirmed backlog ở notification"],
        concepts: ["Cô lập lỗi tốt hơn", "Service phụ lỗi không kéo sập lõi ngay"],
        payload: {
          consumer: "notification-service",
          event_waiting: "order.confirmed",
          service_state: "DOWN",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn vẫn có thể là CONFIRMED", note: "Người dùng có thể chưa nhận email ngay nhưng nghiệp vụ lõi không mất." },
          { label: "Kafka đang thấy gì", value: "order.confirmed bị dồn ở consumer notification", note: "Backlog cục bộ xuất hiện ở service phụ." },
          { label: "Lag hiện tại", value: "Tăng ở notification-service", note: "Đây là lag cục bộ chứ không phải toàn hệ thống." },
          { label: "Điều được chứng minh", value: "Service phụ down không làm hỏng đơn ngay", note: "Đây là ví dụ rõ về cô lập lỗi." },
        ],
        orderState: { status: "CONFIRMED nhưng chưa gửi thông báo", tone: "warning", timeline: ["order.created", "inventory.reserved", "payment.succeeded", "order.confirmed", "WAITING_NOTIFICATION"] },
      },
      {
        title: "analytics-service vẫn tiếp tục consume các event",
        summary: "Không phải consumer nào cũng bị ảnh hưởng chỉ vì notification-service lỗi.",
        insight: "Một event có thể được nhiều consumer lắng nghe độc lập. Một consumer chết không có nghĩa các consumer khác cũng dừng theo.",
        talkTrack: "Đây là phần rất dễ chứng minh tính tách rời: analytics vẫn cập nhật số liệu, dù notification đang gặp sự cố.",
        eventName: "analytics still running",
        eventMeta: "notification-service down nhưng analytics-service vẫn hoạt động",
        liveBadge: "Consumer khác vẫn chạy",
        activeNodes: ["kafka", "analytics"],
        activeConnectors: ["kafka-analytics"],
        queue: ["analytics vẫn nhận order.confirmed và các event khác"],
        concepts: ["Fan-out độc lập", "Không phải consumer nào cũng bị kéo theo lỗi"],
        payload: {
          active_consumer: "analytics-service",
          notification_state: "DOWN",
          analytics_state: "RUNNING",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Core business vẫn ổn", note: "Dashboard nội bộ vẫn có thể cập nhật số liệu." },
          { label: "Kafka đang thấy gì", value: "Một consumer lag, consumer khác vẫn chạy", note: "Điều này rất trực quan khi nhìn consumer group." },
          { label: "Lag hiện tại", value: "Cao ở notification, bình thường ở analytics", note: "Lỗi được cô lập cục bộ hơn." },
          { label: "Điều được chứng minh", value: "Fan-out giúp giảm phụ thuộc trực tiếp", note: "Một consumer không quyết định sống còn cho tất cả consumer khác." },
        ],
        orderState: { status: "CONFIRMED", tone: "success", timeline: ["order.created", "inventory.reserved", "payment.succeeded", "order.confirmed", "analytics.updated"] },
      },
      {
        title: "Kết luận kịch bản notification down",
        summary: "Đơn vẫn được xác nhận, chỉ có thông báo là bị chậm hoặc thất bại.",
        insight: "Đây là ví dụ trực tiếp cho luận điểm trong tài liệu: service phụ bị lỗi không nhất thiết làm hỏng nghiệp vụ lõi.",
        talkTrack: "Kịch bản này rất hợp để kết luận phần cô lập lỗi: notification-service có thể hỏng, nhưng flash sale vẫn không bị dừng ở phần cốt lõi.",
        eventName: "isolated failure",
        eventMeta: "Notification down nhưng core flow vẫn đúng",
        liveBadge: "Đã cô lập được lỗi phụ",
        activeNodes: ["notification", "analytics", "kafka"],
        warningNodes: ["notification"],
        activeConnectors: ["kafka-notification", "kafka-analytics"],
        warningConnectors: ["kafka-notification"],
        queue: ["notification backlog riêng", "core flow vẫn hoàn tất"],
        concepts: ["Cô lập lỗi", "Service phụ không kéo hỏng nghiệp vụ lõi"],
        payload: {
          order_final_state: "CONFIRMED",
          notification_state: "DELAYED_OR_FAILED",
          business_core: "OK",
        },
        metrics: [
          { label: "Người dùng thấy gì", value: "Đơn vẫn thành công", note: "Ảnh hưởng chủ yếu là chưa nhận thông báo ngay." },
          { label: "Kafka đang thấy gì", value: "Backlog cục bộ ở notification", note: "Có thể retry hoặc xử lý sau." },
          { label: "Lag hiện tại", value: "Chỉ cao ở notification", note: "Đúng tinh thần cô lập lỗi." },
          { label: "Điều được chứng minh", value: "EDA giúp service phụ lỗi mà core flow vẫn sống", note: "Rất phù hợp với các hệ thống nhiều bước phụ trợ như flash sale." },
        ],
        orderState: { status: "CONFIRMED", tone: "success", timeline: ["order.created", "inventory.reserved", "payment.succeeded", "order.confirmed", "notification.pending"] },
      },
    ],
  },
};

const els = {
  scenarioTitle: document.getElementById("scenarioTitle"),
  scenarioBadge: document.getElementById("scenarioBadge"),
  scenarioSummary: document.getElementById("scenarioSummary"),
  scenarioTabs: document.getElementById("scenarioTabs"),
  playButton: document.getElementById("playButton"),
  nextButton: document.getElementById("nextButton"),
  prevButton: document.getElementById("prevButton"),
  resetButton: document.getElementById("resetButton"),
  progressFill: document.getElementById("progressFill"),
  stepCounter: document.getElementById("stepCounter"),
  conceptChips: document.getElementById("conceptChips"),
  liveBadge: document.getElementById("liveBadge"),
  stepTitle: document.getElementById("stepTitle"),
  stepSummary: document.getElementById("stepSummary"),
  stepInsight: document.getElementById("stepInsight"),
  talkTrack: document.getElementById("talkTrack"),
  payloadBadge: document.getElementById("payloadBadge"),
  payloadView: document.getElementById("payloadView"),
  eventName: document.getElementById("eventName"),
  eventMeta: document.getElementById("eventMeta"),
  queueList: document.getElementById("queueList"),
  metricsGrid: document.getElementById("metricsGrid"),
  orderTitle: document.getElementById("orderTitle"),
  orderStatus: document.getElementById("orderStatus"),
  orderTimeline: document.getElementById("orderTimeline"),
  timelineList: document.getElementById("timelineList"),
};

const scenarioOrder = Object.keys(scenarios);
const defaultConcepts = [
  "Nhận đơn trước",
  "Kafka giữ backlog nội bộ",
  "Consumer xử lý dần",
  "Người dùng không chờ cả chuỗi",
];

let currentScenarioKey = scenarioOrder[0];
let currentStepIndex = -1;
let autoplayTimer = null;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getScenario() {
  return scenarios[currentScenarioKey];
}

function getStep() {
  const scenario = getScenario();
  if (currentStepIndex < 0 || currentStepIndex >= scenario.steps.length) {
    return null;
  }
  return scenario.steps[currentStepIndex];
}

function renderScenarioTabs() {
  const fragment = document.createDocumentFragment();

  scenarioOrder.forEach((key) => {
    const scenario = scenarios[key];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "scenario-tab";
    if (key === currentScenarioKey) {
      button.classList.add("active");
    }
    button.textContent = scenario.label;
    button.addEventListener("click", () => {
      if (key === currentScenarioKey) {
        return;
      }
      currentScenarioKey = key;
      resetScenario();
    });
    fragment.appendChild(button);
  });

  els.scenarioTabs.innerHTML = "";
  els.scenarioTabs.appendChild(fragment);
}

function stopAutoplay() {
  if (autoplayTimer) {
    window.clearInterval(autoplayTimer);
    autoplayTimer = null;
  }
  els.playButton.textContent = "Tự chạy kịch bản";
}

function startAutoplay() {
  const scenario = getScenario();
  if (!scenario.steps.length) {
    return;
  }

  if (currentStepIndex >= scenario.steps.length - 1) {
    currentStepIndex = -1;
  }

  els.playButton.textContent = "Dừng tự chạy";

  if (currentStepIndex === -1) {
    moveStep(1);
  }

  autoplayTimer = window.setInterval(() => {
    const isLastStep = currentStepIndex >= getScenario().steps.length - 1;
    if (isLastStep) {
      stopAutoplay();
      return;
    }
    moveStep(1);
  }, 3800);
}

function toggleAutoplay() {
  if (autoplayTimer) {
    stopAutoplay();
    return;
  }
  startAutoplay();
}

function moveStep(delta) {
  const scenario = getScenario();
  const nextIndex = Math.min(
    scenario.steps.length - 1,
    Math.max(-1, currentStepIndex + delta),
  );

  currentStepIndex = nextIndex;
  updateView();
}

function resetScenario() {
  stopAutoplay();
  currentStepIndex = -1;
  renderScenarioTabs();
  updateView();
}

function renderConceptChips(concepts) {
  els.conceptChips.innerHTML = "";
  concepts.forEach((concept) => {
    const chip = document.createElement("span");
    chip.className = "concept-chip active";
    chip.textContent = concept;
    els.conceptChips.appendChild(chip);
  });
}

function renderQueue(step) {
  const items = step?.queue?.length ? step.queue : ["Chưa có event nằm trong backlog."];
  els.queueList.innerHTML = items
    .map((item) => `<span class="queue-pill">${escapeHtml(item)}</span>`)
    .join("");
}

function renderMetrics(step, scenario) {
  const metrics =
    step?.metrics ??
    [
      {
        label: "Người dùng thấy gì",
        value: "Hệ thống sẵn sàng nhận đơn",
        note: "Bấm tự chạy để xem cùng một luồng được giải thích từng bước.",
      },
      {
        label: "Kafka đang thấy gì",
        value: "Chưa có backlog",
        note: "Backlog chỉ bắt đầu xuất hiện khi order-service phát event.",
      },
      {
        label: "Lag hiện tại",
        value: "0",
        note: "Chưa có consumer nào bị dồn việc ở trạng thái ban đầu.",
      },
      {
        label: "Điều nên nhớ",
        value: scenario.badge,
        note: scenario.summary,
      },
    ];

  els.metricsGrid.innerHTML = metrics
    .map(
      (metric) => `
        <article class="metric-card">
          <p class="section-label">${escapeHtml(metric.label)}</p>
          <h3>${escapeHtml(metric.value)}</h3>
          <p class="metric-note">${escapeHtml(metric.note)}</p>
        </article>
      `,
    )
    .join("");
}

function renderOrderState(step, scenario) {
  const orderState = step?.orderState ?? {
    status: scenario.defaultStatus,
    tone: "info",
    timeline: ["READY"],
  };

  els.orderTitle.textContent = scenario.orderTitle;
  els.orderStatus.className = `status-pill ${orderState.tone || "info"}`;
  els.orderStatus.textContent = orderState.status;

  const timeline = orderState.timeline?.length ? orderState.timeline : ["READY"];
  els.orderTimeline.innerHTML = timeline
    .map((item, index) => {
      const className = index === timeline.length - 1 ? "timeline-pill current" : "timeline-pill";
      return `<span class="${className}">${escapeHtml(item)}</span>`;
    })
    .join("");
}

function renderTimeline(scenario) {
  els.timelineList.innerHTML = scenario.steps
    .map((step, index) => {
      const classes = ["timeline-step"];
      if (index < currentStepIndex) {
        classes.push("done");
      }
      if (index === currentStepIndex) {
        classes.push("current");
      }

      const tags = [step.eventName, ...(step.concepts || []).slice(0, 2)];

      return `
        <article class="${classes.join(" ")}">
          <div class="step-index">${index + 1}</div>
          <div>
            <h3 class="timeline-step-title">${escapeHtml(step.title)}</h3>
            <p class="timeline-step-body">${escapeHtml(step.summary)}</p>
            <div class="timeline-tags">
              ${tags.map((tag) => `<span class="mini-tag">${escapeHtml(tag)}</span>`).join("")}
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function collectHistoricalState(scenario) {
  const doneNodes = new Set();
  const doneConnectors = new Set();

  scenario.steps.slice(0, Math.max(currentStepIndex, 0)).forEach((step) => {
    (step.activeNodes || []).forEach((node) => doneNodes.add(node));
    (step.activeConnectors || []).forEach((connector) => doneConnectors.add(connector));
  });

  return { doneNodes, doneConnectors };
}

function highlightArchitecture(step, scenario) {
  const { doneNodes, doneConnectors } = collectHistoricalState(scenario);
  const activeNodes = new Set(step?.activeNodes || []);
  const activeConnectors = new Set(step?.activeConnectors || []);
  const warningNodes = new Set(step?.warningNodes || []);
  const warningConnectors = new Set(step?.warningConnectors || []);

  document.querySelectorAll(".node-card").forEach((node) => {
    const nodeId = node.dataset.node;
    node.classList.remove("active", "done", "warning");
    if (doneNodes.has(nodeId) && !activeNodes.has(nodeId)) {
      node.classList.add("done");
    }
    if (activeNodes.has(nodeId)) {
      node.classList.add("active");
    }
    if (warningNodes.has(nodeId)) {
      node.classList.add("warning");
    }
  });

  document.querySelectorAll(".connector").forEach((connector) => {
    connector.classList.remove("active", "warning");
  });

  doneConnectors.forEach((name) => {
    const connector = document.querySelector(`.connector-${name}`);
    if (connector && !activeConnectors.has(name)) {
      connector.classList.add("active");
    }
  });

  activeConnectors.forEach((name) => {
    const connector = document.querySelector(`.connector-${name}`);
    if (connector) {
      connector.classList.add("active");
    }
  });

  warningConnectors.forEach((name) => {
    const connector = document.querySelector(`.connector-${name}`);
    if (connector) {
      connector.classList.add("warning");
    }
  });
}

function updateView() {
  const scenario = getScenario();
  const step = getStep();
  const totalSteps = scenario.steps.length;
  const completedSteps = Math.max(currentStepIndex + 1, 0);
  const progress = totalSteps ? (completedSteps / totalSteps) * 100 : 0;

  els.scenarioTitle.textContent = scenario.label;
  els.scenarioBadge.textContent = scenario.badge;
  els.scenarioSummary.textContent = scenario.summary;
  els.progressFill.style.width = `${progress}%`;
  els.stepCounter.textContent =
    currentStepIndex >= 0 ? `Bước ${currentStepIndex + 1} / ${totalSteps}` : `Chưa bắt đầu • ${totalSteps} bước`;

  if (!step) {
    els.liveBadge.textContent = "Sẵn sàng";
    els.stepTitle.textContent = "Bấm “Tự chạy kịch bản” để bắt đầu demo";
    els.stepSummary.textContent = scenario.intro;
    els.stepInsight.textContent =
      "Mỗi bước trong demo sẽ trả lời bốn câu hỏi: người dùng thấy gì, Kafka giữ gì, service nào đang xử lý và ý nghĩa kiến trúc là gì.";
    els.talkTrack.textContent =
      "Mở bằng bài toán flash sale, rồi bấm tự chạy để khán giả thấy rõ request được nhận trước, việc nặng được đẩy xuống Kafka và các service xử lý dần ở phía sau.";
    els.payloadBadge.textContent = "READY";
    els.payloadView.textContent = JSON.stringify(
      {
        scenario: scenario.badge,
        state: "READY",
        next: "start_demo",
      },
      null,
      2,
    );
    els.eventName.textContent = "Chưa có event đang phát";
    els.eventMeta.textContent = "Hệ thống đang ở trạng thái chờ bắt đầu";
    renderConceptChips(defaultConcepts);
  } else {
    els.liveBadge.textContent = step.liveBadge;
    els.stepTitle.textContent = step.title;
    els.stepSummary.textContent = step.summary;
    els.stepInsight.textContent = step.insight;
    els.talkTrack.textContent = step.talkTrack;
    els.payloadBadge.textContent = step.eventName;
    els.payloadView.textContent = JSON.stringify(step.payload, null, 2);
    els.eventName.textContent = step.eventName;
    els.eventMeta.textContent = step.eventMeta;
    renderConceptChips(step.concepts?.length ? step.concepts : defaultConcepts);
  }

  renderQueue(step);
  renderMetrics(step, scenario);
  renderOrderState(step, scenario);
  renderTimeline(scenario);
  highlightArchitecture(step, scenario);

  if (currentStepIndex >= scenario.steps.length - 1 && autoplayTimer) {
    stopAutoplay();
  }
}

els.playButton.addEventListener("click", toggleAutoplay);
els.nextButton.addEventListener("click", () => moveStep(1));
els.prevButton.addEventListener("click", () => moveStep(-1));
els.resetButton.addEventListener("click", resetScenario);

document.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight") {
    moveStep(1);
  }
  if (event.key === "ArrowLeft") {
    moveStep(-1);
  }
  if (event.key.toLowerCase() === " ") {
    event.preventDefault();
    toggleAutoplay();
  }
});

renderScenarioTabs();
updateView();
