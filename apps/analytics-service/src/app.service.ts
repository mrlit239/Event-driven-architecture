import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  extractTraceContext,
  nowIso,
  requiredEnv,
  runInSpan,
  SpanKind,
} from '@flash-sale/common-utils';
import { KAFKA_TOPICS } from '@flash-sale/kafka-contracts';
import { Counter, Gauge, Registry, collectDefaultMetrics } from 'prom-client';
import { Kafka, logLevel } from 'kafkajs';

@Injectable()
export class AppService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppService.name);
  private readonly registry = new Registry();
  private readonly consumedCounter = new Counter({
    name: 'analytics_events_consumed_total',
    help: 'Total Kafka events consumed by analytics-service',
    registers: [this.registry],
    labelNames: ['topic'] as const,
  });
  private readonly confirmedGauge = new Gauge({
    name: 'analytics_confirmed_orders',
    help: 'Current number of confirmed orders observed by analytics-service',
    registers: [this.registry],
  });
  private readonly cancelledGauge = new Gauge({
    name: 'analytics_cancelled_orders',
    help: 'Current number of cancelled orders observed by analytics-service',
    registers: [this.registry],
  });
  private readonly summary = {
    orderCreated: 0,
    inventoryReserved: 0,
    inventoryRejected: 0,
    paymentSucceeded: 0,
    paymentFailed: 0,
    orderConfirmed: 0,
    orderCancelled: 0,
    notificationSent: 0,
  };
  private readonly brokers = requiredEnv('KAFKA_BROKERS', 'localhost:9092')
    .split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);
  private readonly kafka = new Kafka({
    clientId: 'analytics-service',
    brokers: this.brokers,
    logLevel: logLevel.NOTHING,
  });
  private readonly consumer = this.kafka.consumer({
    groupId: 'analytics-service-group',
  });

  constructor() {
    collectDefaultMetrics({
      prefix: 'analytics_service_node_',
      register: this.registry,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.consumer.connect();
    await this.consumer.subscribe({
      topics: Object.values(KAFKA_TOPICS),
      fromBeginning: false,
    });
    await this.consumer.run({
      eachMessage: async ({ topic, message }) => {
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
            this.consumedCounter.inc({ topic });
            this.bumpSummary(topic);
          },
          parentContext,
        );
      },
    });
    this.logger.log('analytics-service is ready');
  }

  async onModuleDestroy(): Promise<void> {
    await this.consumer.disconnect();
  }

  getHealth() {
    return {
      service: 'analytics-service',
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

  getSummary() {
    return {
      ...this.summary,
      updatedAt: nowIso(),
    };
  }

  private bumpSummary(topic: string) {
    if (topic === KAFKA_TOPICS.orderCreated) {
      this.summary.orderCreated += 1;
    }
    if (topic === KAFKA_TOPICS.inventoryReserved) {
      this.summary.inventoryReserved += 1;
    }
    if (topic === KAFKA_TOPICS.inventoryRejected) {
      this.summary.inventoryRejected += 1;
    }
    if (topic === KAFKA_TOPICS.paymentSucceeded) {
      this.summary.paymentSucceeded += 1;
    }
    if (topic === KAFKA_TOPICS.paymentFailed) {
      this.summary.paymentFailed += 1;
    }
    if (topic === KAFKA_TOPICS.orderConfirmed) {
      this.summary.orderConfirmed += 1;
      this.confirmedGauge.set(this.summary.orderConfirmed);
    }
    if (topic === KAFKA_TOPICS.orderCancelled) {
      this.summary.orderCancelled += 1;
      this.cancelledGauge.set(this.summary.orderCancelled);
    }
    if (topic === KAFKA_TOPICS.notificationSent) {
      this.summary.notificationSent += 1;
    }
  }
}
