export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED';

export type InventoryDecision = 'RESERVED' | 'REJECTED';

export type PaymentDecision = 'SUCCEEDED' | 'FAILED';

export type ScenarioMode =
  | 'normal'
  | 'spike'
  | 'payment-slow'
  | 'notification-down';

export interface ProductSummary {
  id: string;
  name: string;
  originalPrice: number;
  salePrice: number;
  availableStock: number;
  flashSaleEnabled: boolean;
}

export interface CampaignSummary {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  productId: string;
  salePrice: number;
  stock: number;
}

export interface OrderTimelineEntry {
  at: string;
  type: string;
  message: string;
}

export interface OrderSummary {
  id: string;
  userId: string;
  productId: string;
  productName: string;
  quantity: number;
  status: OrderStatus;
  inventoryStatus: InventoryDecision | 'PENDING';
  paymentStatus: PaymentDecision | 'PENDING';
  salePrice: number;
  createdAt: string;
  updatedAt: string;
  timeline: OrderTimelineEntry[];
}

export interface ServiceHealthSummary {
  service: string;
  healthy: boolean;
  scenario: ScenarioMode;
  updatedAt: string;
}
