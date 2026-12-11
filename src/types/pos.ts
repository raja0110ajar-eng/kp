import type { PaymentMethod } from '@/types/domain';

export type TerminalRole = 'reseller_menu' | 'pos' | 'kiosk';

export type PosPaymentMode = 'cash' | 'non_cash';

export const NON_CASH_METHODS = [
  'qris',
  'dana',
  'ovo',
  'gopay',
  'bank_transfer',
] as const satisfies readonly PaymentMethod[];

export type NonCashPaymentMethod = (typeof NON_CASH_METHODS)[number];

export interface KioskCartItemInput {
  product_id: string;
  quantity: number;
}

export interface CreateKioskOrderResult {
  order_id: string;
  order_code: string;
  status: string;
  total: number;
}

export interface KioskOrderStatusResult {
  order_id: string;
  order_code: string;
  status: string;
  pos_payment_mode: PosPaymentMode | null;
  total: number;
  payment_method: PaymentMethod | null;
  verification_status: string | null;
  cash_received: number | null;
  change_amount: number | null;
}

export interface PosCompleteOrderResult {
  order_id: string;
  order_code: string;
  status: 'completed';
  cash_received: number | null;
  change_amount: number | null;
}