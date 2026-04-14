import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  extractTraceContext,
  injectTraceHeaders,
  numberEnv,
  requiredEnv,
  runInSpan,
  SpanKind,
} from '@flash-sale/common-utils';
import { KAFKA_TOPICS } from '@flash-sale/kafka-contracts';
import { Admin, Consumer, Kafka, Producer, logLevel } from 'kafkajs';

@Injectable()
export class KafkaService implements OnModuleDestroy {
  private readonly brokers = requiredEnv('KAFKA_BROKERS', 'localhost:9092')
    .split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);
  private readonly kafka = new Kafka({
    clientId: 'order-service',
    brokers: this.brokers,
    logLevel: logLevel.NOTHING,
  });
  private readonly producer: Producer = this.kafka.producer();
  private readonly consumer: Consumer = this.kafka.consumer({
    groupId: 'order-service-group',
  });
  private readonly admin: Admin = this.kafka.admin();
  private ready?: Promise<void>;

  async publish(topic: string, key: string, payload: unknown): Promise<void> {
    await this.ensureReady();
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
      },
    );
  }

  async subscribe(
    handler: (topic: string, payload: unknown) => Promise<void>,
  ): Promise<void> {
    await this.ensureReady();
    await this.consumer.subscribe({
      topics: [
        KAFKA_TOPICS.inventoryReserved,
        KAFKA_TOPICS.inventoryRejected,
        KAFKA_TOPICS.paymentSucceeded,
        KAFKA_TOPICS.paymentFailed,
        KAFKA_TOPICS.notificationSent,
      ],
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
          async () => handler(topic, JSON.parse(rawValue)),
          parentContext,
        );
      },
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([
      this.consumer.disconnect(),
      this.producer.disconnect(),
      this.admin.disconnect(),
    ]);
  }

  private async ensureReady(): Promise<void> {
    if (!this.ready) {
      this.ready = this.init();
    }

    await this.ready;
  }

  private async init(): Promise<void> {
    await this.admin.connect();
    await this.admin.createTopics({
      waitForLeaders: true,
      topics: Object.values(KAFKA_TOPICS).map((topic) => ({
        topic,
        numPartitions: numberEnv('KAFKA_PARTITIONS', 3),
        replicationFactor: numberEnv('KAFKA_REPLICATION_FACTOR', 1),
      })),
    });
    await this.producer.connect();
    await this.consumer.connect();
  }
}
