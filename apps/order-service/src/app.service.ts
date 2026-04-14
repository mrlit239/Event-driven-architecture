import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { nowIso, sleep } from '@flash-sale/common-utils';
import {
  InventoryRejectedEvent,
  InventoryReservedEvent,
  KAFKA_TOPICS,
  NotificationSentEvent,
  OrderCancelledEvent,
  OrderConfirmedEvent,
  OrderCreatedEvent,
  PaymentFailedEvent,
  PaymentSucceededEvent,
} from '@flash-sale/kafka-contracts';
import { Counter, Registry, collectDefaultMetrics } from 'prom-client';
import { randomUUID } from 'crypto';
import { DatabaseService } from './database.service';
import { KafkaService } from './kafka.service';
import { WorkflowOutcome } from './types';

export type SpikeJobStatus = 'IDLE' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface SpikeJobSnapshot {
  jobId: string | null;
  status: SpikeJobStatus;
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

@Injectable()
export class AppService implements OnModuleInit {
  private readonly logger = new Logger(AppService.name);
  private readonly registry = new Registry();
  private readonly ordersCreatedCounter = new Counter({
    name: 'flash_sale_orders_created_total',
    help: 'Total orders created through the storefront',
    registers: [this.registry],
  });
  private readonly ordersConfirmedCounter = new Counter({
    name: 'flash_sale_orders_confirmed_total',
    help: 'Total orders confirmed by the orchestrator',
    registers: [this.registry],
  });
  private readonly ordersCancelledCounter = new Counter({
    name: 'flash_sale_orders_cancelled_total',
    help: 'Total orders cancelled by the orchestrator',
    registers: [this.registry],
  });
  private readonly kafkaPublishCounter = new Counter({
    name: 'flash_sale_kafka_messages_published_total',
    help: 'Total Kafka messages published by the order service',
    registers: [this.registry],
    labelNames: ['topic'] as const,
  });
  private readonly kafkaConsumeCounter = new Counter({
    name: 'flash_sale_kafka_messages_consumed_total',
    help: 'Total Kafka messages consumed by the order service',
    registers: [this.registry],
    labelNames: ['topic'] as const,
  });
  private spikeJob: SpikeJobSnapshot = {
    jobId: null,
    status: 'IDLE',
    ratePerSecond: 0,
    durationSeconds: 0,
    batchIntervalMs: 0,
    requestedOrders: 0,
    acceptedOrders: 0,
    failedOrders: 0,
    productId: null,
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly kafkaService: KafkaService,
  ) {
    collectDefaultMetrics({
      prefix: 'order_service_node_',
      register: this.registry,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.kafkaService.subscribe(async (topic, payload) => {
      this.kafkaConsumeCounter.inc({ topic });

      if (topic === KAFKA_TOPICS.inventoryReserved) {
        const event = payload as InventoryReservedEvent;
        const outcome = await this.databaseService.applyInventoryStatus(
          event.orderId,
          'RESERVED',
          `Inventory reserved with reservation ${event.reservationId}`,
        );
        await this.publishOutcome(event.orderId, outcome);
      }

      if (topic === KAFKA_TOPICS.inventoryRejected) {
        const event = payload as InventoryRejectedEvent;
        const outcome = await this.databaseService.applyInventoryStatus(
          event.orderId,
          'REJECTED',
          event.reason,
        );
        await this.publishOutcome(event.orderId, outcome);
      }

      if (topic === KAFKA_TOPICS.paymentSucceeded) {
        const event = payload as PaymentSucceededEvent;
        const outcome = await this.databaseService.applyPaymentStatus(
          event.orderId,
          'SUCCEEDED',
          `Payment succeeded with payment ${event.paymentId}`,
        );
        await this.publishOutcome(event.orderId, outcome);
      }

      if (topic === KAFKA_TOPICS.paymentFailed) {
        const event = payload as PaymentFailedEvent;
        const outcome = await this.databaseService.applyPaymentStatus(
          event.orderId,
          'FAILED',
          event.reason,
        );
        await this.publishOutcome(event.orderId, outcome);
      }

      if (topic === KAFKA_TOPICS.notificationSent) {
        const event = payload as NotificationSentEvent;
        await this.databaseService.applyNotificationStatus(
          event.orderId,
          `Notification sent through ${event.channel}`,
        );
      }
    });
    this.logger.log('order-service is ready');
  }

  getHealth() {
    return {
      service: 'order-service',
      healthy: true,
      scenario: 'normal',
      updatedAt: nowIso(),
    };
  }

  getMetricsContentType(): string {
    return this.registry.contentType;
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  listProducts() {
    return this.databaseService.listProducts();
  }

  listCampaigns() {
    return this.databaseService.listCampaigns();
  }

  createCampaign(body: Record<string, unknown>) {
    return this.databaseService.createCampaign(body);
  }

  async createOrder(body: Record<string, unknown>) {
    const productId = this.readString(body.productId, 'productId');
    const quantity = this.readNumber(body.quantity, 'quantity');
    const userId =
      typeof body.userId === 'string' && body.userId.trim().length > 0
        ? body.userId.trim()
        : `demo-user-${Math.floor(Math.random() * 1000)}`;

    const order = await this.databaseService.createOrder({
      productId,
      quantity,
      userId,
    });
    const event: OrderCreatedEvent = {
      orderId: order.id,
      userId,
      productId: order.productId,
      productName: order.productName,
      quantity,
      salePrice: order.salePrice,
      createdAt: nowIso(),
    };

    await this.kafkaService.publish(KAFKA_TOPICS.orderCreated, order.id, event);
    this.kafkaPublishCounter.inc({ topic: KAFKA_TOPICS.orderCreated });
    this.ordersCreatedCounter.inc();
    return order;
  }

  listOrders() {
    return this.databaseService.listOrders();
  }

  getOrder(id: string) {
    return this.databaseService.getOrder(id);
  }

  getDashboard() {
    return this.databaseService.getDashboard();
  }

  getSpikeStatus() {
    return this.spikeJob;
  }

  async runSpike(body: Record<string, unknown>) {
    if (this.spikeJob.status === 'RUNNING') {
      throw new ConflictException('A spike job is already running');
    }

    const products = await this.databaseService.listProducts();

    if (products.length === 0) {
      throw new NotFoundException('No products available to run a spike');
    }

    const ratePerSecond =
      body.ratePerSecond === undefined
        ? 500
        : this.readNumber(body.ratePerSecond, 'ratePerSecond');
    const durationSeconds =
      body.durationSeconds === undefined
        ? 6
        : this.readNumber(body.durationSeconds, 'durationSeconds');
    const batchIntervalMs =
      body.batchIntervalMs === undefined
        ? 100
        : this.readNumber(body.batchIntervalMs, 'batchIntervalMs');
    const quantity = body.quantity === undefined ? 1 : this.readNumber(body.quantity, 'quantity');
    const selectedProduct =
      typeof body.productId === 'string'
        ? products.find((product) => product.id === body.productId)
        : [...products].sort(
            (left, right) => right.availableStock - left.availableStock,
          )[0];

    if (!selectedProduct) {
      throw new NotFoundException('Requested product is not available for the spike');
    }

    const requestedOrders = ratePerSecond * durationSeconds;
    const requestedUnits = requestedOrders * quantity;

    if (selectedProduct.availableStock < requestedUnits) {
      throw new BadRequestException(
        `Spike needs ${requestedUnits} units but ${selectedProduct.name} only has ${selectedProduct.availableStock} in stock. Create a larger campaign or lower the spike.`,
      );
    }

    const productId = selectedProduct.id;
    const jobId = randomUUID();

    this.spikeJob = {
      jobId,
      status: 'RUNNING',
      ratePerSecond,
      durationSeconds,
      batchIntervalMs,
      requestedOrders,
      acceptedOrders: 0,
      failedOrders: 0,
      productId,
      startedAt: nowIso(),
      finishedAt: null,
      lastError: null,
    };

    void this.executeSpikeJob({
      jobId,
      productId,
      quantity,
      ratePerSecond,
      durationSeconds,
      batchIntervalMs,
      requestedOrders,
    });

    return {
      message: `Spike accepted at ${ratePerSecond} orders/s for ${durationSeconds}s`,
      jobId,
      productId,
      quantity,
      ratePerSecond,
      durationSeconds,
      batchIntervalMs,
      requestedOrders,
      status: this.spikeJob.status,
    };
  }

  reserveInventory(body: Record<string, unknown>) {
    return this.databaseService.reserveInventory({
      orderId: this.readString(body.orderId, 'orderId'),
      productId: this.readString(body.productId, 'productId'),
      quantity: this.readNumber(body.quantity, 'quantity'),
    });
  }

  recordPayment(body: Record<string, unknown>) {
    return this.databaseService.recordPayment({
      orderId: this.readString(body.orderId, 'orderId'),
      amount: this.readNumber(body.amount, 'amount'),
      decision: body.decision === 'FAILED' ? 'FAILED' : 'SUCCEEDED',
    });
  }

  private async publishOutcome(orderId: string, outcome: WorkflowOutcome | undefined) {
    if (outcome?.status === 'CONFIRMED') {
      const event: OrderConfirmedEvent = {
        orderId,
        confirmedAt: nowIso(),
      };
      await this.kafkaService.publish(KAFKA_TOPICS.orderConfirmed, orderId, event);
      this.kafkaPublishCounter.inc({ topic: KAFKA_TOPICS.orderConfirmed });
      this.ordersConfirmedCounter.inc();
    }

    if (outcome?.status === 'CANCELLED') {
      const event: OrderCancelledEvent = {
        orderId,
        reason: outcome.reason ?? 'Order workflow was cancelled',
        cancelledAt: nowIso(),
      };
      await this.kafkaService.publish(KAFKA_TOPICS.orderCancelled, orderId, event);
      this.kafkaPublishCounter.inc({ topic: KAFKA_TOPICS.orderCancelled });
      this.ordersCancelledCounter.inc();
    }
  }

  private readString(value: unknown, field: string): string {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }

    throw new BadRequestException(`${field} is required`);
  }

  private readNumber(value: unknown, field: string): number {
    const parsed = Number(value);

    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }

    throw new BadRequestException(`${field} must be a positive number`);
  }

  private async executeSpikeJob(job: {
    jobId: string;
    productId: string;
    quantity: number;
    ratePerSecond: number;
    durationSeconds: number;
    batchIntervalMs: number;
    requestedOrders: number;
  }) {
    const totalTicks = Math.max(
      1,
      Math.ceil((job.durationSeconds * 1000) / job.batchIntervalMs),
    );
    const baseOrdersPerTick = Math.floor(job.requestedOrders / totalTicks);
    const extraOrders = job.requestedOrders % totalTicks;
    let issuedOrders = 0;

    try {
      for (let tick = 0; tick < totalTicks; tick += 1) {
        const batchSize = baseOrdersPerTick + (tick < extraOrders ? 1 : 0);

        if (batchSize <= 0) {
          continue;
        }

        const batchStartedAt = Date.now();
        const results = await Promise.allSettled(
          Array.from({ length: batchSize }).map((_, index) =>
            this.createOrder({
              productId: job.productId,
              quantity: job.quantity,
              userId: `spike-${job.jobId}-${issuedOrders + index + 1}`,
            }),
          ),
        );

        const failedOrders = results.filter((result) => result.status === 'rejected').length;
        const acceptedOrders = results.length - failedOrders;
        issuedOrders += results.length;

        this.spikeJob = {
          ...this.spikeJob,
          acceptedOrders: this.spikeJob.acceptedOrders + acceptedOrders,
          failedOrders: this.spikeJob.failedOrders + failedOrders,
        };

        const elapsedMs = Date.now() - batchStartedAt;
        const waitMs = job.batchIntervalMs - elapsedMs;

        if (waitMs > 0 && tick < totalTicks - 1) {
          await sleep(waitMs);
        }
      }

      this.spikeJob = {
        ...this.spikeJob,
        status: 'COMPLETED',
        finishedAt: nowIso(),
      };
      this.logger.log(
        `Spike ${job.jobId} completed with ${this.spikeJob.acceptedOrders}/${job.requestedOrders} accepted orders`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown spike error';

      this.spikeJob = {
        ...this.spikeJob,
        status: 'FAILED',
        finishedAt: nowIso(),
        lastError: message,
      };
      this.logger.error(`Spike ${job.jobId} failed: ${message}`);
    }
  }
}
