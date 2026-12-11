'use server';

import { PRODUCT_COLUMNS } from '@/lib/catalog/columns';
import { createPublicClient } from '@/lib/supabase/public';
import { UUID_REGEX } from '@/lib/admin/validation';
import type { ActionResult } from '@/lib/admin/action-result';
import {
  NON_CASH_METHODS,
  type CreateKioskOrderResult,
  type KioskCartItemInput,
  type KioskOrderStatusResult,
  type NonCashPaymentMethod,
  type PosPaymentMode,
} from '@/types/pos';
import type { ProductSummary } from '@/types/catalog';

export async function getKioskProducts(): Promise<ProductSummary[]> {
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_COLUMNS)
    .eq('is_active', true)
    .order('name', { ascending: true });

  if (error) {
    throw new Error(`Gagal memuat menu kiosk: ${error.message}`);
  }

  return (data ?? []) as unknown as ProductSummary[];
}

export async function submitKioskOrderAction(input: {
  items: KioskCartItemInput[];
  paymentMode: PosPaymentMode;
  nonCashMethod: NonCashPaymentMethod;
  customerName?: string;
}): Promise<ActionResult & { order?: CreateKioskOrderResult }> {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { ok: false, error: 'Pilih minimal 1 produk terlebih dahulu.' };
  }

  const sanitizedItems: KioskCartItemInput[] = [];
  for (const item of input.items) {
    if (!UUID_REGEX.test(item.product_id)) {
      return { ok: false, error: 'Ada produk yang tidak valid.' };
    }
    const qty = Math.trunc(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0 || qty > 999) {
      return { ok: false, error: 'Kuantitas produk tidak valid.' };
    }
    sanitizedItems.push({ product_id: item.product_id, quantity: qty });
  }

  if (input.paymentMode !== 'cash' && input.paymentMode !== 'non_cash') {
    return { ok: false, error: 'Pilih metode pembayaran Tunai atau Non-Tunai.' };
  }

  const methodToSend =
    input.paymentMode === 'cash'
      ? 'cod'
      : NON_CASH_METHODS.includes(input.nonCashMethod)
        ? input.nonCashMethod
        : 'qris';

  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc('create_kiosk_order', {
    p_items: sanitizedItems,
    p_payment_mode: input.paymentMode,
    p_non_cash_method: methodToSend,
    p_customer_name: input.customerName?.trim() || null,
    p_notes: null,
  });

  if (error) {
    if (error.message.includes('insufficient_stock')) {
      return {
        ok: false,
        error: `Stok berubah/tidak mencukupi (${error.message}). Silakan sesuaikan kuantitas.`,
      };
    }
    return { ok: false, error: `Gagal mengirim pesanan ke kasir: ${error.message}` };
  }

  const result = data as unknown as CreateKioskOrderResult;
  return {
    ok: true,
    message: 'Pesanan terkirim ke kasir.',
    order: result,
  };
}

export async function pollKioskOrderStatusAction(
  orderId: string,
): Promise<KioskOrderStatusResult | null> {
  if (!UUID_REGEX.test(orderId)) return null;
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc('get_kiosk_order_status', {
    p_order_id: orderId,
  });
  if (error || !data) return null;
  return data as unknown as KioskOrderStatusResult;
}