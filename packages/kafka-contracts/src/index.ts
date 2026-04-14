export const KAFKA_TOPICS = {
  orderCreated: 'order.created',
  inventoryReserved: 'inventory.reserved',
  inventoryRejected: 'inventory.rejected',
  paymentSucceeded: 'payment.succeeded',
  paymentFailed: 'payment.failed',
  orderConfirmed: 'order.confirmed',
  orderCancelled: 'order.cancelled',
  notificationSent: 'notification.sent',
} as const;

export type KafkaTopic = (typeof KAFKA_TOPICS)[keyof typeof KAFKA_TOPICS];

export interface OrderCreatedEvent {
  orderId: string;
  userId: string;
  productId: string;
  productName: string;
  quantity: number;
  salePrice: number;
  createdAt: string;
}

export interface InventoryReservedEvent {
  orderId: string;
  reservationId: string;
  productId: string;
  quantity: number;
  salePrice: number;
  reservedAt: string;
}

export interface InventoryRejectedEvent {
  orderId: string;
  productId: string;
  quantity: number;
  reason: string;
  rejectedAt: string;
}

export interface PaymentSucceededEvent {
  orderId: string;
  paymentId: string;
  amount: number;
  processedAt: string;
}

export interface PaymentFailedEvent {
  orderId: string;
  amount: number;
  reason: string;
  processedAt: string;
}

export interface OrderConfirmedEvent {
  orderId: string;
  confirmedAt: string;
}

export interface OrderCancelledEvent {
  orderId: string;
  reason: string;
  cancelledAt: string;
}

export interface NotificationSentEvent {
  orderId: string;
  channel: 'email';
  sentAt: string;
}
