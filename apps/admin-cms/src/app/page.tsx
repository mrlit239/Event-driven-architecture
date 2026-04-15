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
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [services, setServices] = useState<ServiceHealthSummary[]>([]);
  const [spike, setSpike] = useState<SpikeStatus | null>(null);
  const [campaignForm, setCampaignForm] = useState(defaultCampaign);
  const [statusMessage, setStatusMessage] = useState('Bảng điều khiển đã sẵn sàng.');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [activeScenario, setActiveScenario] = useState<DemoScenario>('normal');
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
      campaignsResult,
      ordersResult,
      dashboardResult,
      analyticsResult,
      spikeResult,
      ...serviceResults
    ] = requests;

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

    if (paymentScenario === 'payment-slow') {
      setActiveScenario('payment-slow');
    } else if (notificationScenario === 'notification-down') {
      setActiveScenario('notification-down');
    } else if (spikePayload?.status === 'RUNNING') {
      setActiveScenario('spike');
    } else {
      setActiveScenario('normal');
    }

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

    setStatusMessage('Đã tạo chiến dịch và sẵn sàng cho phần demo.');
    startTransition(() => {
      void loadData();
    });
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
    setStatusMessage(
      `Đang gửi tải spike ${spikeSettings.ratePerSecond} đơn/giây trong ${spikeSettings.durationSeconds} giây...`,
    );

    try {
      const payload = (await postJson(`${ORDER_SERVICE_URL}/admin/spike`, {
        quantity: spikeSettings.quantity,
        ratePerSecond: spikeSettings.ratePerSecond,
        durationSeconds: spikeSettings.durationSeconds,
        batchIntervalMs: spikeSettings.batchIntervalMs,
      })) as {
        ratePerSecond: number;
        durationSeconds: number;
        requestedOrders: number;
      };

      setActiveScenario('spike');
      setStatusMessage(
        `Spike đã nhận: ${payload.ratePerSecond} đơn/giây x ${payload.durationSeconds} giây (${payload.requestedOrders} đơn). Theo dõi lag ở Kafka UI.`,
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
      'Đã chọn kịch bản Spike. Bước tiếp theo: kiểm tra tham số ở Thiết lập Spike rồi nhấn "Chạy spike ngay".',
    );
  }

  async function prepareDemoScript() {
    setActionState('prepare');
    setSpikeSettings({ ...SPIKE_SCRIPT_PRESET });
    try {
      await setScenario('normal');
      setStatusMessage(
        `Đã chuẩn bị kịch bản thuyết trình: mode Bình thường + preset spike ${SPIKE_SCRIPT_PRESET.ratePerSecond}/s trong ${SPIKE_SCRIPT_PRESET.durationSeconds}s.`,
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

  const activeScript = scenarioScript[activeScenario];
  const stepHints = stepHintsByScenario[activeScenario];
  const selectedTimelineSet = new Set(selectedOrder?.timeline.map((item) => item.type) ?? []);

  const activeFlowCounts = new Map(flowCounters.map((item) => [item.stage, item.count]));

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[1680px] flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8">
      <section className="panel rounded-[2rem] px-6 py-7 sm:px-8">
        <div className="grid gap-5 xl:grid-cols-[1.45fr_1fr]">
          <div className="space-y-4">
            <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
              Admin CMS · Demo điều phối
            </p>
            <h1 className="max-w-4xl text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
              Theo dõi trực tiếp luồng sự kiện flash sale và điều khiển kịch bản demo.
            </h1>
            <p className="max-w-4xl text-base leading-7 text-[color:var(--muted)]">
              Bảng này bám đúng mạch thuyết trình: nhận đơn trước, Kafka giữ backlog,
              inventory chạy trước payment, order-service chốt trạng thái, rồi service phụ xử lý sau.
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

      <section className="panel rounded-[2rem] px-6 py-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
              Bảng theo dõi luồng event
            </p>
            <h2 className="mt-2 text-2xl font-bold">Dòng xử lý theo đúng kiến trúc demo</h2>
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

      <section className="panel rounded-[2rem] px-6 py-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
              Script dẫn demo
            </p>
            <h2 className="mt-2 text-2xl font-bold">Kịch bản thuyết trình ngay trên Admin CMS</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void prepareDemoScript()}
              className="rounded-full bg-[color:var(--accent)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[color:var(--accent-strong)]"
            >
              Chuẩn bị demo
            </button>
            <button
              type="button"
              onClick={applySpikeScriptPreset}
              className="rounded-full border border-black/15 bg-white/80 px-4 py-2 text-sm font-semibold"
            >
              Áp preset spike script
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-4 xl:grid-cols-[1.04fr_0.96fr]">
          <article className="rounded-[1.35rem] border border-black/10 bg-white/80 px-4 py-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
              Đang nói ở phần
            </p>
            <h3 className="mt-2 text-xl font-bold">{activeScript.title}</h3>
            <p className="mt-2 text-sm leading-6 text-[color:var(--muted)]">{activeScript.objective}</p>

            <div className="mt-4 grid gap-2">
              {activeScript.actions.map((action, index) => (
                <div key={`${activeScenario}-action-${index}`} className="rounded-xl bg-black/5 px-3 py-2.5 text-sm">
                  <span className="font-semibold">Bước {index + 1}: </span>
                  <span>{action}</span>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-xl border border-black/10 bg-white/75 px-3 py-3">
              <p className="text-sm font-semibold">Điểm cần nhấn khi nói</p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-[color:var(--muted)]">
                {activeScript.explain.map((item, index) => (
                  <li key={`${activeScenario}-explain-${index}`}>{item}</li>
                ))}
              </ul>
              <p className="mt-3 text-sm">
                <span className="font-semibold">Kết quả kỳ vọng: </span>
                <span className="text-[color:var(--muted)]">{activeScript.expected}</span>
              </p>
            </div>
          </article>

          <article className="rounded-[1.35rem] border border-black/10 bg-white/80 px-4 py-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[color:var(--muted)]">
              Checklist quan sát
            </p>
            <h3 className="mt-2 text-xl font-bold">Nói gì theo event đang thấy</h3>

            <div className="mt-3 grid gap-2">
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
                      <span className={`rounded-full px-2.5 py-1 text-xs ${done ? 'bg-emerald-100 text-emerald-700' : 'bg-black/5 text-[color:var(--muted)]'}`}>
                        {done ? 'Đã thấy' : 'Chờ event'}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-[color:var(--foreground)]/90">{hint.say}</p>
                    <p className="mt-1 text-xs text-[color:var(--muted)]">Quan sát: {hint.focus}</p>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {activeScript.observe.map((target) => (
                <a
                  key={`${activeScenario}-${target.label}`}
                  href={target.href}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl border border-black/10 bg-white/75 px-3 py-2.5 text-sm transition hover:-translate-y-0.5"
                >
                  <p className="font-semibold">Mở {target.label}</p>
                  <p className="mt-1 text-xs text-[color:var(--muted)]">{target.href}</p>
                </a>
              ))}
            </div>
          </article>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[0.96fr_1.04fr]">
        <div className="space-y-6">
          <form onSubmit={createCampaign} className="panel rounded-[1.8rem] px-6 py-6">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                  Chiến dịch
                </p>
                <h2 className="mt-2 text-2xl font-bold">Tạo campaign mới để demo</h2>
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
            <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
              Quan sát hệ thống
            </p>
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

        <div className="space-y-6">
          <section className="panel rounded-[1.8rem] px-6 py-6">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                  Kịch bản demo
                </p>
                <h2 className="mt-2 text-2xl font-bold">Điều khiển theo đúng script thuyết trình</h2>
              </div>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <ScenarioButton
                title="1) Bình thường"
                tone="teal"
                active={activeScenario === 'normal'}
                disabled={isActionRunning}
                loading={actionState === 'normal'}
                description="Reset về mode chuẩn để kể luồng order.created -> inventory -> payment -> order.confirmed."
                onClick={() => void setScenario('normal')}
              />
              <ScenarioButton
                title="2) Spike (chọn mode)"
                tone="amber"
                active={activeScenario === 'spike'}
                disabled={isActionRunning}
                loading={false}
                description="Bật mode spike, rồi xuống khối Thiết lập Spike và nhấn nút Chạy spike ngay."
                onClick={selectSpikeScenario}
              />
              <ScenarioButton
                title="3) Payment slow"
                tone="slate"
                active={activeScenario === 'payment-slow'}
                disabled={isActionRunning}
                loading={actionState === 'payment-slow'}
                description="Payment-service sleep 3 giây/event. Hệ thống vẫn nhận đơn, lag dồn cục bộ ở payment."
                onClick={() => void setScenario('payment-slow')}
              />
              <ScenarioButton
                title="4) Notification down"
                tone="orange"
                active={activeScenario === 'notification-down'}
                disabled={isActionRunning}
                loading={actionState === 'notification-down'}
                description="Notification-service giả lập lỗi, core flow vẫn đi tới CONFIRMED khi inventory + payment thành công."
                onClick={() => void setScenario('notification-down')}
              />
            </div>

            <div className="mt-4 rounded-[1.2rem] border border-black/10 bg-amber-50/80 px-4 py-4">
              <p className="text-sm font-semibold text-amber-900">Spike chạy ở đâu và chạy như thế nào?</p>
              <p className="mt-1 text-sm text-amber-900/85">
                Spike được gửi từ Admin CMS tới API <code>{ORDER_SERVICE_URL}/admin/spike</code>. Order-service tạo burst order theo tham số bên dưới, sau đó bạn theo dõi kết quả ở Kafka UI và Grafana.
              </p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-amber-900/85">
                <li>Chọn mode Spike (nút 2).</li>
                <li>Kiểm tra hoặc chỉnh tham số trong khối Thiết lập Spike.</li>
                <li>Nhấn nút Chạy spike ngay ở cuối khối này.</li>
              </ol>
            </div>

            <div className="mt-4 rounded-[1.2rem] border border-black/10 bg-white/75 px-4 py-4">
              <p className="text-sm font-semibold">Thiết lập Spike (cho nút “Spike”)</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
                  label="Batch interval (ms)"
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
                  label="Quantity / đơn"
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
                  onClick={applySpikeScriptPreset}
                  disabled={isActionRunning}
                  className="rounded-full border border-black/15 bg-white/90 px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Dùng preset script 500/s · 6s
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
            </div>

            <div className="mt-4 rounded-[1.2rem] border border-black/10 bg-white/70 px-4 py-4 text-sm text-[color:var(--muted)]">
              <p className="font-semibold text-[color:var(--foreground)]">Trạng thái Spike Job</p>
              {spike ? (
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  <p>Job: {spike.jobId ? spike.jobId.slice(0, 8) : 'chưa có'}</p>
                  <p>Trạng thái: {formatSpikeStatus(spike.status)}</p>
                  <p>
                    Đơn đã nhận: {spike.acceptedOrders}/{spike.requestedOrders}
                  </p>
                  <p>Đơn lỗi: {spike.failedOrders}</p>
                  <p>
                    Bắt đầu:{' '}
                    {spike.startedAt
                      ? new Date(spike.startedAt).toLocaleTimeString('vi-VN')
                      : 'chưa chạy'}
                  </p>
                  <p>
                    Kết thúc:{' '}
                    {spike.finishedAt
                      ? new Date(spike.finishedAt).toLocaleTimeString('vi-VN')
                      : 'đang chạy'}
                  </p>
                </div>
              ) : (
                <p className="mt-2">Đang tải trạng thái spike...</p>
              )}
            </div>
          </section>

          <section className="panel rounded-[1.8rem] px-6 py-6">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                  Dịch vụ
                </p>
                <h2 className="mt-2 text-2xl font-bold">Sức khỏe service + mode hiện tại</h2>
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
        </div>
      </section>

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
