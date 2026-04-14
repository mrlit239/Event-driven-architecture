"use client";

import { startTransition, useEffect, useState } from 'react';
import type { OrderSummary, ProductSummary } from '@flash-sale/shared-types';

const ORDER_SERVICE_URL =
  process.env.NEXT_PUBLIC_ORDER_SERVICE_URL ?? 'http://127.0.0.1:3000';

interface DashboardSummary {
  totalOrders: number;
  confirmedOrders: number;
  cancelledOrders: number;
  paymentSuccessRate: number;
}

export default function Home() {
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [lastOrder, setLastOrder] = useState<OrderSummary | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [message, setMessage] = useState<string>('Sẵn sàng cho lượt mua tiếp theo.');

  async function loadData(orderId?: string | null) {
    const requests = [
      fetch(`${ORDER_SERVICE_URL}/products`, { cache: 'no-store' }),
      fetch(`${ORDER_SERVICE_URL}/dashboard`, { cache: 'no-store' }),
    ] as [Promise<Response>, Promise<Response>, ...Array<Promise<Response>>];

    if (orderId) {
      requests.push(fetch(`${ORDER_SERVICE_URL}/orders/${orderId}`, { cache: 'no-store' }));
    }

    const responses = await Promise.all(requests);
    const [productsResponse, dashboardResponse, orderResponse] = responses;

    if (productsResponse.ok) {
      setProducts(await productsResponse.json());
    }

    if (dashboardResponse.ok) {
      setDashboard(await dashboardResponse.json());
    }

    if (orderResponse?.ok) {
      const nextOrder = (await orderResponse.json()) as OrderSummary | null;

      if (nextOrder) {
        setLastOrder(nextOrder);
      }
    }
  }

  useEffect(() => {
    const trackedOrderId = lastOrder?.id ?? null;

    void loadData(trackedOrderId);
    const timer = window.setInterval(() => {
      void loadData(trackedOrderId);
    }, 2000);

    return () => window.clearInterval(timer);
  }, [lastOrder?.id]);

  async function buyNow(product: ProductSummary) {
    setBusyProductId(product.id);
    setMessage(`Đang gửi đơn hàng cho ${formatProductName(product.name)}...`);

    try {
      const response = await fetch(`${ORDER_SERVICE_URL}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          quantity: 1,
          userId: `storefront-${Date.now()}`,
        }),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const order = (await response.json()) as OrderSummary;
      setLastOrder(order);
      setMessage(
        `Đã tạo đơn ${order.id.slice(0, 8)}. Theo dõi đơn đi qua Kafka ở bảng bên phải.`,
      );
      startTransition(() => {
        void loadData(order.id);
      });
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Chưa thể tạo đơn hàng lúc này.',
      );
    } finally {
      setBusyProductId(null);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-6 text-foreground sm:px-6 lg:px-8">
      <section className="panel relative overflow-hidden rounded-[2rem] px-6 py-8 sm:px-10 sm:py-12">
        <div className="absolute -right-10 top-0 h-36 w-36 rounded-full bg-[color:var(--accent)]/15 blur-3xl" />
        <div className="absolute bottom-0 left-0 h-32 w-32 rounded-full bg-amber-300/20 blur-3xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1.3fr_0.7fr]">
          <div className="space-y-5">
            <p className="font-mono text-xs uppercase tracking-[0.4em] text-[color:var(--accent-strong)]">
              Flash Sale MVP
            </p>
            <div className="space-y-3">
              <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
                Bấm mua ngay và theo dõi đơn hàng lan qua các service độc lập.
              </h1>
              <p className="max-w-2xl text-base leading-7 text-[color:var(--muted)] sm:text-lg">
                Storefront này được giữ tối giản để phần demo tập trung vào
                luồng event: `POST /orders`, topic Kafka, consumer downstream,
                và trạng thái xác nhận hiển thị rõ ràng.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 text-sm text-[color:var(--muted)]">
              <span className="rounded-full border border-black/10 px-4 py-2">
                order.created
              </span>
              <span className="rounded-full border border-black/10 px-4 py-2">
                inventory.reserved
              </span>
              <span className="rounded-full border border-black/10 px-4 py-2">
                payment.succeeded
              </span>
              <span className="rounded-full border border-black/10 px-4 py-2">
                order.confirmed
              </span>
            </div>
          </div>

          <div className="grid gap-4 rounded-[1.6rem] bg-[#17212b] p-6 text-white shadow-2xl">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.35em] text-white/60">
                Ảnh Chụp Nhanh
              </p>
              <p className="mt-2 text-3xl font-semibold">
                {dashboard?.totalOrders ?? 0}
              </p>
              <p className="text-sm text-white/70">đơn đã đi qua hệ thống</p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-2xl bg-white/8 p-4">
                <p className="text-white/60">Đã xác nhận</p>
                <p className="mt-2 text-2xl font-semibold">
                  {dashboard?.confirmedOrders ?? 0}
                </p>
              </div>
              <div className="rounded-2xl bg-white/8 p-4">
                <p className="text-white/60">Đã hủy</p>
                <p className="mt-2 text-2xl font-semibold">
                  {dashboard?.cancelledOrders ?? 0}
                </p>
              </div>
            </div>
            <div className="rounded-2xl bg-[color:var(--accent)] px-5 py-4 text-[#1d140f]">
              <p className="font-mono text-xs uppercase tracking-[0.35em]">
                Tỷ Lệ Thanh Toán Thành Công
              </p>
              <p className="mt-2 text-3xl font-semibold">
                {dashboard?.paymentSuccessRate ?? 0}%
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent-strong)]">
                Cửa Hàng Demo
              </p>
              <h2 className="mt-2 text-3xl font-semibold">
                Sản phẩm flash sale giới hạn
              </h2>
            </div>
            <p className="text-sm text-[color:var(--muted)]">{message}</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {products.map((product) => (
              <article
                key={product.id}
                className="panel rounded-[1.6rem] border px-5 py-5 transition-transform duration-200 hover:-translate-y-1"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent-strong)]">
                      Deal Chớp Nhoáng
                    </p>
                    <h3 className="mt-2 text-2xl font-semibold">
                      {formatProductName(product.name)}
                    </h3>
                  </div>
                  <span className="rounded-full bg-black/5 px-3 py-1 text-xs text-[color:var(--muted)]">
                    Còn {product.availableStock} sản phẩm
                  </span>
                </div>
                <div className="mt-6 flex items-end justify-between">
                  <div>
                    <p className="text-sm text-[color:var(--muted)] line-through">
                      ${product.originalPrice}
                    </p>
                    <p className="text-4xl font-semibold text-[color:var(--accent-strong)]">
                      ${product.salePrice}
                    </p>
                  </div>
                  <button
                    className="rounded-full bg-[color:var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[color:var(--accent-strong)] disabled:cursor-wait disabled:opacity-70"
                    disabled={
                      busyProductId === product.id || product.availableStock <= 0
                    }
                    onClick={() => void buyNow(product)}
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
        </div>

        <aside className="panel rounded-[1.8rem] px-6 py-6">
          <p className="font-mono text-xs uppercase tracking-[0.35em] text-[color:var(--accent-strong)]">
            Đơn Mới Nhất
          </p>
          {lastOrder ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-[1.4rem] bg-black/4 p-4">
                <p className="text-sm text-[color:var(--muted)]">Mã đơn hàng</p>
                <p className="mt-1 break-all text-lg font-semibold">{lastOrder.id}</p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-[1.3rem] bg-black/4 p-4">
                  <p className="text-[color:var(--muted)]">Trạng thái</p>
                  <p className="mt-2 text-xl font-semibold">
                    {formatOrderStatus(lastOrder.status)}
                  </p>
                </div>
                <div className="rounded-[1.3rem] bg-black/4 p-4">
                  <p className="text-[color:var(--muted)]">Sản phẩm</p>
                  <p className="mt-2 text-lg font-semibold">
                    {formatProductName(lastOrder.productName)}
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                {lastOrder.timeline.map((item) => (
                  <div
                    key={`${item.type}-${item.at}`}
                    className="rounded-[1.25rem] border border-black/7 bg-white/70 px-4 py-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-mono text-xs uppercase tracking-[0.3em] text-[color:var(--accent-strong)]">
                        {item.type}
                      </p>
                      <p className="text-xs text-[color:var(--muted)]">
                        {new Date(item.at).toLocaleTimeString('vi-VN')}
                      </p>
                    </div>
                    <p className="mt-2 text-sm text-[color:var(--foreground)]/82">
                      {formatTimelineMessage(lastOrder, item)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm leading-7 text-[color:var(--muted)]">
              Hãy tạo một đơn từ các thẻ sản phẩm để hiển thị dòng thời gian ở
              đây. Trong lúc demo, khung này giúp khán giả thấy câu chuyện của
              từng đơn hàng, còn Kafka UI và Grafana thể hiện góc nhìn hạ tầng.
            </p>
          )}
        </aside>
      </section>
    </main>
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
