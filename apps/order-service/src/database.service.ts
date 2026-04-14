import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { nowIso, numberEnv, requiredEnv } from '@flash-sale/common-utils';
import {
  CampaignSummary,
  OrderSummary,
  OrderTimelineEntry,
  ProductSummary,
} from '@flash-sale/shared-types';
import { Pool, PoolClient } from 'pg';
import { randomUUID } from 'crypto';
import {
  CampaignRow,
  OrderRow,
  PaymentDecision,
  ProductRow,
  ReservationDecision,
  TimelineRow,
  WorkflowOutcome,
} from './types';

const DEFAULT_PRODUCTS = [
  { name: 'Gaming Mouse Pro', originalPrice: 59, salePrice: 29, stock: 80 },
  { name: 'Mechanical Keyboard 75%', originalPrice: 129, salePrice: 79, stock: 60 },
  { name: 'USB-C Dock Mini', originalPrice: 89, salePrice: 49, stock: 50 },
];

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly pool = new Pool({
    host: requiredEnv('POSTGRES_HOST', 'localhost'),
    port: numberEnv('POSTGRES_PORT', 5432),
    user: requiredEnv('POSTGRES_USER', 'flashsale'),
    password: requiredEnv('POSTGRES_PASSWORD', 'flashsale'),
    database: requiredEnv('POSTGRES_DB', 'flash_sale_demo'),
    max: numberEnv('POSTGRES_POOL_MAX', 60),
    min: numberEnv('POSTGRES_POOL_MIN', 10),
    idleTimeoutMillis: numberEnv('POSTGRES_IDLE_TIMEOUT_MS', 30000),
    connectionTimeoutMillis: numberEnv('POSTGRES_CONNECTION_TIMEOUT_MS', 2000),
  });

  async onModuleInit(): Promise<void> {
    await this.ensureSchema();
    await this.seedDefaults();
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async listProducts(): Promise<ProductSummary[]> {
    const result = await this.pool.query<ProductRow>(
      `
        select id, name, original_price, sale_price, available_stock, flash_sale_enabled
        from products
        where flash_sale_enabled = true
        order by name asc
      `,
    );

    return result.rows.map((row: ProductRow) => ({
      id: row.id,
      name: row.name,
      originalPrice: Number(row.original_price),
      salePrice: Number(row.sale_price),
      availableStock: row.available_stock,
      flashSaleEnabled: row.flash_sale_enabled,
    }));
  }

  async listCampaigns(): Promise<CampaignSummary[]> {
    const result = await this.pool.query<CampaignRow>(
      `
        select id, name, starts_at, ends_at, is_active, product_id, sale_price, stock
        from campaigns
        order by starts_at desc
      `,
    );

    return result.rows.map((row: CampaignRow) => ({
      id: row.id,
      name: row.name,
      startsAt: row.starts_at.toISOString(),
      endsAt: row.ends_at.toISOString(),
      isActive: row.is_active,
      productId: row.product_id,
      salePrice: Number(row.sale_price),
      stock: row.stock,
    }));
  }

  async createCampaign(body: Record<string, unknown>) {
    const name = this.readString(body.name, 'name');
    const productName = this.readString(body.productName, 'productName');
    const originalPrice = this.readNumber(body.originalPrice, 'originalPrice');
    const salePrice = this.readNumber(body.salePrice, 'salePrice');
    const stock = this.readNumber(body.stock, 'stock');
    const startsAt = this.readDate(body.startsAt, 'startsAt');
    const endsAt = this.readDate(body.endsAt, 'endsAt');
    const isActive = body.isActive === undefined ? true : Boolean(body.isActive);
    const productId = typeof body.productId === 'string' ? body.productId : randomUUID();
    const campaignId = randomUUID();

    await this.pool.query(
      `
        insert into products (id, name, original_price, sale_price, available_stock, flash_sale_enabled)
        values ($1, $2, $3, $4, $5, true)
        on conflict (id)
        do update set
          name = excluded.name,
          original_price = excluded.original_price,
          sale_price = excluded.sale_price,
          available_stock = excluded.available_stock,
          flash_sale_enabled = true
      `,
      [productId, productName, originalPrice, salePrice, stock],
    );

    await this.pool.query(
      `
        insert into campaigns (id, name, starts_at, ends_at, is_active, product_id, sale_price, stock)
        values ($1, $2, $3, $4, $5, $6, $7, $8)
      `,
      [campaignId, name, startsAt, endsAt, isActive, productId, salePrice, stock],
    );

    return { id: campaignId, productId, message: 'Campaign created' };
  }

  async createOrder(body: {
    productId: string;
    quantity: number;
    userId: string;
  }): Promise<OrderSummary> {
    const productResult = await this.pool.query<ProductRow>(
      `
        select id, name, original_price, sale_price, available_stock, flash_sale_enabled
        from products
        where id = $1 and flash_sale_enabled = true
      `,
      [body.productId],
    );

    const product = productResult.rows[0];

    if (!product) {
      throw new NotFoundException('Product is not available for flash sale');
    }

    const orderId = randomUUID();
    const timestamp = nowIso();
    const timelineMessage = `Order created for ${body.quantity} x ${product.name}`;

    await this.pool.query(
      `
        insert into orders (
          id, user_id, product_id, product_name, quantity, status,
          inventory_status, payment_status, sale_price, created_at, updated_at
        )
        values ($1, $2, $3, $4, $5, 'PENDING', 'PENDING', 'PENDING', $6, $7, $8)
      `,
      [orderId, body.userId, product.id, product.name, body.quantity, product.sale_price, timestamp, timestamp],
    );

    await this.appendTimeline(orderId, 'order.created', timelineMessage, this.pool, timestamp);

    return {
      id: orderId,
      userId: body.userId,
      productId: product.id,
      productName: product.name,
      quantity: body.quantity,
      status: 'PENDING',
      inventoryStatus: 'PENDING',
      paymentStatus: 'PENDING',
      salePrice: Number(product.sale_price),
      createdAt: timestamp,
      updatedAt: timestamp,
      timeline: [
        {
          at: timestamp,
          type: 'order.created',
          message: timelineMessage,
        },
      ],
    };
  }

  async listOrders(): Promise<OrderSummary[]> {
    const ordersResult = await this.pool.query<OrderRow>(
      `
        select id, user_id, product_id, product_name, quantity, status,
               inventory_status, payment_status, sale_price, created_at, updated_at
        from orders
        order by updated_at desc
        limit 100
      `,
    );

    if (ordersResult.rows.length === 0) {
      return [];
    }

    const orderIds = ordersResult.rows.map((row: OrderRow) => row.id);
    const timelineResult = await this.pool.query<TimelineRow>(
      `
        select order_id, event_type, message, created_at
        from order_timeline
        where order_id = any($1::text[])
        order by created_at asc
      `,
      [orderIds],
    );

    return ordersResult.rows.map((row: OrderRow) =>
      this.mapOrder(
        row,
        timelineResult.rows.filter(
          (timeline: TimelineRow) => timeline.order_id === row.id,
        ),
      ),
    );
  }

  async getOrder(id: string): Promise<OrderSummary | null> {
    const orderResult = await this.pool.query<OrderRow>(
      `
        select id, user_id, product_id, product_name, quantity, status,
               inventory_status, payment_status, sale_price, created_at, updated_at
        from orders
        where id = $1
      `,
      [id],
    );
    const order = orderResult.rows[0];

    if (!order) {
      return null;
    }

    const timelineResult = await this.pool.query<TimelineRow>(
      `
        select order_id, event_type, message, created_at
        from order_timeline
        where order_id = $1
        order by created_at asc
      `,
      [id],
    );

    return this.mapOrder(order, timelineResult.rows);
  }

  async getDashboard() {
    const totals = await this.pool.query<{ total: string; confirmed: string; cancelled: string }>(
      `
        select
          count(*)::text as total,
          count(*) filter (where status = 'CONFIRMED')::text as confirmed,
          count(*) filter (where status = 'CANCELLED')::text as cancelled
        from orders
      `,
    );
    const payments = await this.pool.query<{ success: string; total: string }>(
      `
        select
          count(*) filter (where status = 'SUCCEEDED')::text as success,
          count(*)::text as total
        from payments
      `,
    );
    const paymentTotal = Number(payments.rows[0].total);
    const paymentSuccess = Number(payments.rows[0].success);

    return {
      totalOrders: Number(totals.rows[0].total),
      confirmedOrders: Number(totals.rows[0].confirmed),
      cancelledOrders: Number(totals.rows[0].cancelled),
      paymentSuccessRate: paymentTotal === 0 ? 0 : Number(((paymentSuccess / paymentTotal) * 100).toFixed(2)),
    };
  }

  async reserveInventory(input: {
    orderId: string;
    productId: string;
    quantity: number;
  }): Promise<ReservationDecision> {
    const client = await this.pool.connect();

    try {
      await client.query('begin');
      const existing = await client.query<{ id: string; status: string; reason: string | null }>(
        'select id, status, reason from inventory_reservations where order_id = $1',
        [input.orderId],
      );

      if (existing.rows[0]) {
        await client.query('commit');
        return {
          decision: existing.rows[0].status === 'RESERVED' ? 'RESERVED' : 'REJECTED',
          reservationId: existing.rows[0].id,
          reason: existing.rows[0].reason ?? undefined,
        };
      }

      const order = await this.findOrderForWorkflow(input.orderId, client);

      if (!order) {
        await client.query('commit');
        return {
          decision: 'SKIPPED',
          reason: 'Order no longer exists and was skipped during inventory reservation',
        };
      }

      const productResult = await client.query<ProductRow>(
        `
          select id, name, original_price, sale_price, available_stock, flash_sale_enabled
          from products
          where id = $1
          for update
        `,
        [input.productId],
      );
      const product = productResult.rows[0];
      const reservationId = randomUUID();

      if (!product || product.available_stock < input.quantity) {
        await client.query(
          `
            insert into inventory_reservations (id, order_id, product_id, quantity, status, reason, created_at)
            values ($1, $2, $3, $4, 'REJECTED', $5, $6)
          `,
          [reservationId, input.orderId, input.productId, input.quantity, 'Không đủ tồn kho', nowIso()],
        );
        await client.query('commit');
        return { decision: 'REJECTED', reservationId, reason: 'Không đủ tồn kho' };
      }

      await client.query('update products set available_stock = available_stock - $1 where id = $2', [
        input.quantity,
        input.productId,
      ]);
      await client.query(
        `
          insert into inventory_reservations (id, order_id, product_id, quantity, status, reason, created_at)
          values ($1, $2, $3, $4, 'RESERVED', null, $5)
        `,
        [reservationId, input.orderId, input.productId, input.quantity, nowIso()],
      );
      await client.query('commit');
      return { decision: 'RESERVED', reservationId };
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async recordPayment(input: {
    orderId: string;
    amount: number;
    decision: 'SUCCEEDED' | 'FAILED';
  }): Promise<PaymentDecision> {
    const client = await this.pool.connect();

    try {
      await client.query('begin');
      const existing = await client.query<{ id: string; status: string; reason: string | null }>(
        'select id, status, reason from payments where order_id = $1',
        [input.orderId],
      );

      if (existing.rows[0]) {
        await client.query('commit');
        return {
          decision: existing.rows[0].status === 'FAILED' ? 'FAILED' : 'SUCCEEDED',
          paymentId: existing.rows[0].id,
          reason: existing.rows[0].reason ?? undefined,
        };
      }

      const order = await this.findOrderForWorkflow(input.orderId, client);

      if (!order) {
        await client.query('commit');
        return {
          decision: 'SKIPPED',
          reason: 'Order no longer exists and was skipped during payment recording',
        };
      }

      const paymentId = randomUUID();
      const reason = input.decision === 'FAILED' ? 'Simulated payment failure' : null;

      await client.query(
        `
          insert into payments (id, order_id, amount, status, reason, created_at)
          values ($1, $2, $3, $4, $5, $6)
        `,
        [paymentId, input.orderId, input.amount, input.decision, reason, nowIso()],
      );
      await client.query('commit');
      return { decision: input.decision, paymentId, reason: reason ?? undefined };
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async applyInventoryStatus(
    orderId: string,
    status: 'RESERVED' | 'REJECTED',
    message: string,
  ): Promise<WorkflowOutcome | undefined> {
    await this.pool.query(
      'update orders set inventory_status = $2, updated_at = $3 where id = $1',
      [orderId, status, nowIso()],
    );
    await this.appendTimeline(orderId, `inventory.${status.toLowerCase()}`, message);
    return this.refreshOrderOutcome(orderId);
  }

  async applyPaymentStatus(
    orderId: string,
    status: 'SUCCEEDED' | 'FAILED',
    message: string,
  ): Promise<WorkflowOutcome | undefined> {
    await this.pool.query(
      'update orders set payment_status = $2, updated_at = $3 where id = $1',
      [orderId, status, nowIso()],
    );
    await this.appendTimeline(orderId, `payment.${status.toLowerCase()}`, message);
    return this.refreshOrderOutcome(orderId);
  }

  async applyNotificationStatus(orderId: string, message: string): Promise<void> {
    await this.pool.query(
      'update orders set updated_at = $2 where id = $1',
      [orderId, nowIso()],
    );
    await this.appendTimeline(orderId, 'notification.sent', message);
  }

  private async refreshOrderOutcome(
    orderId: string,
  ): Promise<WorkflowOutcome | undefined> {
    const current = await this.pool.query<OrderRow>(
      `
        select id, user_id, product_id, product_name, quantity, status,
               inventory_status, payment_status, sale_price, created_at, updated_at
        from orders
        where id = $1
      `,
      [orderId],
    );
    const order = current.rows[0];

    if (!order) {
      return undefined;
    }

    if (order.status !== 'PENDING') {
      return { status: order.status };
    }

    if (order.inventory_status === 'REJECTED' || order.payment_status === 'FAILED') {
      const cancellationReason =
        order.inventory_status === 'REJECTED'
          ? 'Order cancelled because inventory reservation failed'
          : 'Order cancelled because payment failed';
      await this.pool.query('update orders set status = $2, updated_at = $3 where id = $1', [
        orderId,
        'CANCELLED',
        nowIso(),
      ]);
      await this.appendTimeline(orderId, 'order.cancelled', cancellationReason);
      return {
        status: 'CANCELLED' as const,
        reason: cancellationReason,
      };
    }

    if (order.inventory_status === 'RESERVED' && order.payment_status === 'SUCCEEDED') {
      await this.pool.query('update orders set status = $2, updated_at = $3 where id = $1', [
        orderId,
        'CONFIRMED',
        nowIso(),
      ]);
      await this.appendTimeline(orderId, 'order.confirmed', 'Order confirmed after inventory and payment succeeded');
      return { status: 'CONFIRMED' as const };
    }

    return { status: 'PENDING' as const };
  }

  private async findOrderForWorkflow(
    orderId: string,
    client: Pool | PoolClient = this.pool,
  ): Promise<Pick<OrderRow, 'id'> | null> {
    const result = await client.query<Pick<OrderRow, 'id'>>(
      'select id from orders where id = $1',
      [orderId],
    );

    return result.rows[0] ?? null;
  }

  async appendTimeline(
    orderId: string,
    type: string,
    message: string,
    client: Pool | PoolClient = this.pool,
    createdAt = nowIso(),
  ) {
    await client.query(
      'insert into order_timeline (order_id, event_type, message, created_at) values ($1, $2, $3, $4)',
      [orderId, type, message, createdAt],
    );
  }

  private mapOrder(row: OrderRow, timelineRows: TimelineRow[]): OrderSummary {
    return {
      id: row.id,
      userId: row.user_id,
      productId: row.product_id,
      productName: row.product_name,
      quantity: row.quantity,
      status: row.status,
      inventoryStatus: row.inventory_status === 'RESERVED' || row.inventory_status === 'REJECTED' ? row.inventory_status : 'PENDING',
      paymentStatus: row.payment_status === 'SUCCEEDED' || row.payment_status === 'FAILED' ? row.payment_status : 'PENDING',
      salePrice: Number(row.sale_price),
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      timeline: timelineRows.map((timeline): OrderTimelineEntry => ({
        at: timeline.created_at.toISOString(),
        type: timeline.event_type,
        message: timeline.message,
      })),
    };
  }

  private async ensureSchema() {
    await this.pool.query(`
      create table if not exists products (
        id text primary key,
        name text not null,
        original_price numeric(10, 2) not null,
        sale_price numeric(10, 2) not null,
        available_stock integer not null,
        flash_sale_enabled boolean not null default true
      );
      create table if not exists campaigns (
        id text primary key,
        name text not null,
        starts_at timestamptz not null,
        ends_at timestamptz not null,
        is_active boolean not null default true,
        product_id text not null references products(id),
        sale_price numeric(10, 2) not null,
        stock integer not null
      );
      create table if not exists orders (
        id text primary key,
        user_id text not null,
        product_id text not null references products(id),
        product_name text not null,
        quantity integer not null,
        status text not null,
        inventory_status text not null,
        payment_status text not null,
        sale_price numeric(10, 2) not null,
        created_at timestamptz not null,
        updated_at timestamptz not null
      );
      create table if not exists order_timeline (
        id bigserial primary key,
        order_id text not null references orders(id) on delete cascade,
        event_type text not null,
        message text not null,
        created_at timestamptz not null
      );
      create table if not exists inventory_reservations (
        id text primary key,
        order_id text not null unique references orders(id) on delete cascade,
        product_id text not null references products(id),
        quantity integer not null,
        status text not null,
        reason text,
        created_at timestamptz not null
      );
      create table if not exists payments (
        id text primary key,
        order_id text not null unique references orders(id) on delete cascade,
        amount numeric(10, 2) not null,
        status text not null,
        reason text,
        created_at timestamptz not null
      );
      create index if not exists idx_orders_updated_at on orders(updated_at desc);
      create index if not exists idx_orders_product_id on orders(product_id);
      create index if not exists idx_order_timeline_order_created_at on order_timeline(order_id, created_at);
    `);
  }

  private async seedDefaults() {
    const count = await this.pool.query<{ count: string }>('select count(*)::text as count from products');

    if (Number(count.rows[0]?.count ?? '0') > 0) {
      return;
    }

    for (const product of DEFAULT_PRODUCTS) {
      const productId = randomUUID();
      await this.pool.query(
        `
          insert into products (id, name, original_price, sale_price, available_stock, flash_sale_enabled)
          values ($1, $2, $3, $4, $5, true)
        `,
        [productId, product.name, product.originalPrice, product.salePrice, product.stock],
      );
      await this.pool.query(
        `
          insert into campaigns (id, name, starts_at, ends_at, is_active, product_id, sale_price, stock)
          values ($1, $2, $3, $4, true, $5, $6, $7)
        `,
        [
          randomUUID(),
          `${product.name} Flash Sale`,
          new Date(Date.now() - 60 * 60 * 1000).toISOString(),
          new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          productId,
          product.salePrice,
          product.stock,
        ],
      );
    }
  }

  private readString(value: unknown, field: string) {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }

    throw new BadRequestException(`${field} is required`);
  }

  private readNumber(value: unknown, field: string) {
    const parsed = Number(value);

    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }

    throw new BadRequestException(`${field} must be a positive number`);
  }

  private readDate(value: unknown, field: string) {
    const parsed = new Date(this.readString(value, field));

    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`${field} must be a valid ISO date`);
    }

    return parsed.toISOString();
  }
}
