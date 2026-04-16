"use client";

import {
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type {
  CampaignSummary,
  OrderSummary,
  ProductSummary,
  ServiceHealthSummary,
} from '@flash-sale/shared-types';

const ORDER_SERVICE_URL =
  process.env.NEXT_PUBLIC_ORDER_SERVICE_URL ?? 'http://127.0.0.1:3000';
const INVENTORY_SERVICE_URL =
  process.env.NEXT_PUBLIC_INVENTORY_SERVICE_URL ?? 'http://127.0.0.1:3001';
const PAYMENT_SERVICE_URL =
  process.env.NEXT_PUBLIC_PAYMENT_SERVICE_URL ?? 'http://127.0.0.1:3002';
const NOTIFICATION_SERVICE_URL =
  process.env.NEXT_PUBLIC_NOTIFICATION_SERVICE_URL ?? 'http://127.0.0.1:3003';
const ANALYTICS_SERVICE_URL =
  process.env.NEXT_PUBLIC_ANALYTICS_SERVICE_URL ?? 'http://127.0.0.1:3004';
const STOREFRONT_URL =
  process.env.NEXT_PUBLIC_STOREFRONT_URL ?? 'http://127.0.0.1:3005';
const GRAFANA_URL = process.env.NEXT_PUBLIC_GRAFANA_URL ?? 'http://127.0.0.1:3006';
const KAFKA_UI_URL = process.env.NEXT_PUBLIC_KAFKA_UI_URL ?? 'http://127.0.0.1:8080';
const JAEGER_URL = process.env.NEXT_PUBLIC_JAEGER_URL ?? 'http://127.0.0.1:16686';
const PORTAINER_URL = process.env.NEXT_PUBLIC_PORTAINER_URL ?? 'http://127.0.0.1:9000';

const SPIKE_SCRIPT_PRESET = {
  ratePerSecond: 500,
  durationSeconds: 6,
  batchIntervalMs: 100,
  quantity: 1,
} as const;

const SPIKE_PRODUCT_ID = 'spike-load-product';
const SPIKE_PRODUCT_NAME = 'Spike Load Product';
const SPIKE_PRODUCT_ORIGINAL_PRICE = 129;
const SPIKE_PRODUCT_SALE_PRICE = 79;

const toolLinks = [
  {
    label: 'Grafana',
    href: GRAFANA_URL,
  },
  {
    label: 'Kafka UI',
    href: KAFKA_UI_URL,
  },
  {
    label: 'Jaeger',
    href: JAEGER_URL,
  },
  {
    label: 'Portainer',
    href: PORTAINER_URL,
  },
];

type AdminTab = 'overview' | 'storefront' | 'orders' | 'scenarios' | 'monitoring';
type MonitoringTab = 'grafana' | 'kafka' | 'jaeger' | 'portainer';

const adminTabs: { id: AdminTab; label: string; summary: string }[] = [
  { id: 'overview', label: 'Tổng quan', summary: 'Luồng chính và sức khỏe hệ thống' },
  { id: 'storefront', label: 'Storefront', summary: 'Góc người dùng để tạo request' },
  { id: 'orders', label: 'Đơn hàng', summary: 'Danh sách đơn và timeline' },
  { id: 'scenarios', label: 'Kịch bản', summary: 'Điều khiển chế độ và tải thử' },
  { id: 'monitoring', label: 'Monitoring', summary: 'Mở nhanh từng công cụ quan sát' },
];

const monitoringPanels: {
  id: MonitoringTab;
  label: string;
  href: string;
  short: string;
  watch: string[];
  links: { label: string; href: string }[];
}[] = [
  {
    id: 'grafana',
    label: 'Grafana',
    href: GRAFANA_URL,
    short: 'Xem nhịp tải của hệ thống khi số đơn tăng mạnh.',
    watch: ['Thông lượng tăng hay giảm', 'Đơn chờ ở từng bước', 'Sau spike hệ thống hồi lại ra sao'],
    links: [
      { label: 'API & Service', href: `${GRAFANA_URL}/d/bfj7yg6gmsxs0f/api-and-service` },
      { label: 'Kafka Flow', href: `${GRAFANA_URL}/d/bfj7yg6erdog0c/kafka-flow` },
      { label: 'Business', href: `${GRAFANA_URL}/d/ffj7yg6cygbgge/business` },
    ],
  },
  {
    id: 'kafka',
    label: 'Kafka UI',
    href: KAFKA_UI_URL,
    short: 'Xem topic, message và backlog giữa các service.',
    watch: ['Topic nào đang nhiều message', 'Consumer lag có tăng không', 'Service nào đang theo sau'],
    links: [
      { label: 'Topics', href: `${KAFKA_UI_URL}/ui/clusters/flash-sale/all-topics` },
      { label: 'Consumers', href: `${KAFKA_UI_URL}/ui/clusters/flash-sale/consumers` },
      { label: 'Brokers', href: `${KAFKA_UI_URL}/ui/clusters/flash-sale/brokers` },
    ],
  },
  {
    id: 'jaeger',
    label: 'Jaeger',
    href: JAEGER_URL,
    short: 'Xem hành trình của một đơn hàng từ đầu tới cuối.',
    watch: ['Trace của một đơn mới', 'Bước nào tốn thời gian nhất', 'Luồng nào bị chậm hoặc lỗi'],
    links: [
      { label: 'Search', href: `${JAEGER_URL}/search` },
      { label: 'Monitor', href: `${JAEGER_URL}/monitor` },
      { label: 'Home', href: JAEGER_URL },
    ],
  },
  {
    id: 'portainer',
    label: 'Portainer',
    href: PORTAINER_URL,
    short: 'Xem container nào đang chạy và có vấn đề hay không.',
    watch: ['Container nào restart', 'Service nào đang down', 'Tổng quan trạng thái Docker stack'],
    links: [
      { label: 'Dashboard', href: PORTAINER_URL },
      { label: 'Containers', href: `${PORTAINER_URL}/#!/home` },
    ],
  },
];

const serviceBaseUrls = [
  { service: 'order-service', url: ORDER_SERVICE_URL },
  { service: 'inventory-service', url: INVENTORY_SERVICE_URL },
  { service: 'payment-service', url: PAYMENT_SERVICE_URL },
  { service: 'notification-service', url: NOTIFICATION_SERVICE_URL },
  { service: 'analytics-service', url: ANALYTICS_SERVICE_URL },
];

const flowStages = [
  {
    id: 'order.created',
    title: '1. Nhận đơn',
    summary: 'Storefront gửi POST /orders, order-service lưu PENDING và phát order.created.',
  },
  {
    id: 'inventory.reserved',
    title: '2. Giữ tồn kho',
    summary: 'Inventory consume order.created để giữ hàng hoặc từ chối nếu hết tồn.',
  },
  {
    id: 'payment.succeeded',
    title: '3. Thanh toán',
    summary: 'Payment chỉ chạy sau inventory.reserved, sát luồng flash sale thực tế.',
  },
  {
    id: 'order.confirmed',
    title: '4. Chốt đơn',
    summary: 'Order-service hợp nhất kết quả và cập nhật CONFIRMED hoặc CANCELLED.',
  },
  {
    id: 'notification.sent',
    title: '5. Service phụ',
    summary: 'Notification + analytics xử lý tiếp nhưng không chặn request ban đầu.',
  },
];

type DemoScenario = 'normal' | 'spike' | 'payment-slow' | 'notification-down';
type ScenarioActionState = DemoScenario | 'prepare' | 'preset' | 'idle';

interface DashboardSummary {
  totalOrders: number;
  confirmedOrders: number;
  cancelledOrders: number;
  paymentSuccessRate: number;
}

interface AnalyticsSummary {
  orderCreated: number;
  inventoryReserved: number;
  inventoryRejected: number;
  paymentSucceeded: number;
  paymentFailed: number;
  orderConfirmed: number;
  orderCancelled: number;
  notificationSent: number;
}

interface SpikeStatus {
  jobId: string | null;
  status: 'IDLE' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  ratePerSecond: number;
  durationSeconds: number;
  batchIntervalMs: number;
  requestedOrders: number;
  acceptedOrders: number;
  failedOrders: number;
  productId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
}

interface SnapshotOrder {
  id: string;
  status: OrderSummary['status'];
  inventoryStatus: OrderSummary['inventoryStatus'];
  paymentStatus: OrderSummary['paymentStatus'];
  timelineCount: number;
}

interface FlowPulse {
  stage: string;
  orderId: string;
  happenedAt: string;
}

interface StepHint {
  key: string;
  stage: string;
  title: string;
  say: string;
  focus: string;
}

const defaultCampaign = {
  name: 'Flash Sale Cuối Tuần',
  productName: 'Bộ sạc USB-C GaN',
  originalPrice: '49',
  salePrice: '29',
  stock: '120',
  startsAt: new Date(Date.now() - 30 * 60 * 1000).toISOString().slice(0, 16),
  endsAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 16),
};

const scenarioScript: Record<
  DemoScenario,
  {
    title: string;
    objective: string;
    actions: string[];
    explain: string[];
    observe: { label: string; href: string }[];
    expected: string;
  }
