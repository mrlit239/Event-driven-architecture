import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  extractTraceContext,
  injectTraceHeaders,
  nowIso,
  requiredEnv,
  runInSpan,
  SpanKind,
} from '@flash-sale/common-utils';
import {
  KAFKA_TOPICS,
  NotificationSentEvent,
  OrderConfirmedEvent,
} from '@flash-sale/kafka-contracts';
import { Counter, Registry, collectDefaultMetrics } from 'prom-client';
import { Kafka, logLevel } from 'kafkajs';

@Injectable()
export class AppService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppService.name);
  private readonly registry = new Registry();
  private readonly processedCounter = new Counter({
    name: 'notification_events_processed_total',
    help: 'Total order.confirmed events handled by notification-service',
    registers: [this.registry],
  });
  private readonly failureCounter = new Counter({
    name: 'notification_failures_total',
    help: 'Total simulated notification failures',
    registers: [this.registry],
  });
  private readonly publishedCounter = new Counter({
    name: 'notification_events_published_total',
    help: 'Total notification.sent events published',
    registers: [this.registry],
  });
  private scenario: 'normal' | 'notification-down' = 'normal';
  private readonly brokers = requiredEnv('KAFKA_BROKERS', 'localhost:9092')
    .split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);
  private readonly kafka = new Kafka({
    clientId: 'notification-service',
    brokers: this.brokers,
    logLevel: logLevel.NOTHING,
  });
  private readonly consumer = this.kafka.consumer({
    groupId: 'notification-service-group',
  });
  private readonly producer = this.kafka.producer();

  constructor() {
    collectDefaultMetrics({
      prefix: 'notification_service_node_',
      register: this.registry,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.producer.connect();
    await this.consumer.connect();
    await this.consumer.subscribe({
      topic: KAFKA_TOPICS.orderConfirmed,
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
            const event = JSON.parse(rawValue) as OrderConfirmedEvent;
            this.processedCounter.inc();

            if (this.scenario === 'notification-down') {
              this.failureCounter.inc();
              this.logger.error(
                `Simulated notification outage for order ${event.orderId}`,
              );
              return;
            }

            this.logger.log(`Sent email notification for order ${event.orderId}`);

            const payload: NotificationSentEvent = {
              orderId: event.orderId,
              channel: 'email',
              sentAt: nowIso(),
            };
            await this.publish(KAFKA_TOPICS.notificationSent, event.orderId, payload);
          },
          parentContext,
        );
      },
    });
    this.logger.log('notification-service is ready');
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([
      this.consumer.disconnect(),
      this.producer.disconnect(),
    ]);
  }

  getHealth() {
    return {
      service: 'notification-service',
      healthy: true,
      scenario: this.scenario,
      updatedAt: nowIso(),
    };
  }

  getMetricsContentType(): string {
    return this.registry.contentType;
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  setScenario(body: Record<string, unknown>) {
    const mode = body.mode;

    if (mode !== 'normal' && mode !== 'notification-down') {
      throw new BadRequestException(
        'mode must be either normal or notification-down',
      );
    }

    this.scenario = mode;

    return {
      service: 'notification-service',
      scenario: this.scenario,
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
        this.publishedCounter.inc();
      },
    );
  }
}
