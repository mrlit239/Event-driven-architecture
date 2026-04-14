import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  extractTraceContext,
  injectTraceHeaders,
  nowIso,
  postJson,
  requiredEnv,
  runInSpan,
  SpanKind,
} from '@flash-sale/common-utils';
import {
  InventoryRejectedEvent,
  InventoryReservedEvent,
  KAFKA_TOPICS,
  OrderCreatedEvent,
} from '@flash-sale/kafka-contracts';
import { Counter, Registry, collectDefaultMetrics } from 'prom-client';
import { Kafka, logLevel } from 'kafkajs';

@Injectable()
export class AppService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppService.name);
  private readonly registry = new Registry();
  private readonly processedCounter = new Counter({
    name: 'inventory_events_processed_total',
    help: 'Total inventory workflow events handled by inventory-service',
    registers: [this.registry],
  });
  private readonly publishedCounter = new Counter({
    name: 'inventory_events_published_total',
    help: 'Total inventory decision events published',
    registers: [this.registry],
    labelNames: ['topic'] as const,
  });
  private readonly skippedCounter = new Counter({
    name: 'inventory_events_skipped_total',
    help: 'Total stale inventory workflow events skipped by inventory-service',
    registers: [this.registry],
  });
  private readonly brokers = requiredEnv('KAFKA_BROKERS', 'localhost:9092')
    .split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);
  private readonly kafka = new Kafka({
    clientId: 'inventory-service',
    brokers: this.brokers,
    logLevel: logLevel.NOTHING,
  });
  private readonly consumer = this.kafka.consumer({ groupId: 'inventory-service-group' });
  private readonly producer = this.kafka.producer();
  private readonly orderServiceUrl = requiredEnv('ORDER_SERVICE_URL', 'http://localhost:3000');

  constructor() {
    collectDefaultMetrics({
      prefix: 'inventory_service_node_',
      register: this.registry,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.producer.connect();
    await this.consumer.connect();
    await this.consumer.subscribe({
      topic: KAFKA_TOPICS.orderCreated,
      fromBeginning: false,
    });
    await this.consumer.run({
      eachMessage: async ({ topic, message }) => {
        if (!message.value) {
          return;
        }

        const rawValue = message.value.toString();

        const parentContext = extractTraceContext(
          message.headers as Record<string, unknown> | undefined,
        );

        await runInSpan(
          `kafka consume ${topic}`,
          {
            kind: SpanKind.CONSUMER,
            attributes: {
              'messaging.system': 'kafka',
              'messaging.destination.name': topic,
              'messaging.operation': 'process',
            },
          },
          async () => {
            const event = JSON.parse(rawValue) as OrderCreatedEvent;
            const decision = await postJson<{
              decision: 'RESERVED' | 'REJECTED' | 'SKIPPED';
              reservationId?: string;
              reason?: string;
            }>(`${this.orderServiceUrl}/internal/inventory/reserve`, {
              orderId: event.orderId,
              productId: event.productId,
              quantity: event.quantity,
            });

            this.processedCounter.inc();

            if (decision.decision === 'SKIPPED') {
              this.skippedCounter.inc();
              this.logger.warn(
                `Skipped stale inventory event for order ${event.orderId}: ${decision.reason ?? 'unknown reason'}`,
              );
              return;
            }

            if (decision.decision === 'RESERVED') {
              const payload: InventoryReservedEvent = {
                orderId: event.orderId,
                reservationId: decision.reservationId ?? 'unknown',
                productId: event.productId,
                quantity: event.quantity,
                salePrice: event.salePrice,
                reservedAt: nowIso(),
              };
              await this.publish(KAFKA_TOPICS.inventoryReserved, event.orderId, payload);
              return;
            }

            const payload: InventoryRejectedEvent = {
              orderId: event.orderId,
              productId: event.productId,
              quantity: event.quantity,
              reason: decision.reason ?? 'Inventory reservation rejected',
              rejectedAt: nowIso(),
            };
            await this.publish(KAFKA_TOPICS.inventoryRejected, event.orderId, payload);
          },
          parentContext,
        );
      },
    });
    this.logger.log('inventory-service is ready');
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.consumer.disconnect(), this.producer.disconnect()]);
  }

  getHealth() {
    return {
      service: 'inventory-service',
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

  setScenario() {
    return {
      service: 'inventory-service',
      scenario: 'normal',
      note: 'Inventory service keeps a single normal mode in this MVP.',
      updatedAt: nowIso(),
    };
  }

  private async publish(topic: string, key: string, payload: unknown) {
    await runInSpan(
      `kafka publish ${topic}`,
      {
        kind: SpanKind.PRODUCER,
        attributes: {
          'messaging.system': 'kafka',
          'messaging.destination.name': topic,
          'messaging.operation': 'publish',
        },
      },
      async () => {
        await this.producer.send({
          topic,
          messages: [
            {
              key,
              headers: injectTraceHeaders({
                'content-type': 'application/json',
              }),
              value: JSON.stringify(payload),
            },
          ],
        });
        this.publishedCounter.inc({ topic });
      },
    );
  }
}
