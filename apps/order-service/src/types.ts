import { OrderStatus } from '@flash-sale/shared-types';

export interface ProductRow {
  id: string;
  name: string;
  original_price: string;
  sale_price: string;
  available_stock: number;
  flash_sale_enabled: boolean;
}

export interface CampaignRow {
  id: string;
  name: string;
  starts_at: Date;
  ends_at: Date;
  is_active: boolean;
  product_id: string;
  sale_price: string;
  stock: number;
}

export interface OrderRow {
  id: string;
  user_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  status: OrderStatus;
  inventory_status: string;
  payment_status: string;
  sale_price: string;
  created_at: Date;
  updated_at: Date;
}

export interface TimelineRow {
  order_id: string;
  event_type: string;
  message: string;
  created_at: Date;
}

export interface ReservationDecision {
  decision: 'RESERVED' | 'REJECTED' | 'SKIPPED';
  reservationId?: string;
  reason?: string;
}

export interface PaymentDecision {
  decision: 'SUCCEEDED' | 'FAILED' | 'SKIPPED';
  paymentId?: string;
  reason?: string;
}

export interface WorkflowOutcome {
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
  reason?: string;
}