> = {
  normal: {
    title: 'Kịch bản 1 · Bình thường',
    objective: 'Chứng minh một đơn đi qua đầy đủ core flow theo event.',
    actions: [
      'Nhấn 1) Bình thường để reset mode.',
      'Mở Storefront và bấm mua 1 sản phẩm còn hàng.',
      'Quay lại Admin CMS, chọn đơn mới ở Đơn hàng realtime.',
      'Đọc timeline từ order.created đến notification.sent.',
      'Mở Jaeger để xem trace của chính đơn vừa chọn.',
    ],
    explain: [
      'Order-service nhận request, ghi PENDING rồi phát order.created.',
      'Inventory giữ hàng trước, rồi payment mới xử lý sau inventory.reserved.',
      'Order-service chốt confirmed khi đủ điều kiện, service phụ xử lý sau.',
    ],
    observe: [
      { label: 'Storefront', href: STOREFRONT_URL },
      { label: 'Admin CMS', href: process.env.NEXT_PUBLIC_ADMIN_CMS_URL ?? 'http://127.0.0.1:3007' },
      { label: 'Jaeger', href: JAEGER_URL },
    ],
    expected:
      'Timeline có đủ: order.created -> inventory.reserved -> payment.succeeded -> order.confirmed -> notification.sent.',
  },
  spike: {
    title: 'Kịch bản 2 · Spike',
    objective: 'Chứng minh burst traffic được hấp thụ thành backlog có thể quan sát.',
    actions: [
      `Đặt preset Spike về ${SPIKE_SCRIPT_PRESET.ratePerSecond}/s, ${SPIKE_SCRIPT_PRESET.durationSeconds}s, ${SPIKE_SCRIPT_PRESET.batchIntervalMs}ms, quantity=${SPIKE_SCRIPT_PRESET.quantity}.`,
      'Nhấn 2) Spike để chạy burst.',
      'Theo dõi Spike Job trạng thái RUNNING -> COMPLETED.',
      'Mở Grafana và Kafka UI để xem throughput và lag.',
      'Quay lại Admin CMS để chỉ pending tăng rồi giảm dần.',
    ],
    explain: [
      'Order-service vẫn nhận đơn nhanh và publish event.',
      'Kafka biến tải tăng thành backlog, consumer xử lý dần.',
      'Khác sync chain: lag tăng nhưng không timeout dây chuyền ngay ở HTTP.',
    ],
    observe: [
      { label: 'Admin CMS', href: process.env.NEXT_PUBLIC_ADMIN_CMS_URL ?? 'http://127.0.0.1:3007' },
      { label: 'Grafana', href: GRAFANA_URL },
      { label: 'Kafka UI', href: KAFKA_UI_URL },
    ],
    expected:
      'Số đơn và message tăng mạnh; lag tăng rồi hạ khi backlog được tiêu hóa.',
  },
  'payment-slow': {
    title: 'Kịch bản 3 · Thanh toán chậm',
    objective: 'Chứng minh một service chậm không làm hệ thống ngừng nhận đơn.',
    actions: [
      'Nhấn 3) Payment slow.',
      'Từ Storefront tạo thêm vài đơn.',
      'Quay lại Admin CMS, chọn đơn mới và xem timeline.',
      'Chỉ rõ tồn kho đã reserved nhưng payment đến muộn.',
      'Mở Kafka UI để quan sát lag cục bộ ở payment.',
    ],
    explain: [
      'Điểm nghẽn xuất hiện cục bộ tại payment-service.',
      'Order mới vẫn được nhận, chỉ downstream cần thêm thời gian.',
      'Kiến trúc event-driven cô lập ảnh hưởng tốt hơn sync chain.',
    ],
    observe: [
      { label: 'Storefront', href: STOREFRONT_URL },
      { label: 'Admin CMS', href: process.env.NEXT_PUBLIC_ADMIN_CMS_URL ?? 'http://127.0.0.1:3007' },
      { label: 'Kafka UI', href: KAFKA_UI_URL },
    ],
    expected:
      'Đơn ở trạng thái pending lâu hơn tại bước payment, nhưng hệ thống tiếp tục nhận đơn.',
  },
  'notification-down': {
    title: 'Kịch bản 4 · Notification lỗi',
    objective: 'Chứng minh service phụ lỗi không làm hỏng core flow.',
    actions: [
      'Nhấn 4) Notification down.',
      'Từ Storefront tạo thêm một đơn mới.',
      'Quay lại Admin CMS và chọn đúng đơn đó.',
      'Đọc timeline để thấy đơn vẫn confirmed.',
      'Nhấn mạnh notification.sent có thể thiếu hoặc đến muộn do mode lỗi.',
    ],
    explain: [
      'Core flow vẫn thành công nếu inventory + payment thành công.',
      'Notification là service phụ nên lỗi không kéo hỏng nghiệp vụ lõi.',
      'Đây là ví dụ cô lập lỗi trong event-driven.',
    ],
    observe: [
      { label: 'Storefront', href: STOREFRONT_URL },
      { label: 'Admin CMS', href: process.env.NEXT_PUBLIC_ADMIN_CMS_URL ?? 'http://127.0.0.1:3007' },
      { label: 'Jaeger', href: JAEGER_URL },
    ],
    expected:
      'Đơn vẫn CONFIRMED; phần notification bị ảnh hưởng nhưng lõi không sập.',
  },
};

const stepHintsByScenario: Record<DemoScenario, StepHint[]> = {
  normal: [
    {
      key: 'normal-order-created',
      stage: 'order.created',
      title: 'Bước 1 · order.created',
      say: 'Order-service đã nhận request và tạo đơn ở trạng thái chờ.',
      focus: 'Đơn xuất hiện trong bảng realtime, trạng thái ban đầu là PENDING.',
    },
    {
      key: 'normal-inventory-reserved',
      stage: 'inventory.reserved',
      title: 'Bước 2 · inventory.reserved',
      say: 'Inventory-service đã giữ được tồn kho cho đơn này.',
      focus: 'Inventory status của đơn chuyển sang Đã giữ.',
    },
    {
      key: 'normal-payment-succeeded',
      stage: 'payment.succeeded',
      title: 'Bước 3 · payment.succeeded',
      say: 'Payment-service xử lý thanh toán mô phỏng thành công sau inventory.',
      focus: 'Payment status chuyển thành Thành công.',
    },
    {
      key: 'normal-order-confirmed',
      stage: 'order.confirmed',
      title: 'Bước 4 · order.confirmed',
      say: 'Order-service hợp nhất điều kiện và chốt đơn sang CONFIRMED.',
      focus: 'Order status đổi sang Đã xác nhận.',
    },
    {
      key: 'normal-notification-sent',
      stage: 'notification.sent',
      title: 'Bước 5 · notification.sent',
      say: 'Notification-service gửi thông báo mô phỏng sau khi core flow hoàn tất.',
      focus: 'Timeline có đủ event cuối để kết thúc câu chuyện của đơn.',
    },
  ],
  spike: [
    {
      key: 'spike-order-created',
      stage: 'order.created',
      title: 'Spike · order.created tăng mạnh',
      say: 'Order-service liên tục tạo đơn và phát event trong thời gian ngắn.',
      focus: 'Counter order.created và tổng đơn tăng rất nhanh.',
    },
    {
      key: 'spike-inventory-reserved',
      stage: 'inventory.reserved',
      title: 'Spike · inventory xử lý dần',
      say: 'Inventory-service consume dần theo tốc độ chịu tải.',
      focus: 'PENDING chờ inventory có thể tăng rồi giảm.',
    },
    {
      key: 'spike-payment-succeeded',
      stage: 'payment.succeeded',
      title: 'Spike · payment catch up',
      say: 'Payment xử lý tiếp theo sau inventory, backlog dần tiêu hóa.',
      focus: 'PENDING chờ payment phản ánh độ dồn ở downstream.',
    },
    {
      key: 'spike-order-confirmed',
      stage: 'order.confirmed',
      title: 'Spike · chốt đơn hàng loạt',
      say: 'Khi downstream bắt kịp, số đơn confirmed tăng dần.',
      focus: 'Counter order.confirmed tăng ổn định sau đợt burst.',
    },
  ],
  'payment-slow': [
    {
      key: 'pay-slow-order-created',
      stage: 'order.created',
      title: 'Payment slow · nhận đơn vẫn bình thường',
      say: 'Storefront và order-service vẫn tiếp nhận đơn như thường lệ.',
      focus: 'Order mới vẫn xuất hiện liên tục ở trạng thái PENDING.',
    },
    {
      key: 'pay-slow-inventory-reserved',
      stage: 'inventory.reserved',
      title: 'Payment slow · giữ hàng trước',
      say: 'Inventory vẫn hoàn tất trước, đúng nghiệp vụ flash sale.',
      focus: 'Inventory status chuyển Đã giữ khá nhanh.',
    },
    {
      key: 'pay-slow-payment-succeeded',
      stage: 'payment.succeeded',
      title: 'Payment slow · thanh toán bị kéo dài',
      say: 'Payment-service sleep 3s nên event payment.succeeded đến muộn hơn.',
      focus: 'PENDING chờ payment tăng rõ khi tạo nhiều đơn.',
    },
  ],
  'notification-down': [
    {
      key: 'notify-down-order-confirmed',
      stage: 'order.confirmed',
      title: 'Notification down · lõi vẫn confirmed',
      say: 'Order vẫn chốt confirmed khi inventory và payment thành công.',
      focus: 'Order status của đơn mới vẫn là Đã xác nhận.',
    },
    {
      key: 'notify-down-notification-sent',
      stage: 'notification.sent',
      title: 'Notification down · service phụ bị ảnh hưởng',
      say: 'notification.sent có thể không xuất hiện vì service đang ở mode lỗi.',
      focus: 'Đây là điểm chứng minh cô lập lỗi của event-driven.',
    },
  ],
};

