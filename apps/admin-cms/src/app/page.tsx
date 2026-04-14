"use client";

import { startTransition, useEffect, useState, type FormEvent } from 'react';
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

const toolLinks = [
  { label: 'Grafana', href: process.env.NEXT_PUBLIC_GRAFANA_URL ?? 'http://127.0.0.1:3006' },
  { label: 'Kafka UI', href: process.env.NEXT_PUBLIC_KAFKA_UI_URL ?? 'http://127.0.0.1:8080' },
  { label: 'Jaeger', href: process.env.NEXT_PUBLIC_JAEGER_URL ?? 'http://127.0.0.1:16686' },
  { label: 'Portainer', href: process.env.NEXT_PUBLIC_PORTAINER_URL ?? 'http://127.0.0.1:9000' },
];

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

const defaultCampaign = {
  name: 'Flash Sale Cuối Tuần',
  productName: 'Bộ sạc USB-C GaN',
  originalPrice: '49',
  salePrice: '29',
  stock: '120',
  startsAt: new Date(Date.now() - 30 * 60 * 1000).toISOString().slice(0, 16),
  endsAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 16),
};

export default function Home() {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [services, setServices] = useState<ServiceHealthSummary[]>([]);
  const [campaignForm, setCampaignForm] = useState(defaultCampaign);
  const [statusMessage, setStatusMessage] = useState('Bảng điều khiển đã sẵn sàng.');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const selectedOrder =
    orders.find((order) => order.id === selectedOrderId) ?? orders[0] ?? null;

  async function loadData() {
    const requests = await Promise.allSettled([
      fetch(`${ORDER_SERVICE_URL}/campaigns`, { cache: 'no-store' }),
      fetch(`${ORDER_SERVICE_URL}/orders`, { cache: 'no-store' }),
      fetch(`${ORDER_SERVICE_URL}/dashboard`, { cache: 'no-store' }),
      fetch(`${ANALYTICS_SERVICE_URL}/summary`, { cache: 'no-store' }),
      ...[
        { service: 'order-service', url: ORDER_SERVICE_URL },
        { service: 'inventory-service', url: INVENTORY_SERVICE_URL },
        { service: 'payment-service', url: PAYMENT_SERVICE_URL },
        { service: 'notification-service', url: NOTIFICATION_SERVICE_URL },
        { service: 'analytics-service', url: ANALYTICS_SERVICE_URL },
      ].map(async ({ service, url }) => {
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

    const [campaignsResult, ordersResult, dashboardResult, analyticsResult, ...serviceResults] =
      requests;

    if (campaignsResult.status === 'fulfilled' && campaignsResult.value.ok) {
      setCampaigns(await campaignsResult.value.json());
    }

    if (ordersResult.status === 'fulfilled' && ordersResult.value.ok) {
      const incomingOrders = (await ordersResult.value.json()) as OrderSummary[];
      setOrders(incomingOrders);
      setSelectedOrderId((current) => current ?? incomingOrders[0]?.id ?? null);
    }

    if (dashboardResult.status === 'fulfilled' && dashboardResult.value.ok) {
      setDashboard(await dashboardResult.value.json());
    }

    if (analyticsResult.status === 'fulfilled' && analyticsResult.value.ok) {
      setAnalytics(await analyticsResult.value.json());
    }

    const servicePayloads = serviceResults
      .filter(
        (item): item is PromiseFulfilledResult<ServiceHealthSummary> =>
          item.status === 'fulfilled',
      )
      .map((item) => item.value);
    setServices(servicePayloads);
  }

  useEffect(() => {
    void loadData();
    const timer = window.setInterval(() => {
      void loadData();
    }, 2000);

    return () => window.clearInterval(timer);
  }, []);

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
    setStatusMessage(`Đang áp dụng kịch bản: ${formatScenario(mode)}`);

    await fetch(`${PAYMENT_SERVICE_URL}/admin/scenario`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mode: mode === 'payment-slow' ? 'payment-slow' : 'normal',
      }),
    });

    await fetch(`${NOTIFICATION_SERVICE_URL}/admin/scenario`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mode: mode === 'notification-down' ? 'notification-down' : 'normal',
      }),
    });

    setStatusMessage(`Kịch bản hiện tại: ${formatScenario(mode)}`);
    startTransition(() => {
      void loadData();
    });
  }

  async function runSpike() {
    setStatusMessage('Đang gửi tải spike...');

    const response = await fetch(`${ORDER_SERVICE_URL}/admin/spike`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        quantity: 1,
        ratePerSecond: 500,
        durationSeconds: 6,
        batchIntervalMs: 100,
      }),
    });

    if (!response.ok) {
      setStatusMessage(await response.text());
      return;
    }

    const payload = (await response.json()) as {
      ratePerSecond: number;
      durationSeconds: number;
      requestedOrders: number;
    };

    setStatusMessage(
      `Đã nhận spike ${payload.ratePerSecond} đơn/giây trong ${payload.durationSeconds} giây (${payload.requestedOrders} đơn). Theo dõi Kafka lag và dashboard.`,
    );
    startTransition(() => {
      void loadData();
    });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8">
      <section className="panel rounded-[2rem] px-6 py-8 sm:px-10 sm:py-10">
        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-4">
            <p className="font-mono text-xs uppercase tracking-[0.4em] text-[color:var(--accent)]">
              Admin CMS
            </p>
            <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
              Điều khiển toàn bộ demo flash sale từ một màn hình.
            </h1>
            <p className="max-w-2xl text-base leading-7 text-[color:var(--muted)] sm:text-lg">
              Tạo chiến dịch, bật kịch bản lỗi, theo dõi đơn hàng realtime, và mở
              nhanh Grafana, Kafka UI, Jaeger hoặc Portainer ngay trong lúc thuyết
              trình.
            </p>
            <p className="rounded-full bg-black/5 px-4 py-3 text-sm text-[color:var(--muted)]">
              {statusMessage}
            </p>
          </div>

          <div className="grid gap-4 rounded-[1.7rem] bg-[#101726] p-6 text-white">
            <div className="grid grid-cols-2 gap-3">
              <MetricCard label="Tổng đơn" value={dashboard?.totalOrders ?? 0} />
              <MetricCard label="Đã xác nhận" value={dashboard?.confirmedOrders ?? 0} />
              <MetricCard label="Đã hủy" value={dashboard?.cancelledOrders ?? 0} />
              <MetricCard
                label="Tỷ lệ thanh toán"
                value={`${dashboard?.paymentSuccessRate ?? 0}%`}
              />
            </div>
            <div className="rounded-[1.4rem] bg-white/7 p-4">
              <p className="font-mono text-xs uppercase tracking-[0.3em] text-white/55">
                Ảnh Chụp Analytics
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm text-white/85">
                <span>order.created: {analytics?.orderCreated ?? 0}</span>
                <span>inventory.reserved: {analytics?.inventoryReserved ?? 0}</span>
                <span>payment.succeeded: {analytics?.paymentSucceeded ?? 0}</span>
                <span>notification.sent: {analytics?.notificationSent ?? 0}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <form onSubmit={createCampaign} className="panel rounded-[1.8rem] px-6 py-6">
          <div className="flex items-end justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                Chiến Dịch
              </p>
              <h2 className="mt-2 text-3xl font-semibold">
                Tạo chiến dịch flash sale mới
              </h2>
            </div>
            <span className="text-sm text-[color:var(--muted)]">
              {campaigns.length} chiến dịch
            </span>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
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

          <button className="mt-6 rounded-full bg-[color:var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[color:var(--accent-strong)]">
            Lưu chiến dịch
          </button>

          <div className="mt-6 space-y-3">
            {campaigns.slice(0, 4).map((campaign) => (
              <div
                key={campaign.id}
                className="rounded-[1.2rem] border border-black/8 bg-white/60 px-4 py-3 text-sm"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold">{campaign.name}</p>
                  <span className="rounded-full bg-black/5 px-3 py-1 text-xs">
                    {campaign.isActive ? 'ĐANG BẬT' : 'TẠM DỪNG'}
                  </span>
                </div>
                <p className="mt-2 text-[color:var(--muted)]">
                  Mã SP {campaign.productId.slice(0, 8)} | Giá sale ${campaign.salePrice} |
                  {' '}Tồn kho {campaign.stock}
                </p>
              </div>
            ))}
          </div>
        </form>

        <div className="space-y-6">
          <section className="panel rounded-[1.8rem] px-6 py-6">
            <div className="flex items-end justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                  Kịch Bản
                </p>
                <h2 className="mt-2 text-3xl font-semibold">Kích hoạt tình huống demo</h2>
              </div>
            </div>

            <div className="mt-6 grid gap-3 md:grid-cols-2">
              <ScenarioButton
                title="Bình thường"
                tone="teal"
                description="Đưa mọi service về trạng thái bình thường."
                onClick={() => void setScenario('normal')}
              />
              <ScenarioButton
                title="Chạy spike"
                tone="amber"
                description="Bắn burst nền 1.000 đơn/giây trong 10 giây để mô phỏng flash sale."
                onClick={() => void runSpike()}
              />
              <ScenarioButton
                title="Thanh toán chậm"
                tone="slate"
                description="Buộc payment-service ngủ 3 giây cho mỗi đơn."
                onClick={() => void setScenario('payment-slow')}
              />
              <ScenarioButton
                title="Notification lỗi"
                tone="orange"
                description="Giữ core flow chạy dù notification-service giả lập lỗi."
                onClick={() => void setScenario('notification-down')}
              />
            </div>
            <div className="mt-4 rounded-[1.25rem] border border-black/8 bg-white/70 px-4 py-4 text-sm text-[color:var(--muted)]">
              <p className="font-semibold text-[color:var(--foreground)]">
                Event-driven giúp gì trong demo này?
              </p>
              <p className="mt-2">
                Mặc định nút Spike đã được hạ xuống 500 đơn/giây trong 6 giây để vừa nhìn rõ lag,
                vừa không quá tải máy local.
              </p>
              <p className="mt-2">
                Order service chỉ cần ghi đơn và publish event, sau đó Kafka hấp thụ burst traffic
                thành hàng đợi để inventory, payment, notification và analytics xử lý độc lập.
                Nếu làm theo flow đồng bộ, request sẽ phải chờ từng service và rất dễ timeout dây chuyền
                ngay khi có một mắt xích chậm.
              </p>
            </div>
          </section>

          <section className="panel rounded-[1.8rem] px-6 py-6">
            <div className="flex items-end justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                  Dịch Vụ
                </p>
                <h2 className="mt-2 text-3xl font-semibold">Trạng thái nhanh</h2>
              </div>
            </div>

            <div className="mt-6 grid gap-3 md:grid-cols-2">
              {services.map((service) => (
                <div
                  key={service.service}
                  className="rounded-[1.25rem] border border-black/8 bg-white/70 px-4 py-4"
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
                  <p className="mt-2 text-sm text-[color:var(--muted)]">
                    Kịch bản: {formatScenario(service.scenario)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="panel rounded-[1.8rem] px-6 py-6">
            <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
              Quan Sát Hệ Thống
            </p>
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {toolLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-[1.25rem] border border-black/8 bg-white/70 px-4 py-4 transition hover:-translate-y-0.5"
                >
                  <p className="font-semibold">{link.label}</p>
                  <p className="mt-2 text-sm text-[color:var(--muted)]">{link.href}</p>
                </a>
              ))}
            </div>
          </section>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <div className="panel rounded-[1.8rem] px-6 py-6">
          <div className="flex items-end justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
                Đơn Hàng Realtime
              </p>
              <h2 className="mt-2 text-3xl font-semibold">Tự làm mới mỗi 2 giây</h2>
            </div>
            <span className="text-sm text-[color:var(--muted)]">{orders.length} dòng</span>
          </div>

          <div className="mt-6 space-y-3">
            {orders.slice(0, 10).map((order) => (
              <button
                key={order.id}
                onClick={() => setSelectedOrderId(order.id)}
                className={`w-full rounded-[1.25rem] border px-4 py-4 text-left transition ${
                  selectedOrder?.id === order.id
                    ? 'border-[color:var(--accent)] bg-[color:var(--accent)]/7'
                    : 'border-black/8 bg-white/70 hover:-translate-y-0.5'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold">{formatProductName(order.productName)}</p>
                  <span className="rounded-full bg-black/5 px-3 py-1 text-xs">
                    {formatOrderStatus(order.status)}
                  </span>
                </div>
                <p className="mt-2 font-mono text-xs text-[color:var(--muted)]">{order.id}</p>
                <div className="mt-3 flex flex-wrap gap-3 text-xs text-[color:var(--muted)]">
                  <span>Tồn kho: {formatInventoryStatus(order.inventoryStatus)}</span>
                  <span>Thanh toán: {formatPaymentStatus(order.paymentStatus)}</span>
                  <span>Cập nhật: {new Date(order.updatedAt).toLocaleTimeString('vi-VN')}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="panel rounded-[1.8rem] px-6 py-6">
          <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent)]">
            Dòng Thời Gian
          </p>
          {selectedOrder ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-[1.3rem] bg-black/5 p-4">
                <p className="text-sm text-[color:var(--muted)]">Đơn hàng đang chọn</p>
                <p className="mt-1 break-all text-lg font-semibold">{selectedOrder.id}</p>
              </div>
              {selectedOrder.timeline.map((item) => (
                <div
                  key={`${item.type}-${item.at}`}
                  className="rounded-[1.2rem] border border-black/8 bg-white/70 px-4 py-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-mono text-xs uppercase tracking-[0.3em] text-[color:var(--accent)]">
                      {item.type}
                    </p>
                    <p className="text-xs text-[color:var(--muted)]">
                      {new Date(item.at).toLocaleTimeString('vi-VN')}
                    </p>
                  </div>
                  <p className="mt-2 text-sm text-[color:var(--foreground)]/82">
                    {formatTimelineMessage(selectedOrder, item)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm leading-7 text-[color:var(--muted)]">
              Đơn hàng sẽ xuất hiện ở đây sau lượt mua đầu tiên hoặc sau khi chạy spike.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}

function MetricCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-[1.25rem] bg-white/8 p-4">
      <p className="text-sm text-white/60">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="grid gap-2 text-sm">
      <span className="text-[color:var(--muted)]">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-2xl border border-black/10 bg-white/80 px-4 py-3 outline-none transition focus:border-[color:var(--accent)]"
      />
    </label>
  );
}

function ScenarioButton({
  title,
  description,
  tone,
  onClick,
}: {
  title: string;
  description: string;
  tone: 'teal' | 'amber' | 'slate' | 'orange';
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
      onClick={onClick}
      className={`rounded-[1.25rem] px-4 py-4 text-left transition hover:-translate-y-0.5 ${toneClass}`}
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-2 text-sm opacity-80">{description}</p>
    </button>
  );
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
      'payment-slow': 'Thanh toán chậm',
      'notification-down': 'Notification lỗi',
    }[mode] ?? mode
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
    }[name] ?? name
  );
}
