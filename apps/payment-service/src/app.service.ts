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
  postJson,
  requiredEnv,
  runInSpan,
  sleep,
  SpanKind,
} from '@flash-sale/common-utils';
import {
  KAFKA_TOPICS,
  InventoryReservedEvent,
  PaymentSucceededEvent,
} from '@flash-sale/kafka-contracts';
import { Counter, Registry, collectDefaultMetrics } from 'prom-client';
import { Kafka, logLevel } from 'kafkajs';

@Injectable()
export class AppService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppService.name);
  private readonly registry = new Registry();
  private readonly processedCounter = new Counter({
    name: 'payment_events_processed_total',
    help: 'Total inventory.reserved events handled by payment-service',
    registers: [this.registry],
  });
  private readonly publishedCounter = new Counter({
    name: 'payment_events_published_total',
    help: 'Total payment events published',
    registers: [this.registry],
    labelNames: ['topic'] as const,
  });
  private readonly skippedCounter = new Counter({
    name: 'payment_events_skipped_total',
    help: 'Total stale inventory.reserved events skipped by payment-service',
    registers: [this.registry],
  });
  private scenario: 'normal' | 'payment-slow' = 'normal';
  private consumerJoinedGroup = false;
  private producerConnected = false;
  private restartScheduled = false;
  private shuttingDown = false;
  private readonly brokers = requiredEnv('KAFKA_BROKERS', 'localhost:9092')
    .split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);
  private readonly kafka = new Kafka({
    clientId: 'payment-service',
    brokers: this.brokers,
    logLevel: logLevel.NOTHING,
  });
  private readonly consumer = this.kafka.consumer({
    groupId: 'payment-service-group',
  });
  private readonly producer = this.kafka.producer();
  private readonly orderServiceUrl = requiredEnv(
    'ORDER_SERVICE_URL',
    'http://localhost:3000',
  );

  constructor() {
    collectDefaultMetrics({
      prefix: 'payment_service_node_',
      register: this.registry,
    });
    this.registerConsumerLifecycle();
  }

  async onModuleInit(): Promise<void> {
    await this.producer.connect();
    this.producerConnected = true;
    await this.startConsumer();
    this.logger.log('payment-service is ready');
  }

  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;
    await Promise.allSettled([
      this.consumer.disconnect(),
      this.producer.disconnect(),
    ]);
  }

  getHealth() {
    return {
      service: 'payment-service',
      healthy: this.producerConnected && this.consumerJoinedGroup,
      kafkaConsumerJoined: this.consumerJoinedGroup,
      kafkaProducerConnected: this.producerConnected,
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

    if (mode !== 'normal' && mode !== 'payment-slow') {
      throw new BadRequestException('mode must be either normal or payment-slow');
    }

    this.scenario = mode;

    return {
      service: 'payment-service',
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
        this.publishedCounter.inc({ topic });
      },
    );
  }

  private registerConsumerLifecycle() {
    this.consumer.on(this.consumer.events.GROUP_JOIN, () => {
      this.consumerJoinedGroup = true;
      this.restartScheduled = false;
      this.logger.log('payment-service consumer joined Kafka group');
    });

    this.consumer.on(this.consumer.events.DISCONNECT, () => {
      this.consumerJoinedGroup = false;

      if (!this.shuttingDown) {
        this.scheduleConsumerRestart('disconnect');
      }
    });

    this.consumer.on(this.consumer.events.CRASH, (event: any) => {
      this.consumerJoinedGroup = false;
      const error =
        event?.payload?.error instanceof Error
          ? event.payload.error.message
          : 'Unknown Kafka consumer crash';

      this.logger.error(`payment-service consumer crashed: ${error}`);

      if (!this.shuttingDown) {
        this.scheduleConsumerRestart('crash');
      }
    });
  }

  private scheduleConsumerRestart(reason: string) {
    if (this.restartScheduled || this.shuttingDown) {
      return;
    }

    this.restartScheduled = true;
    this.logger.warn(`Scheduling payment consumer restart after ${reason}`);

    setTimeout(() => {
      void this.restartConsumer(reason);
    }, 1000);
  }

  private async restartConsumer(reason: string) {
    if (this.shuttingDown) {
      return;
    }

    try {
      await this.consumer.disconnect().catch(() => undefined);
      await this.startConsumer();
      this.logger.log(`payment-service consumer restarted after ${reason}`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown payment consumer restart error';

      this.logger.error(`Failed to restart payment consumer after ${reason}: ${message}`);
      this.restartScheduled = false;
      this.scheduleConsumerRestart('restart-failure');
    }
  }

  private async startConsumer() {
    await this.consumer.connect();
    await this.consumer.subscribe({
      topic: KAFKA_TOPICS.inventoryReserved,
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
            const event = JSON.parse(rawValue) as InventoryReservedEvent;

            if (this.scenario === 'payment-slow') {
              await sleep(3000);
            }

            const amount = Number((event.salePrice * event.quantity).toFixed(2));
            const result = await postJson<{
              decision: 'SUCCEEDED' | 'FAILED' | 'SKIPPED';
              paymentId?: string;
              reason?: string;
            }>(`${this.orderServiceUrl}/internal/payments/record`, {
              orderId: event.orderId,
              amount,
              decision: 'SUCCEEDED',
            });

            this.processedCounter.inc();

            if (result.decision === 'SKIPPED') {
              this.skippedCounter.inc();
              this.logger.warn(
                `Skipped stale payment event for order ${event.orderId}: ${result.reason ?? 'unknown reason'}`,
              );
              return;
            }

            const payload: PaymentSucceededEvent = {
              orderId: event.orderId,
              paymentId: result.paymentId ?? 'unknown',
              amount,
              processedAt: nowIso(),
            };
            await this.publish(KAFKA_TOPICS.paymentSucceeded, event.orderId, payload);
          },
          parentContext,
        );
      },
    });
  }
}