export default function Home() {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [services, setServices] = useState<ServiceHealthSummary[]>([]);
  const [spike, setSpike] = useState<SpikeStatus | null>(null);
  const [campaignForm, setCampaignForm] = useState(defaultCampaign);
  const [statusMessage, setStatusMessage] = useState('Bảng điều khiển đã sẵn sàng.');
  const [storefrontMessage, setStorefrontMessage] = useState(
    'Chọn một sản phẩm để tạo đơn từ góc nhìn người dùng.',
  );
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [activeScenario, setActiveScenario] = useState<DemoScenario>('normal');
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [activeMonitoringTab, setActiveMonitoringTab] =
    useState<MonitoringTab>('grafana');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [flowPulse, setFlowPulse] = useState<FlowPulse | null>(null);
  const ordersSnapshotRef = useRef<Record<string, SnapshotOrder>>({});
  const [actionState, setActionState] = useState<ScenarioActionState>('idle');
  const [spikeSettings, setSpikeSettings] = useState({
    ratePerSecond: 500,
    durationSeconds: 6,
    batchIntervalMs: 100,
    quantity: 1,
  });

  const selectedOrder =
    orders.find((order) => order.id === selectedOrderId) ?? orders[0] ?? null;
  const storefrontOrder = selectedOrder ?? orders[0] ?? null;
  const spikeRequestedOrders = spikeSettings.ratePerSecond * spikeSettings.durationSeconds;
  const spikeRequestedUnits = spikeRequestedOrders * spikeSettings.quantity;
  const spikePreparedStock = Math.max(
    spikeRequestedUnits + Math.ceil(spikeRequestedUnits * 0.15),
    spikeRequestedUnits + 50,
  );
  const spikeSourceProduct =
    products.find((product) => product.id === SPIKE_PRODUCT_ID) ?? null;

  const safeParseNumber = (value: string, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };

  const isActionRunning = actionState !== 'idle';

  async function postJson(url: string, payload: Record<string, unknown>) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || `Request failed with status ${response.status}`);
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      return response.json();
    }

    return null;
  }

  const flowStats = useMemo(() => {
    let waitingInventory = 0;
    let waitingPayment = 0;
    let readyToConfirm = 0;

    for (const order of orders) {
      if (order.status !== 'PENDING') {
        continue;
      }

      if (order.inventoryStatus === 'PENDING') {
        waitingInventory += 1;
        continue;
      }

      if (order.inventoryStatus === 'RESERVED' && order.paymentStatus === 'PENDING') {
        waitingPayment += 1;
        continue;
      }

      if (order.inventoryStatus === 'RESERVED' && order.paymentStatus === 'SUCCEEDED') {
        readyToConfirm += 1;
      }
    }

    return {
      waitingInventory,
      waitingPayment,
      readyToConfirm,
    };
  }, [orders]);

  const flowCounters = useMemo(() => {
    if (!analytics) {
      return [
        { stage: 'order.created', count: 0 },
        { stage: 'inventory.reserved', count: 0 },
        { stage: 'payment.succeeded', count: 0 },
        { stage: 'order.confirmed', count: 0 },
        { stage: 'notification.sent', count: 0 },
      ];
    }

    return [
      { stage: 'order.created', count: analytics.orderCreated },
      { stage: 'inventory.reserved', count: analytics.inventoryReserved },
      { stage: 'payment.succeeded', count: analytics.paymentSucceeded },
      { stage: 'order.confirmed', count: analytics.orderConfirmed },
      { stage: 'notification.sent', count: analytics.notificationSent },
    ];
  }, [analytics]);

  async function loadData() {
    const requests = await Promise.allSettled([
      fetch(`${ORDER_SERVICE_URL}/products`, { cache: 'no-store' }),
      fetch(`${ORDER_SERVICE_URL}/campaigns`, { cache: 'no-store' }),
      fetch(`${ORDER_SERVICE_URL}/orders`, { cache: 'no-store' }),
      fetch(`${ORDER_SERVICE_URL}/dashboard`, { cache: 'no-store' }),
      fetch(`${ANALYTICS_SERVICE_URL}/summary`, { cache: 'no-store' }),
      fetch(`${ORDER_SERVICE_URL}/admin/spike`, { cache: 'no-store' }),
      ...serviceBaseUrls.map(async ({ service, url }) => {
        try {
          const response = await fetch(`${url}/health`, { cache: 'no-store' });
          const payload = await response.json();
          return {
            service,
            healthy: response.ok,
            scenario: payload.scenario ?? 'normal',
            updatedAt: payload.updatedAt ?? new Date().toISOString(),
          } satisfies ServiceHealthSummary;
        } catch {
          return {
            service,
            healthy: false,
            scenario: 'normal',
            updatedAt: new Date().toISOString(),
          } satisfies ServiceHealthSummary;
        }
      }),
    ]);

    const [
      productsResult,
      campaignsResult,
      ordersResult,
      dashboardResult,
      analyticsResult,
      spikeResult,
      ...serviceResults
    ] = requests;

    if (productsResult.status === 'fulfilled' && productsResult.value.ok) {
      setProducts(await productsResult.value.json());
    }

    if (campaignsResult.status === 'fulfilled' && campaignsResult.value.ok) {
      setCampaigns(await campaignsResult.value.json());
    }

    if (ordersResult.status === 'fulfilled' && ordersResult.value.ok) {
      const incomingOrders = (await ordersResult.value.json()) as OrderSummary[];
      setOrders(incomingOrders);
      setSelectedOrderId((current) => {
        if (!current) {
          return incomingOrders[0]?.id ?? null;
        }
        return incomingOrders.some((order) => order.id === current)
          ? current
          : incomingOrders[0]?.id ?? null;
      });

      const previous = ordersSnapshotRef.current;
      const nextSnapshot: Record<string, SnapshotOrder> = {};
      let pulse: FlowPulse | null = null;

      for (const order of incomingOrders) {
        nextSnapshot[order.id] = {
          id: order.id,
          status: order.status,
          inventoryStatus: order.inventoryStatus,
          paymentStatus: order.paymentStatus,
          timelineCount: order.timeline.length,
        };

        const prev = previous[order.id];
        if (!prev || order.timeline.length > prev.timelineCount) {
          const latest = order.timeline[order.timeline.length - 1];
          if (!latest) {
            continue;
          }

          if (
            latest.type === 'order.created' ||
            latest.type === 'inventory.reserved' ||
            latest.type === 'payment.succeeded' ||
            latest.type === 'order.confirmed' ||
            latest.type === 'notification.sent'
          ) {
            pulse = {
              stage: latest.type,
              orderId: order.id,
              happenedAt: latest.at,
            };
          }
        }
      }

      ordersSnapshotRef.current = nextSnapshot;
      if (pulse) {
        setFlowPulse(pulse);
      }
    }

    if (dashboardResult.status === 'fulfilled' && dashboardResult.value.ok) {
      setDashboard(await dashboardResult.value.json());
    }

    if (analyticsResult.status === 'fulfilled' && analyticsResult.value.ok) {
      setAnalytics(await analyticsResult.value.json());
    }

    let spikePayload: SpikeStatus | null = null;
    if (spikeResult.status === 'fulfilled' && spikeResult.value.ok) {
      spikePayload = (await spikeResult.value.json()) as SpikeStatus;
      setSpike(spikePayload);
    }

    const servicePayloads = serviceResults
      .filter(
        (item): item is PromiseFulfilledResult<ServiceHealthSummary> =>
          item.status === 'fulfilled',
      )
      .map((item) => item.value);
    setServices(servicePayloads);

    const paymentScenario = servicePayloads.find(
      (service) => service.service === 'payment-service',
    )?.scenario;
    const notificationScenario = servicePayloads.find(
      (service) => service.service === 'notification-service',
    )?.scenario;

    setActiveScenario((current) => {
      if (paymentScenario === 'payment-slow') {
        return 'payment-slow';
      }

      if (notificationScenario === 'notification-down') {
        return 'notification-down';
      }

      if (spikePayload?.status === 'RUNNING') {
        return 'spike';
      }

      if (current === 'spike') {
        return 'spike';
      }

      return 'normal';
    });

    setLastUpdatedAt(new Date().toISOString());
  }

  useEffect(() => {
    const kickoffTimer = window.setTimeout(() => {
      void loadData();
    }, 0);
    const timer = window.setInterval(() => {
      void loadData();
    }, 2000);

    return () => {
      window.clearTimeout(kickoffTimer);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!flowPulse) {
      return;
    }

    const timer = window.setTimeout(() => {
      setFlowPulse(null);
    }, 2400);

    return () => window.clearTimeout(timer);
  }, [flowPulse]);

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage('Đang tạo chiến dịch...');

    const response = await fetch(`${ORDER_SERVICE_URL}/campaigns`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...campaignForm,
        startsAt: new Date(campaignForm.startsAt).toISOString(),
        endsAt: new Date(campaignForm.endsAt).toISOString(),
        isActive: true,
      }),
    });

    if (!response.ok) {
      setStatusMessage(await response.text());
      return;
    }

    setStatusMessage('Đã tạo chiến dịch thành công.');
    startTransition(() => {
      void loadData();
    });
  }

  async function createStorefrontOrder(product: ProductSummary) {
    setBusyProductId(product.id);
    setStorefrontMessage(`Đang gửi đơn cho ${formatProductName(product.name)}...`);

    try {
      const order = (await postJson(`${ORDER_SERVICE_URL}/orders`, {
        productId: product.id,
        quantity: 1,
        userId: `admin-cms-user-${Date.now()}`,
      })) as OrderSummary;

      setOrders((current) => [order, ...current.filter((item) => item.id !== order.id)]);
      setSelectedOrderId(order.id);
      setStorefrontMessage(
        `Đã tạo đơn ${order.id.slice(0, 8)} cho ${formatProductName(product.name)}.`,
      );
      setStatusMessage(`Đã nhận request mới từ người dùng cho ${formatProductName(product.name)}.`);
      startTransition(() => {
        void loadData();
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Chưa thể tạo đơn ở thời điểm hiện tại.';
      setStorefrontMessage(message);
    } finally {
      setBusyProductId(null);
    }
  }

  async function ensureSpikeInventory() {
    const startsAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    await postJson(`${ORDER_SERVICE_URL}/campaigns`, {
      name: `Spike Inventory ${new Date().toLocaleTimeString('vi-VN')}`,
      productId: SPIKE_PRODUCT_ID,
      productName: SPIKE_PRODUCT_NAME,
      originalPrice: SPIKE_PRODUCT_ORIGINAL_PRICE,
      salePrice: SPIKE_PRODUCT_SALE_PRICE,
      stock: spikePreparedStock,
      startsAt,
      endsAt,
      isActive: true,
    });

    return {
      productId: SPIKE_PRODUCT_ID,
      productName: SPIKE_PRODUCT_NAME,
      stock: spikePreparedStock,
    };
  }

  async function setScenario(mode: 'normal' | 'payment-slow' | 'notification-down') {
    setActionState(mode);
    setStatusMessage(`Đang áp dụng kịch bản: ${formatScenario(mode)}`);

    try {
      await postJson(`${PAYMENT_SERVICE_URL}/admin/scenario`, {
        mode: mode === 'payment-slow' ? 'payment-slow' : 'normal',
      });

      await postJson(`${NOTIFICATION_SERVICE_URL}/admin/scenario`, {
        mode: mode === 'notification-down' ? 'notification-down' : 'normal',
      });

      setActiveScenario(mode);
      setStatusMessage(`Kịch bản hiện tại: ${formatScenario(mode)}`);
      startTransition(() => {
        void loadData();
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Không thể áp kịch bản. Kiểm tra service health rồi thử lại.';
      setStatusMessage(`Lỗi áp kịch bản ${formatScenario(mode)}: ${message}`);
    } finally {
      setActionState('idle');
    }
  }

  async function runSpike() {
    setActionState('spike');
    setActiveScenario('spike');
    setStatusMessage(
      `Đang chuẩn bị nguồn hàng cho spike ${spikeRequestedUnits} đơn vị...`,
    );

    try {
      const spikeSource = await ensureSpikeInventory();

      setStatusMessage(
        `Đã chuẩn bị ${spikeSource.stock} đơn vị cho ${formatProductName(spikeSource.productName)}. Đang gửi tải thử...`,
      );

      const payload = (await postJson(`${ORDER_SERVICE_URL}/admin/spike`, {
        productId: spikeSource.productId,
        quantity: spikeSettings.quantity,
        ratePerSecond: spikeSettings.ratePerSecond,
        durationSeconds: spikeSettings.durationSeconds,
        batchIntervalMs: spikeSettings.batchIntervalMs,
      })) as {
        ratePerSecond: number;
        durationSeconds: number;
        requestedOrders: number;
      };

      setStatusMessage(
        `Spike đã chạy trên ${formatProductName(spikeSource.productName)}: ${payload.ratePerSecond} đơn/giây x ${payload.durationSeconds} giây (${payload.requestedOrders} đơn).`,
      );
      startTransition(() => {
        void loadData();
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Không thể chạy spike. Kiểm tra order-service rồi thử lại.';
      setStatusMessage(`Lỗi chạy spike: ${message}`);
    } finally {
      setActionState('idle');
    }
  }

  function selectSpikeScenario() {
    setActiveScenario('spike');
    setStatusMessage(
      `Đã chọn kịch bản Spike. Nguồn hàng sẽ được chuẩn bị tự động cho ${spikeRequestedUnits} đơn vị khi nhấn "Chạy spike ngay".`,
    );
  }

  async function prepareDemoScript() {
    setActionState('prepare');
    setSpikeSettings({ ...SPIKE_SCRIPT_PRESET });
    try {
      await setScenario('normal');
      setStatusMessage(
        `Đã đặt lại chế độ Bình thường và nạp sẵn cấu hình spike ${SPIKE_SCRIPT_PRESET.ratePerSecond}/s trong ${SPIKE_SCRIPT_PRESET.durationSeconds}s.`,
      );
    } finally {
      setActionState('idle');
    }
  }

  function applySpikeScriptPreset() {
    setSpikeSettings({ ...SPIKE_SCRIPT_PRESET });
    setStatusMessage(
      `Đã áp preset spike: ${SPIKE_SCRIPT_PRESET.ratePerSecond}/s, ${SPIKE_SCRIPT_PRESET.durationSeconds}s, interval ${SPIKE_SCRIPT_PRESET.batchIntervalMs}ms.`,
    );
  }

  async function prepareSpikeInventoryOnly() {
    setActionState('preset');
    setActiveScenario('spike');
    setStatusMessage(`Đang chuẩn bị nguồn hàng spike ${spikePreparedStock} đơn vị...`);

    try {
      const spikeSource = await ensureSpikeInventory();
      setStatusMessage(
        `Đã chuẩn bị ${spikeSource.stock} đơn vị cho ${formatProductName(spikeSource.productName)}.`,
      );
      startTransition(() => {
        void loadData();
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Không thể chuẩn bị nguồn hàng cho spike.';
      setStatusMessage(`Lỗi chuẩn bị nguồn hàng spike: ${message}`);
    } finally {
      setActionState('idle');
    }
  }

  const activeScript = scenarioScript[activeScenario];
  const stepHints = stepHintsByScenario[activeScenario];
  const selectedTimelineSet = new Set(selectedOrder?.timeline.map((item) => item.type) ?? []);

  const activeFlowCounts = new Map(flowCounters.map((item) => [item.stage, item.count]));
  const activeMonitoringPanel =
    monitoringPanels.find((panel) => panel.id === activeMonitoringTab) ?? monitoringPanels[0];

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[1680px] flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8">
      <section className="panel rounded-[2rem] px-6 py-7 sm:px-8">
        <div className="grid gap-5 xl:grid-cols-[1.35fr_0.95fr]">
          <div className="space-y-4">
            <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
              Admin CMS · Flash Sale Control Center
            </p>
            <h1 className="max-w-4xl text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
              Theo dõi luồng sự kiện flash sale và trạng thái hệ thống theo thời gian thực.
            </h1>
            <p className="max-w-4xl text-base leading-7 text-[color:var(--muted)]">
              Theo dõi luồng nhận đơn, tồn kho, thanh toán và xác nhận đơn trên cùng một màn hình;
              đồng thời mở nhanh các công cụ quan sát khi cần xem sâu hơn.
            </p>
            <div className="rounded-2xl border border-black/10 bg-white/75 px-4 py-3 text-sm text-[color:var(--muted)]">
              <p className="font-semibold text-[color:var(--foreground)]">
                Kịch bản đang bật: {formatScenario(activeScenario)}
              </p>
              <p className="mt-1">{statusMessage}</p>
              <p className="mt-1">
                Cập nhật gần nhất:{' '}
                {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString('vi-VN') : 'đang tải...'}
              </p>
            </div>
          </div>

          <div className="rounded-[1.6rem] bg-[#11192a] p-5 text-white shadow-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.35em] text-white/60">
              Tín hiệu hệ thống tức thời
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <MetricCard label="Tổng đơn" value={dashboard?.totalOrders ?? 0} />
              <MetricCard label="Đã xác nhận" value={dashboard?.confirmedOrders ?? 0} />
              <MetricCard label="Đã hủy" value={dashboard?.cancelledOrders ?? 0} />
              <MetricCard
                label="Tỷ lệ thanh toán"
                value={`${dashboard?.paymentSuccessRate ?? 0}%`}
              />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/7 p-3 text-sm text-white/85">
              <div>
                <p className="text-white/60">PENDING chờ inventory</p>
                <p className="text-xl font-semibold">{flowStats.waitingInventory}</p>
              </div>
              <div>
                <p className="text-white/60">PENDING chờ payment</p>
                <p className="text-xl font-semibold">{flowStats.waitingPayment}</p>
              </div>
              <div>
                <p className="text-white/60">Sẵn sàng confirm</p>
                <p className="text-xl font-semibold">{flowStats.readyToConfirm}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-5">
        {adminTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`panel rounded-[1.35rem] border px-4 py-4 text-left transition ${
              activeTab === tab.id
                ? 'border-[color:var(--accent)] bg-[color:var(--accent)]/10 shadow-[0_12px_30px_rgba(15,118,110,0.14)]'
                : 'border-black/10 bg-white/70 hover:-translate-y-0.5'
            }`}
          >
            <p className="text-base font-semibold">{tab.label}</p>
            <p className="mt-1 text-sm text-[color:var(--muted)]">{tab.summary}</p>
          </button>
        ))}
      </section>

      {activeTab === 'overview' && (
        <section className="panel rounded-[2rem] px-6 py-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
              Bảng theo dõi luồng event
            </p>
            <h2 className="mt-2 text-2xl font-bold">Dòng xử lý hiện tại</h2>
          </div>
          <div className="rounded-full bg-black/5 px-4 py-2 text-sm text-[color:var(--muted)]">
            {flowPulse
              ? `Mới nhất: ${flowPulse.stage} · ${flowPulse.orderId.slice(0, 8)}`
              : 'Chưa có event mới trong chu kỳ refresh hiện tại'}
          </div>
        </div>

        <div className="mt-5 grid gap-3 xl:grid-cols-5">
          {flowStages.map((stage) => {
            const count = activeFlowCounts.get(stage.id) ?? 0;
            const isPulsing = flowPulse?.stage === stage.id;
            return (
              <article
                key={stage.id}
                className={`rounded-[1.3rem] border px-4 py-4 transition ${
                  isPulsing
                    ? 'border-[color:var(--accent)] bg-[color:var(--accent)]/10 shadow-[0_0_0_1px_rgba(15,118,110,0.22)]'
                    : 'border-black/8 bg-white/75'
                }`}
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
                  {stage.id}
                </p>
                <h3 className="mt-2 text-lg font-semibold">{stage.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[color:var(--muted)]">{stage.summary}</p>
                <p className="mt-3 text-sm font-semibold text-[color:var(--foreground)]">
                  Tổng event đã qua bước này: {count}
                </p>
              </article>
            );
          })}
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <FlowCounter label="inventory.rejected" value={analytics?.inventoryRejected ?? 0} />
          <FlowCounter label="payment.failed" value={analytics?.paymentFailed ?? 0} />
          <FlowCounter label="order.cancelled" value={analytics?.orderCancelled ?? 0} />
          <FlowCounter label="notification.sent" value={analytics?.notificationSent ?? 0} />
        </div>
        </section>
      )}

      {activeTab === 'scenarios' && (
        <section className="panel rounded-[2rem] px-6 py-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                Kịch bản vận hành
              </p>
              <h2 className="mt-2 text-2xl font-bold">Chọn chế độ xử lý và theo dõi phản ứng hệ thống</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void prepareDemoScript()}
                className="rounded-full bg-[color:var(--accent)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[color:var(--accent-strong)]"
              >
                Đặt lại mặc định
              </button>
              <button
                type="button"
                onClick={applySpikeScriptPreset}
                className="rounded-full border border-black/15 bg-white/80 px-4 py-2 text-sm font-semibold"
              >
                Dùng preset spike
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-4 xl:grid-cols-[1.04fr_0.96fr]">
            <article className="rounded-[1.35rem] border border-black/10 bg-white/80 px-4 py-4">
              <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
                Chọn nhanh
              </p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <ScenarioButton
                  title="1) Bình thường"
                  tone="teal"
                  active={activeScenario === 'normal'}
                  disabled={isActionRunning}
                  loading={actionState === 'normal'}
                  description="Xem luồng đầy đủ từ tạo đơn đến xác nhận."
                  onClick={() => void setScenario('normal')}
                />
                <ScenarioButton
                  title="2) Spike"
                  tone="amber"
                  active={activeScenario === 'spike'}
                  disabled={isActionRunning}
                  loading={false}
                  description="Bật chế độ tải cao và chạy burst đơn hàng."
                  onClick={selectSpikeScenario}
                />
                <ScenarioButton
                  title="3) Payment slow"
                  tone="slate"
                  active={activeScenario === 'payment-slow'}
                  disabled={isActionRunning}
                  loading={actionState === 'payment-slow'}
                  description="Thanh toán chậm nhưng hệ thống vẫn tiếp tục nhận đơn."
                  onClick={() => void setScenario('payment-slow')}
                />
                <ScenarioButton
                  title="4) Notification down"
                  tone="orange"
                  active={activeScenario === 'notification-down'}
                  disabled={isActionRunning}
                  loading={actionState === 'notification-down'}
                  description="Service phụ lỗi nhưng luồng chính vẫn tiếp tục."
                  onClick={() => void setScenario('notification-down')}
                />
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-3">
                <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                  <p className="text-xs text-[color:var(--muted)]">Mode hiện tại</p>
                  <p className="mt-1 font-semibold">{activeScript.title}</p>
                </div>
                <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                  <p className="text-xs text-[color:var(--muted)]">Mục tiêu</p>
                  <p className="mt-1 text-sm leading-6">{activeScript.objective}</p>
                </div>
                <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                  <p className="text-xs text-[color:var(--muted)]">Kỳ vọng</p>
                  <p className="mt-1 text-sm leading-6">{activeScript.expected}</p>
                </div>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('storefront')}
                  className="rounded-xl border border-black/10 bg-white/75 px-3 py-3 text-left text-sm transition hover:-translate-y-0.5"
                >
                  <p className="font-semibold">Sang tab Storefront</p>
                  <p className="mt-1 text-xs text-[color:var(--muted)]">
                    Tạo request mua hàng ngay trong Admin CMS
                  </p>
                </button>
                {activeScript.observe.map((target) => (
                  <a
                    key={`${activeScenario}-${target.label}`}
                    href={target.href}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl border border-black/10 bg-white/75 px-3 py-3 text-sm transition hover:-translate-y-0.5"
                  >
                    <p className="font-semibold">Mở {target.label}</p>
                    <p className="mt-1 text-xs text-[color:var(--muted)]">{target.href}</p>
                  </a>
                ))}
              </div>
            </article>

            <article className="rounded-[1.35rem] border border-black/10 bg-white/80 px-4 py-4">
              <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
                Tiến trình hiện tại
              </p>
              <h3 className="mt-2 text-xl font-bold">Các mốc đã ghi nhận</h3>
              <div className="mt-4 grid gap-2">
                {stepHints.map((hint) => {
                  const done = selectedTimelineSet.has(hint.stage);
                  return (
                    <div
                      key={hint.key}
                      className={`rounded-xl border px-3 py-3 ${
                        done
                          ? 'border-emerald-300 bg-emerald-50/80'
                          : 'border-black/10 bg-white/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-semibold">{hint.title}</p>
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs ${
                            done
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-black/5 text-[color:var(--muted)]'
                          }`}
                        >
                          {done ? 'Đã thấy' : 'Chờ'}
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-[color:var(--foreground)]/90">{hint.say}</p>
                      <p className="mt-1 text-xs text-[color:var(--muted)]">{hint.focus}</p>
                    </div>
                  );
                })}
              </div>
            </article>
          </div>

          <div className="mt-5 grid gap-4 xl:grid-cols-[1.04fr_0.96fr]">
            <article className="rounded-[1.35rem] border border-black/10 bg-white/80 px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
                    Spike
                  </p>
                  <h3 className="mt-2 text-xl font-bold">Thiết lập tải thử</h3>
                </div>
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                  API {ORDER_SERVICE_URL}/admin/spike
                </span>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-3">
                <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                  <p className="text-xs text-[color:var(--muted)]">Nguồn hàng spike</p>
                  <p className="mt-1 font-semibold">{formatProductName(SPIKE_PRODUCT_NAME)}</p>
                </div>
                <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                  <p className="text-xs text-[color:var(--muted)]">Cần cho lần chạy này</p>
                  <p className="mt-1 font-semibold">{spikeRequestedUnits} đơn vị</p>
                </div>
                <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                  <p className="text-xs text-[color:var(--muted)]">Hiện có</p>
                  <p className="mt-1 font-semibold">
                    {spikeSourceProduct?.availableStock ?? 0} đơn vị
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Field
                  label="Rate / giây"
                  value={String(spikeSettings.ratePerSecond)}
                  disabled={isActionRunning}
                  onChange={(value) =>
                    setSpikeSettings((current) => ({
                      ...current,
                      ratePerSecond: safeParseNumber(value, current.ratePerSecond),
                    }))
                  }
                />
                <Field
                  label="Thời lượng (giây)"
                  value={String(spikeSettings.durationSeconds)}
                  disabled={isActionRunning}
                  onChange={(value) =>
                    setSpikeSettings((current) => ({
                      ...current,
                      durationSeconds: safeParseNumber(value, current.durationSeconds),
                    }))
                  }
                />
                <Field
                  label="Batch interval"
                  value={String(spikeSettings.batchIntervalMs)}
                  disabled={isActionRunning}
                  onChange={(value) =>
                    setSpikeSettings((current) => ({
                      ...current,
                      batchIntervalMs: safeParseNumber(value, current.batchIntervalMs),
                    }))
                  }
                />
                <Field
                  label="Quantity"
                  value={String(spikeSettings.quantity)}
                  disabled={isActionRunning}
                  onChange={(value) =>
                    setSpikeSettings((current) => ({
                      ...current,
                      quantity: safeParseNumber(value, current.quantity),
                    }))
                  }
                />
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void prepareSpikeInventoryOnly()}
                  disabled={isActionRunning}
                  className="rounded-full border border-black/15 bg-white/90 px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {actionState === 'preset' ? 'Đang chuẩn bị nguồn hàng...' : 'Chuẩn bị nguồn hàng'}
                </button>
                <button
                  type="button"
                  onClick={applySpikeScriptPreset}
                  disabled={isActionRunning}
                  className="rounded-full border border-black/15 bg-white/90 px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Preset 500/s · 6s
                </button>
                <button
                  type="button"
                  onClick={() => void runSpike()}
                  disabled={isActionRunning}
                  className="rounded-full bg-[color:var(--accent)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[color:var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {actionState === 'spike' ? 'Đang gửi spike...' : 'Chạy spike ngay'}
                </button>
              </div>
            </article>

            <article className="rounded-[1.35rem] border border-black/10 bg-white/80 px-4 py-4">
              <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
                Spike job
              </p>
              <h3 className="mt-2 text-xl font-bold">Trạng thái hiện tại</h3>
              {spike ? (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                    <p className="text-xs text-[color:var(--muted)]">Job</p>
                    <p className="mt-1 font-semibold">
                      {spike.jobId ? spike.jobId.slice(0, 8) : 'chưa có'}
                    </p>
                  </div>
                  <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                    <p className="text-xs text-[color:var(--muted)]">Trạng thái</p>
                    <p className="mt-1 font-semibold">{formatSpikeStatus(spike.status)}</p>
                  </div>
                  <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                    <p className="text-xs text-[color:var(--muted)]">Đơn đã nhận</p>
                    <p className="mt-1 font-semibold">
                      {spike.acceptedOrders}/{spike.requestedOrders}
                    </p>
                  </div>
                  <div className="rounded-[1rem] border border-black/10 bg-black/5 px-3 py-3">
                    <p className="text-xs text-[color:var(--muted)]">Đơn lỗi</p>
                    <p className="mt-1 font-semibold">{spike.failedOrders}</p>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-sm text-[color:var(--muted)]">Đang tải trạng thái spike...</p>
              )}
            </article>
          </div>
        </section>
      )}

      {activeTab === 'overview' && (
        <section className="grid gap-6 xl:grid-cols-[0.96fr_1.04fr]">
          <div className="space-y-6">
            <form onSubmit={createCampaign} className="panel rounded-[1.8rem] px-6 py-6">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                    Chiến dịch
                  </p>
                  <h2 className="mt-2 text-2xl font-bold">Tạo chiến dịch mới</h2>
                </div>
                <span className="text-sm text-[color:var(--muted)]">
                  {campaigns.length} chiến dịch
                </span>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <Field
                  label="Tên chiến dịch"
                  value={campaignForm.name}
                  onChange={(value) =>
                    setCampaignForm((current) => ({ ...current, name: value }))
                  }
                />
                <Field
                  label="Tên sản phẩm"
                  value={campaignForm.productName}
                  onChange={(value) =>
                    setCampaignForm((current) => ({ ...current, productName: value }))
                  }
                />
                <Field
                  label="Giá gốc"
                  value={campaignForm.originalPrice}
                  onChange={(value) =>
                    setCampaignForm((current) => ({ ...current, originalPrice: value }))
                  }
                />
                <Field
                  label="Giá sale"
                  value={campaignForm.salePrice}
                  onChange={(value) =>
                    setCampaignForm((current) => ({ ...current, salePrice: value }))
                  }
                />
                <Field
                  label="Tồn kho"
                  value={campaignForm.stock}
                  onChange={(value) =>
                    setCampaignForm((current) => ({ ...current, stock: value }))
                  }
                />
                <Field
                  label="Bắt đầu"
                  type="datetime-local"
                  value={campaignForm.startsAt}
                  onChange={(value) =>
                    setCampaignForm((current) => ({ ...current, startsAt: value }))
                  }
                />
                <Field
                  label="Kết thúc"
                  type="datetime-local"
                  value={campaignForm.endsAt}
                  onChange={(value) =>
                    setCampaignForm((current) => ({ ...current, endsAt: value }))
                  }
                />
              </div>

              <button className="mt-5 rounded-full bg-[color:var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[color:var(--accent-strong)]">
                Lưu chiến dịch
              </button>

              <div className="mt-5 space-y-2.5">
                {campaigns.slice(0, 4).map((campaign) => (
                  <div
                    key={campaign.id}
                    className="rounded-[1rem] border border-black/10 bg-white/70 px-4 py-3 text-sm"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold">{campaign.name}</p>
                      <span className="rounded-full bg-black/5 px-3 py-1 text-xs">
                        {campaign.isActive ? 'ĐANG BẬT' : 'TẠM DỪNG'}
                      </span>
                    </div>
                    <p className="mt-1 text-[color:var(--muted)]">
                      Giá sale ${campaign.salePrice} · Tồn kho {campaign.stock}
                    </p>
                  </div>
                ))}
              </div>
            </form>

            <section className="panel rounded-[1.8rem] px-6 py-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                    Liên kết nhanh
                  </p>
                  <h2 className="mt-2 text-2xl font-bold">Đi đến các công cụ quan sát</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('monitoring')}
                  className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold"
                >
                  Sang tab Monitoring
                </button>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {toolLinks.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-[1.2rem] border border-black/10 bg-white/70 px-4 py-4 transition hover:-translate-y-0.5"
                  >
                    <p className="font-semibold">{link.label}</p>
                    <p className="mt-2 text-sm text-[color:var(--muted)]">{link.href}</p>
                  </a>
                ))}
              </div>
            </section>
          </div>

          <section className="panel rounded-[1.8rem] px-6 py-6">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                  Dịch vụ
                </p>
                <h2 className="mt-2 text-2xl font-bold">Sức khỏe service hiện tại</h2>
              </div>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {services.map((service) => (
                <div
                  key={service.service}
                  className="rounded-[1.2rem] border border-black/10 bg-white/70 px-4 py-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-semibold">{formatServiceName(service.service)}</p>
                    <span
                      className={`rounded-full px-3 py-1 text-xs ${
                        service.healthy
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-orange-100 text-orange-700'
                      }`}
                    >
                      {service.healthy ? 'ỔN ĐỊNH' : 'MẤT KẾT NỐI'}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[color:var(--muted)]">
                    Kịch bản: {formatScenario(service.scenario)}
                  </p>
                  <p className="text-sm text-[color:var(--muted)]">
                    Cập nhật: {new Date(service.updatedAt).toLocaleTimeString('vi-VN')}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </section>
      )}

      {activeTab === 'monitoring' && (
        <section className="grid gap-6 xl:grid-cols-[0.88fr_1.12fr]">
          <div className="space-y-6">
            <section className="panel rounded-[1.8rem] px-6 py-6">
              <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                Công cụ quan sát
              </p>
              <h2 className="mt-2 text-2xl font-bold">Chọn công cụ theo đúng mục cần kiểm tra</h2>
              <p className="mt-2 text-sm leading-6 text-[color:var(--muted)]">
                Mỗi công cụ có một khung xem nhanh ngay trong Admin CMS. Khi cần thao tác chi tiết,
                mở công cụ ở tab mới.
              </p>

              <div className="mt-4 grid gap-3">
                {monitoringPanels.map((panel) => (
                  <button
                    key={panel.id}
                    type="button"
                    onClick={() => setActiveMonitoringTab(panel.id)}
                    className={`rounded-[1.2rem] border px-4 py-4 text-left transition ${
                      activeMonitoringTab === panel.id
                        ? 'border-[color:var(--accent)] bg-[color:var(--accent)]/10'
                        : 'border-black/10 bg-white/75 hover:-translate-y-0.5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold">{panel.label}</p>
                      <span className="rounded-full bg-black/5 px-3 py-1 text-xs">
                        Xem nhanh
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-[color:var(--muted)]">{panel.short}</p>
                  </button>
                ))}
              </div>

              <div className="mt-4 rounded-[1.2rem] border border-black/10 bg-black/[0.04] px-4 py-4">
                  <p className="text-sm font-semibold">
                    Mục cần theo dõi trong {activeMonitoringPanel.label}
                  </p>
                <div className="mt-3 grid gap-2">
                  {activeMonitoringPanel.watch.map((item) => (
                    <div
                      key={`${activeMonitoringPanel.id}-${item}`}
                      className="rounded-xl bg-white/80 px-3 py-2 text-sm text-[color:var(--muted)]"
                    >
                      {item}
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a
                    href={activeMonitoringPanel.href}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full bg-[color:var(--accent)] px-4 py-2 text-sm font-semibold text-white"
                  >
                    Mở {activeMonitoringPanel.label}
                  </a>
                  <button
                    type="button"
                    onClick={() => setActiveTab('storefront')}
                    className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold"
                  >
                    Sang tab Storefront
                  </button>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {activeMonitoringPanel.links.map((link) => (
                    <a
                      key={`${activeMonitoringPanel.id}-${link.label}`}
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full border border-black/10 bg-white px-3 py-2 text-xs font-semibold"
                    >
                      {link.label}
                    </a>
                  ))}
                </div>
              </div>
            </section>

            <section className="panel rounded-[1.8rem] px-6 py-6">
              <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                Service health
              </p>
              <div className="mt-4 grid gap-3">
                {services.map((service) => (
                  <div
                    key={`${activeMonitoringTab}-${service.service}`}
                    className="rounded-[1.1rem] border border-black/10 bg-white/75 px-4 py-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold">{formatServiceName(service.service)}</p>
                      <span
                        className={`rounded-full px-3 py-1 text-xs ${
                          service.healthy
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-orange-100 text-orange-700'
                        }`}
                      >
                        {service.healthy ? 'OK' : 'DOWN'}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[color:var(--muted)]">
                      Mode: {formatScenario(service.scenario)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="panel rounded-[1.8rem] px-6 py-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                  Màn hình xem nhanh
                </p>
                <h2 className="mt-2 text-2xl font-bold">{activeMonitoringPanel.label}</h2>
                <p className="mt-2 text-sm text-[color:var(--muted)]">
                  Khung mô phỏng giao diện của công cụ, kèm liên kết mở trang thật.
                </p>
              </div>
              <a
                href={activeMonitoringPanel.href}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold"
              >
                Mở công cụ
              </a>
            </div>

            <div className="mt-5">
              <MonitoringPreview
                panel={activeMonitoringPanel}
                flowCounters={flowCounters}
                services={services}
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {activeMonitoringPanel.links.map((link) => (
                <a
                  key={`preview-${activeMonitoringPanel.id}-${link.label}`}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold"
                >
                  Mở: {link.label}
                </a>
              ))}
            </div>
          </section>
        </section>
      )}

      {activeTab === 'storefront' && (
        <section className="grid gap-6 xl:grid-cols-[1.12fr_0.88fr]">
          <div className="space-y-6">
            <section className="panel rounded-[1.8rem] px-6 py-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                    Góc người dùng
                  </p>
                  <h2 className="mt-2 text-2xl font-bold">
                    Tạo request mua hàng trực tiếp từ Admin CMS
                  </h2>
                  <p className="mt-2 max-w-3xl text-sm leading-6 text-[color:var(--muted)]">
                    Tab này đóng vai storefront: chọn sản phẩm, bấm mua và gửi request thật tới
                    `POST /orders`. Sau đó chuyển sang tab Đơn hàng hoặc Monitoring để theo dõi
                    luồng xử lý.
                  </p>
                </div>
                <div className="grid min-w-[240px] gap-3 rounded-[1.4rem] bg-[#17212b] p-4 text-white">
                  <div>
                    <p className="text-xs uppercase tracking-[0.25em] text-white/55">Tổng đơn</p>
                    <p className="mt-2 text-3xl font-semibold">{dashboard?.totalOrders ?? 0}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-[1rem] bg-white/8 p-3">
                      <p className="text-xs text-white/55">Đã xác nhận</p>
                      <p className="mt-2 text-2xl font-semibold">
                        {dashboard?.confirmedOrders ?? 0}
                      </p>
                    </div>
                    <div className="rounded-[1rem] bg-white/8 p-3">
                      <p className="text-xs text-white/55">Đã hủy</p>
                      <p className="mt-2 text-2xl font-semibold">
                        {dashboard?.cancelledOrders ?? 0}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="panel rounded-[1.8rem] px-6 py-6">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                    Danh sách sản phẩm
                  </p>
                  <h3 className="mt-2 text-2xl font-bold">Bấm mua để tạo đơn mới</h3>
                </div>
                <p className="max-w-xl text-right text-sm text-[color:var(--muted)]">
                  {storefrontMessage}
                </p>
              </div>

              {products.length > 0 ? (
                <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {products.map((product) => (
                    <article
                      key={product.id}
                      className="rounded-[1.5rem] border border-black/10 bg-white/80 px-5 py-5 transition hover:-translate-y-1"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-[color:var(--accent)]">
                            Flash Sale
                          </p>
                          <h4 className="mt-2 text-2xl font-semibold">
                            {formatProductName(product.name)}
                          </h4>
                        </div>
                        <span className="rounded-full bg-black/5 px-3 py-1 text-xs text-[color:var(--muted)]">
                          Còn {product.availableStock}
                        </span>
                      </div>
                      <div className="mt-6 flex items-end justify-between gap-4">
                        <div>
                          <p className="text-sm text-[color:var(--muted)] line-through">
                            ${product.originalPrice}
                          </p>
                          <p className="text-4xl font-semibold text-[color:var(--accent)]">
                            ${product.salePrice}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void createStorefrontOrder(product)}
                          disabled={busyProductId === product.id || product.availableStock <= 0}
                          className="rounded-full bg-[color:var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[color:var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {product.availableStock <= 0
                            ? 'Hết hàng'
                            : busyProductId === product.id
                              ? 'Đang gửi...'
                              : 'Mua ngay'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="mt-5 text-sm text-[color:var(--muted)]">
                  Đang tải danh sách sản phẩm...
                </p>
              )}
            </section>
          </div>

          <div className="space-y-6">
            <section className="panel rounded-[1.8rem] px-6 py-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                    Đơn mới nhất
                  </p>
                  <h3 className="mt-2 text-2xl font-bold">Phản hồi gần nhất từ hệ thống</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold"
                >
                  Sang tab Đơn hàng
                </button>
              </div>

              {storefrontOrder ? (
                <div className="mt-4 space-y-4">
                  <div className="rounded-[1.2rem] bg-black/5 p-4">
                    <p className="text-sm text-[color:var(--muted)]">Mã đơn hàng</p>
                    <p className="mt-1 break-all text-lg font-semibold">{storefrontOrder.id}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-[1.2rem] bg-black/5 p-4">
                      <p className="text-[color:var(--muted)]">Trạng thái</p>
                      <p className="mt-2 text-xl font-semibold">
                        {formatOrderStatus(storefrontOrder.status)}
                      </p>
                    </div>
                    <div className="rounded-[1.2rem] bg-black/5 p-4">
                      <p className="text-[color:var(--muted)]">Sản phẩm</p>
                      <p className="mt-2 text-lg font-semibold">
                        {formatProductName(storefrontOrder.productName)}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {storefrontOrder.timeline.slice(-5).map((item, index) => (
                      <div
                        key={`${storefrontOrder.id}-${item.type}-${item.at}-${index}`}
                        className="rounded-[1.1rem] border border-black/10 bg-white/75 px-4 py-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="font-mono text-xs uppercase tracking-[0.28em] text-[color:var(--accent)]">
                            {item.type}
                          </p>
                          <p className="text-xs text-[color:var(--muted)]">
                            {new Date(item.at).toLocaleTimeString('vi-VN')}
                          </p>
                        </div>
                        <p className="mt-2 text-sm text-[color:var(--foreground)]/86">
                          {formatTimelineMessage(storefrontOrder, item)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-sm leading-7 text-[color:var(--muted)]">
                  Chưa có đơn nào được tạo từ tab này. Bấm mua một sản phẩm để gửi request vào hệ
                  thống.
                </p>
              )}
            </section>

            <section className="panel rounded-[1.8rem] px-6 py-6">
              <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                Bước tiếp theo
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold"
                >
                  Xem timeline đơn
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('monitoring')}
                  className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold"
                >
                  Xem monitoring
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('scenarios')}
                  className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-semibold"
                >
                  Chạy kịch bản
                </button>
              </div>
            </section>
          </div>
        </section>
      )}

      {activeTab === 'orders' && (
        <section className="grid gap-6 xl:grid-cols-[1.03fr_0.97fr]">
        <div className="panel rounded-[1.8rem] px-6 py-6">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                Đơn hàng realtime
              </p>
              <h2 className="mt-2 text-2xl font-bold">Bảng vận hành 2 giây / lần</h2>
            </div>
            <span className="text-sm text-[color:var(--muted)]">{orders.length} đơn gần nhất</span>
          </div>

          <div className="mt-5 space-y-3">
            {orders.slice(0, 12).map((order) => {
              const pendingReason =
                order.status === 'PENDING'
                  ? describePending(order)
                  : order.status === 'CONFIRMED'
                    ? 'Core flow hoàn tất.'
                    : 'Đơn đã dừng vì một bước lõi không thành công.';

              return (
                <button
                  key={order.id}
                  onClick={() => setSelectedOrderId(order.id)}
                  className={`w-full rounded-[1.2rem] border px-4 py-4 text-left transition ${
                    selectedOrder?.id === order.id
                      ? 'border-[color:var(--accent)] bg-[color:var(--accent)]/8'
                      : 'border-black/10 bg-white/75 hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="font-semibold">{formatProductName(order.productName)}</p>
                    <span className="rounded-full bg-black/5 px-3 py-1 text-xs">
                      {formatOrderStatus(order.status)}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-[color:var(--muted)]">{order.id}</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-[color:var(--muted)]">
                    <span>Tồn kho: {formatInventoryStatus(order.inventoryStatus)}</span>
                    <span>Thanh toán: {formatPaymentStatus(order.paymentStatus)}</span>
                    <span>Timeline: {order.timeline.length} mốc</span>
                    <span>Cập nhật: {new Date(order.updatedAt).toLocaleTimeString('vi-VN')}</span>
                  </div>
                  <p className="mt-2 text-sm text-[color:var(--muted)]">{pendingReason}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="panel rounded-[1.8rem] px-6 py-6">
          <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
            Timeline đơn đang chọn
          </p>
          {selectedOrder ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-[1.2rem] bg-black/5 p-4">
                <p className="text-sm text-[color:var(--muted)]">Mã đơn</p>
                <p className="mt-1 break-all text-base font-semibold">{selectedOrder.id}</p>
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-[color:var(--muted)]">
                  <span className="rounded-full bg-white/70 px-3 py-1">
                    {formatOrderStatus(selectedOrder.status)}
                  </span>
                  <span className="rounded-full bg-white/70 px-3 py-1">
                    inventory: {formatInventoryStatus(selectedOrder.inventoryStatus)}
                  </span>
                  <span className="rounded-full bg-white/70 px-3 py-1">
                    payment: {formatPaymentStatus(selectedOrder.paymentStatus)}
                  </span>
                </div>
              </div>

              {selectedOrder.timeline.map((item, index) => (
                <div
                  key={`${item.type}-${item.at}-${index}`}
                  className="rounded-[1.1rem] border border-black/10 bg-white/75 px-4 py-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-mono text-xs uppercase tracking-[0.28em] text-[color:var(--accent)]">
                      {item.type}
                    </p>
                    <p className="text-xs text-[color:var(--muted)]">
                      {new Date(item.at).toLocaleTimeString('vi-VN')}
                    </p>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-[color:var(--foreground)]/86">
                    {formatTimelineMessage(selectedOrder, item)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm leading-7 text-[color:var(--muted)]">
              Chưa có đơn. Hãy chạy kịch bản bình thường từ storefront hoặc bật spike để tạo dữ liệu.
            </p>
          )}
        </div>
        </section>
      )}
    </main>
  );
}

function MetricCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-[1rem] bg-white/8 p-3.5">
      <p className="text-xs text-white/60">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

function FlowCounter({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[1rem] border border-black/10 bg-white/75 px-4 py-3">
      <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[color:var(--muted)]">
        {label}
      </p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}

function MonitoringPreview({
  panel,
  flowCounters,
  services,
}: {
  panel: (typeof monitoringPanels)[number];
  flowCounters: { stage: string; count: number }[];
  services: ServiceHealthSummary[];
}) {
  const healthyServices = services.filter((service) => service.healthy).length;

  if (panel.id === 'grafana') {
    return (
      <div className="overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#171b22] text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-full bg-orange-500/90" />
            <div>
              <p className="text-sm font-semibold">Flash Sale MVP</p>
              <p className="text-xs text-white/50">API and Service dashboard</p>
            </div>
          </div>
          <div className="rounded-full bg-white/10 px-3 py-1 text-xs">Grafana</div>
        </div>
        <div className="grid gap-3 p-5 md:grid-cols-3">
          <div className="rounded-[1.1rem] border border-white/8 bg-white/5 p-4">
            <p className="text-sm text-white/60">Healthy Targets</p>
            <p className="mt-3 text-6xl font-semibold text-[#7ad36b]">{healthyServices}</p>
          </div>
          <div className="rounded-[1.1rem] border border-white/8 bg-white/5 p-4">
            <p className="text-sm text-white/60">Payment Slow Pressure</p>
            <p className="mt-3 text-6xl font-semibold text-[#7ad36b]">
              {flowCounters.find((item) => item.stage === 'payment.succeeded')?.count ?? 0}
            </p>
          </div>
          <div className="rounded-[1.1rem] border border-white/8 bg-white/5 p-4">
            <p className="text-sm text-white/60">Notification Sent</p>
            <p className="mt-3 text-6xl font-semibold text-[#7ad36b]">
              {flowCounters.find((item) => item.stage === 'notification.sent')?.count ?? 0}
            </p>
          </div>
        </div>
        <div className="px-5 pb-5">
          <div className="rounded-[1.1rem] border border-white/8 bg-white/5 p-4">
            <p className="text-sm text-white/60">Service Event Throughput</p>
            <div className="mt-6 flex h-56 items-end gap-3">
              {flowCounters.map((item, index) => (
                <div key={item.stage} className="flex min-w-0 flex-1 flex-col items-center gap-3">
                  <div
                    className={`w-full rounded-t-xl ${
                      ['bg-[#7ad36b]', 'bg-[#facc15]', 'bg-[#60a5fa]', 'bg-[#c084fc]', 'bg-[#fb7185]'][index % 5]
                    }`}
                    style={{ height: `${Math.max(item.count * 10, 14)}px` }}
                  />
                  <p className="text-center text-[11px] text-white/55">{item.stage}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (panel.id === 'kafka') {
    return (
      <div className="overflow-hidden rounded-[1.6rem] border border-black/20 bg-[#17191d] text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <p className="text-sm font-semibold">UI for Apache Kafka</p>
            <p className="text-xs text-white/45">Cluster flash-sale</p>
          </div>
          <div className="rounded-full bg-[#675cff] px-3 py-1 text-xs font-semibold">Kafka UI</div>
        </div>
        <div className="grid min-h-[560px] grid-cols-[180px_1fr]">
          <aside className="border-r border-white/8 px-4 py-4 text-sm text-white/70">
            <div className="space-y-2">
              <div className="rounded-lg px-3 py-2">Dashboard</div>
              <div className="rounded-lg bg-white/6 px-3 py-2 text-white">Topics</div>
              <div className="rounded-lg px-3 py-2">Consumers</div>
            </div>
          </aside>
          <div className="px-4 py-4">
            <div className="rounded-xl border border-white/8 bg-[#1f2329] px-4 py-3 text-sm text-white/45">
              Search by topic name
            </div>
            <div className="mt-4 overflow-hidden rounded-[1rem] border border-white/8">
              <div className="grid grid-cols-[1.6fr_0.8fr_1fr] border-b border-white/8 bg-white/5 px-4 py-3 text-xs uppercase tracking-[0.18em] text-white/45">
                <span>Topic</span>
                <span>Partitions</span>
                <span>Messages</span>
              </div>
              {flowCounters.map((item) => (
                <div
                  key={item.stage}
                  className="grid grid-cols-[1.6fr_0.8fr_1fr] border-b border-white/8 px-4 py-3 text-sm last:border-b-0"
                >
                  <span className="font-semibold">{item.stage}</span>
                  <span className="text-white/70">3</span>
                  <span className="text-white/70">{item.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (panel.id === 'jaeger') {
    return (
      <div className="overflow-hidden rounded-[1.6rem] border border-black/10 bg-[#f7f5f1] text-[#151515] shadow-xl">
        <div className="flex items-center justify-between bg-[#151515] px-5 py-4 text-white">
          <div className="flex items-center gap-5 text-sm">
            <span className="font-semibold">JAEGER UI</span>
            <span>Search</span>
            <span>Compare</span>
            <span>Monitor</span>
          </div>
          <div className="rounded-full bg-white/10 px-3 py-1 text-xs">Trace Timeline</div>
        </div>
        <div className="border-b border-black/10 px-5 py-4">
          <p className="text-xl font-semibold">order-service: POST /orders</p>
          <p className="mt-1 text-sm text-black/55">Trace của một đơn hàng đi qua nhiều service</p>
        </div>
        <div className="space-y-4 px-5 py-5">
          {services.map((service, index) => (
            <div key={service.service} className="grid grid-cols-[220px_1fr] items-center gap-4">
              <div>
                <p className="text-sm font-semibold">{service.service}</p>
                <p className="text-xs text-black/50">{service.healthy ? 'healthy path' : 'problem detected'}</p>
              </div>
              <div className="relative h-9 rounded-full bg-black/6">
                <div
                  className="absolute top-1/2 h-4 -translate-y-1/2 rounded-full bg-[#f7c989]"
                  style={{
                    left: `${index * 9}%`,
                    width: `${Math.max(18, 58 - index * 6)}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#111827] text-white shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div>
          <p className="text-sm font-semibold">Portainer</p>
          <p className="text-xs text-white/50">Containers and stack status</p>
        </div>
        <div className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300">
          Docker
        </div>
      </div>
      <div className="grid gap-3 p-5 md:grid-cols-2">
        {services.map((service) => (
          <div
            key={service.service}
            className="rounded-[1.1rem] border border-white/8 bg-white/5 px-4 py-4"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold">{service.service}</p>
              <span
                className={`rounded-full px-3 py-1 text-xs ${
                  service.healthy
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-orange-500/20 text-orange-300'
                }`}
              >
                {service.healthy ? 'running' : 'degraded'}
              </span>
            </div>
            <p className="mt-2 text-sm text-white/55">Scenario: {formatScenario(service.scenario)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  disabled?: boolean;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="text-[color:var(--muted)]">{label}</span>
      <input
        type={type}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-full rounded-2xl border border-black/10 bg-white/85 px-4 py-2.5 text-base outline-none transition focus:border-[color:var(--accent)] disabled:cursor-not-allowed disabled:bg-black/5 disabled:text-[color:var(--muted)]"
      />
    </label>
  );
}

function ScenarioButton({
  title,
  description,
  tone,
  active,
  disabled,
  loading,
  onClick,
}: {
  title: string;
  description: string;
  tone: 'teal' | 'amber' | 'slate' | 'orange';
  active: boolean;
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
}) {
  const toneClass = {
    teal: 'bg-emerald-100 text-emerald-900',
    amber: 'bg-amber-100 text-amber-900',
    slate: 'bg-slate-200 text-slate-900',
    orange: 'bg-orange-100 text-orange-900',
  }[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-[1.2rem] px-4 py-4 text-left transition hover:-translate-y-0.5 ${toneClass} ${
        active ? 'ring-2 ring-offset-2 ring-[color:var(--accent)]' : ''
      } ${disabled ? 'cursor-not-allowed opacity-70' : ''}`}
    >
      <p className="font-semibold">{loading ? `${title} · đang áp dụng...` : title}</p>
      <p className="mt-2 text-sm opacity-85">{description}</p>
    </button>
  );
}

function describePending(order: OrderSummary) {
  if (order.inventoryStatus === 'PENDING') {
    return 'Đơn mới, đang chờ inventory-service xử lý order.created.';
  }

  if (order.inventoryStatus === 'RESERVED' && order.paymentStatus === 'PENDING') {
    return 'Tồn kho đã giữ xong, đang chờ payment-service xử lý.';
  }

  if (order.inventoryStatus === 'RESERVED' && order.paymentStatus === 'SUCCEEDED') {
    return 'Đã có inventory + payment, order-service sẽ chốt CONFIRMED.';
  }

  return 'Đơn đang chờ xử lý ở downstream services.';
}

function formatServiceName(service: string) {
  return (
    {
      'order-service': 'Dịch vụ đơn hàng',
      'inventory-service': 'Dịch vụ tồn kho',
      'payment-service': 'Dịch vụ thanh toán',
      'notification-service': 'Dịch vụ thông báo',
      'analytics-service': 'Dịch vụ analytics',
    }[service] ?? service
  );
}

function formatScenario(mode: string) {
  return (
    {
      normal: 'Bình thường',
      spike: 'Spike traffic',
      'payment-slow': 'Thanh toán chậm',
      'notification-down': 'Notification lỗi',
    }[mode] ?? mode
  );
}

function formatSpikeStatus(status: SpikeStatus['status']) {
  return (
    {
      IDLE: 'Chưa chạy',
      RUNNING: 'Đang chạy',
      COMPLETED: 'Hoàn tất',
      FAILED: 'Lỗi',
    }[status] ?? status
  );
}

function formatOrderStatus(status: OrderSummary['status']) {
  return (
    {
      PENDING: 'Đang chờ',
      CONFIRMED: 'Đã xác nhận',
      CANCELLED: 'Đã hủy',
    }[status] ?? status
  );
}

function formatInventoryStatus(status: OrderSummary['inventoryStatus']) {
  return (
    {
      PENDING: 'Chờ giữ',
      RESERVED: 'Đã giữ',
      REJECTED: 'Từ chối',
    }[status] ?? status
  );
}

function formatPaymentStatus(status: OrderSummary['paymentStatus']) {
  return (
    {
      PENDING: 'Chờ xử lý',
      SUCCEEDED: 'Thành công',
      FAILED: 'Thất bại',
    }[status] ?? status
  );
}

function formatTimelineMessage(
  order: OrderSummary,
  item: OrderSummary['timeline'][number],
) {
  switch (item.type) {
    case 'order.created':
      return `Đơn hàng đã được tạo cho ${order.quantity} x ${formatProductName(order.productName)}.`;
    case 'inventory.reserved':
      return 'Tồn kho đã được giữ thành công.';
    case 'inventory.rejected':
      return item.message === 'Không đủ tồn kho'
        ? 'Không đủ tồn kho để giữ hàng.'
        : item.message;
    case 'payment.succeeded':
      return 'Thanh toán mô phỏng đã thành công.';
    case 'payment.failed':
      return 'Thanh toán mô phỏng thất bại.';
    case 'order.confirmed':
      return 'Đơn hàng đã được xác nhận sau khi tồn kho và thanh toán đều thành công.';
    case 'order.cancelled':
      if (order.inventoryStatus === 'REJECTED') {
        return 'Đơn hàng đã bị hủy vì không đủ tồn kho.';
      }

      if (order.paymentStatus === 'FAILED') {
        return 'Đơn hàng đã bị hủy vì thanh toán thất bại.';
      }

      return item.message;
    case 'notification.sent':
      return 'Thông báo mô phỏng đã được gửi.';
    default:
      return item.message;
  }
}

function formatProductName(name: string) {
  return (
    {
      'Gaming Mouse Pro': 'Chuột gaming Pro',
      'Mechanical Keyboard 75%': 'Bàn phím cơ 75%',
      'USB-C Dock Mini': 'Dock USB-C Mini',
      'USB-C Charger Brick': 'Củ sạc USB-C',
      'Bộ sạc USB-C GaN': 'Bộ sạc USB-C GaN',
    }[name] ?? name
  );
}
