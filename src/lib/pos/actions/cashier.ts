'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/service';
import { hasVerifiedTerminalAccess } from '@/lib/pos/actions/terminal-access';
import { UUID_REGEX } from '@/lib/admin/validation';
import type { ActionResult } from '@/lib/admin/action-result';
import type { PaymentMethod } from '@/types/domain';
import type { PosCompleteOrderResult } from '@/types/pos';

export interface PosQueueItemLine {
  id: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface PosQueueOrder {
  id: string;
  orderCode: string;
  customerName: string;
  status: string;
  posPaymentMode: 'cash' | 'non_cash' | null;
  paymentMethod: PaymentMethod | null;
  verificationStatus: string | null;
  total: number;
  createdAt: string;
  items: PosQueueItemLine[];
}

export interface PosCompletedOrderSummary {
  id: string;
  orderCode: string;
  customerName: string;
  paymentMethod: PaymentMethod | null;
  total: number;
  cashReceived: number | null;
  changeAmount: number | null;
  completedAt: string;
  items: PosQueueItemLine[];
}

export async function canAccessCashierPos(): Promise<boolean> {
  const verifiedPos = await hasVerifiedTerminalAccess('pos');
  if (verifiedPos) return true;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data, error } = await supabase.rpc('is_admin');
  if (error) return false;

  return data === true;
}

export async function getPosQueueOrders(): Promise<PosQueueOrder[]> {
  const allowed = await canAccessCashierPos();
  if (!allowed) return [];

  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from('orders')
    .select(
      `
      id,
      order_code,
      customer_name,
      status,
      pos_payment_mode,
      total,
      created_at,
      order_items (
        id,
        product_name,
        unit_price,
        quantity,
        line_total
      ),
      payments (
        method,
        verification_status
      )
    `,
    )
    .eq('channel', 'pos')
    .not('status', 'in', '("completed","cancelled")')
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`Gagal memuat antrean kasir: ${error.message}`);
  }

  interface RawRow {
    id: string;
    order_code: string;
    customer_name: string;
    status: string;
    pos_payment_mode: 'cash' | 'non_cash' | null;
    total: number;
    created_at: string;
    order_items: Array<{
      id: string;
      product_name: string;
      unit_price: number;
      quantity: number;
      line_total: number;
    }> | null;
    payments:
      | Array<{ method: PaymentMethod; verification_status: string }>
      | { method: PaymentMethod; verification_status: string }
      | null;
  }

  const rows = (data ?? []) as unknown as RawRow[];

  return rows.map((row) => {
    const paymentObj = Array.isArray(row.payments) ? row.payments[0] : row.payments;
    return {
      id: row.id,
      orderCode: row.order_code,
      customerName: row.customer_name,
      status: row.status,
      posPaymentMode: row.pos_payment_mode,
      paymentMethod: paymentObj?.method ?? null,
      verificationStatus: paymentObj?.verification_status ?? null,
      total: row.total,
      createdAt: row.created_at,
      items: (row.order_items ?? []).map((item) => ({
        id: item.id,
        productName: item.product_name,
        unitPrice: item.unit_price,
        quantity: item.quantity,
        lineTotal: item.line_total,
      })),
    };
  });
}

export async function getTodayCompletedPosOrders(): Promise<PosCompletedOrderSummary[]> {
  const allowed = await canAccessCashierPos();
  if (!allowed) return [];

  const supabase = createServiceRoleClient();
  const now = new Date();
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  const wibNow = new Date(now.getTime() + wibOffsetMs);
  const wibMidnightUtc = new Date(
    Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth(), wibNow.getUTCDate(), 0, 0, 0) -
      wibOffsetMs,
  );

  const { data, error } = await supabase
    .from('orders')
    .select(
      `
      id,
      order_code,
      customer_name,
      total,
      updated_at,
      order_items (
        id,
        product_name,
        unit_price,
        quantity,
        line_total
      ),
      payments (
        method,
        cash_received,
        change_amount
      )
    `,
    )
    .eq('channel', 'pos')
    .eq('status', 'completed')
    .gte('updated_at', wibMidnightUtc.toISOString())
    .order('updated_at', { ascending: false })
    .limit(50);

  if (error) {
    throw new Error(`Gagal memuat riwayat transaksi kasir: ${error.message}`);
  }

  interface RawCompletedRow {
    id: string;
    order_code: string;
    customer_name: string;
    total: number;
    updated_at: string;
    order_items: Array<{
      id: string;
      product_name: string;
      unit_price: number;
      quantity: number;
      line_total: number;
    }> | null;
    payments:
      | Array<{
          method: PaymentMethod;
          cash_received: number | null;
          change_amount: number | null;
        }>
      | {
          method: PaymentMethod;
          cash_received: number | null;
          change_amount: number | null;
        }
      | null;
  }

  return ((data ?? []) as unknown as RawCompletedRow[]).map((row) => {
    const pay = Array.isArray(row.payments) ? row.payments[0] : row.payments;
    return {
      id: row.id,
      orderCode: row.order_code,
      customerName: row.customer_name,
      paymentMethod: pay?.method ?? null,
      total: row.total,
      cashReceived: pay?.cash_received ?? null,
      changeAmount: pay?.change_amount ?? null,
      completedAt: row.updated_at,
      items: (row.order_items ?? []).map((item) => ({
        id: item.id,
        productName: item.product_name,
        unitPrice: item.unit_price,
        quantity: item.quantity,
        lineTotal: item.line_total,
      })),
    };
  });
}

export async function completePosOrderAction(input: {
  orderId: string;
  method: PaymentMethod;
  cashReceived?: number | null;
}): Promise<ActionResult & { result?: PosCompleteOrderResult }> {
  const allowed = await canAccessCashierPos();
  if (!allowed) {
    return { ok: false, error: 'Akses kasir POS belum terverifikasi.' };
  }

  if (!UUID_REGEX.test(input.orderId)) {
    return { ok: false, error: 'ID pesanan tidak valid.' };
  }

  const cashReceived =
    input.method === 'cod'
      ? input.cashReceived !== null && input.cashReceived !== undefined
        ? Math.trunc(input.cashReceived)
        : null
      : null;

  const supabase = createServiceRoleClient();
  const { data, error } = await supabase.rpc('pos_complete_order', {
    p_order_id: input.orderId,
    p_method: input.method,
    p_cash_received: cashReceived,
  });

  if (error) {
    if (error.message.includes('insufficient_cash')) {
      return { ok: false, error: 'Nominal uang tunai kurang dari total pembayaran.' };
    }
    if (error.message.includes('insufficient_stock')) {
      return {
        ok: false,
        error: `Stok produk tidak mencukupi saat penyelesaian (${error.message}). Periksa stok terbaru.`,
      };
    }
    return { ok: false, error: `Gagal menyelesaikan transaksi: ${error.message}` };
  }

  revalidatePath('/kasir');
  revalidatePath('/admin/pos');
  revalidatePath('/admin/orders');
  revalidatePath('/products');
  revalidatePath('/kiosk');

  return {
    ok: true,
    message: 'Transaksi selesai dan stok telah diperbarui.',
    result: data as unknown as PosCompleteOrderResult,
  };
}