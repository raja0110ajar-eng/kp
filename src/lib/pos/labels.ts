import type { NonCashPaymentMethod, PosPaymentMode, TerminalRole } from '@/types/pos';

export const TERMINAL_ROLE_LABEL: Record<TerminalRole, string> = {
  reseller_menu: 'Reseller (Kelola Menu)',
  pos: 'Kasir POS',
  kiosk: 'Touchscreen Pelanggan',
};

export const TERMINAL_ROLE_DEST: Record<TerminalRole, string> = {
  reseller_menu: '/reseller/menu',
  pos: '/kasir',
  kiosk: '/kiosk',
};  

export const POS_PAYMENT_MODE_LABEL: Record<PosPaymentMode, string> = {
  cash: 'Tunai',
  non_cash: 'Non-Tunai',
};

export const NON_CASH_METHOD_LABEL: Record<NonCashPaymentMethod, string> = {
  qris: 'QRIS',
  dana: 'DANA',
  ovo: 'OVO',
  gopay: 'GoPay',
  bank_transfer: 'Transfer bank',
};

export function computeCashChange(total: number, cashReceived: number): number | null {
  if (!Number.isFinite(total) || !Number.isFinite(cashReceived)) return null;
  if (cashReceived < total) return null;
  return cashReceived - total;
}