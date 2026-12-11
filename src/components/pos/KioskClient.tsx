'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Loader2,
  Minus,
  Package,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import {
  pollKioskOrderStatusAction,
  submitKioskOrderAction,
} from '@/lib/pos/actions/kiosk';
import {
  NON_CASH_METHOD_LABEL,
  POS_PAYMENT_MODE_LABEL,
} from '@/lib/pos/labels';
import { formatRupiah } from '@/lib/format';
import { getPublicAssetUrl } from '@/lib/assets';
import type { ProductSummary } from '@/types/catalog';
import {
  NON_CASH_METHODS,
  type CreateKioskOrderResult,
  type KioskOrderStatusResult,
  type NonCashPaymentMethod,
  type PosPaymentMode,
} from '@/types/pos';
import { formatOrderCode } from '@/lib/orders/order-code';

interface SubmittedSnapshot {
  order: CreateKioskOrderResult;
  paymentMode: PosPaymentMode;
  nonCashMethod: NonCashPaymentMethod;
  lines: Array<{
    productId: string;
    name: string;
    price: number;
    quantity: number;
    subtotal: number;
  }>;
}

export function KioskClient({ products }: { products: ProductSummary[] }) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [paymentMode, setPaymentMode] = useState<PosPaymentMode>('cash');
  const [nonCashMethod, setNonCashMethod] = useState<NonCashPaymentMethod>('qris');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedSnapshot | null>(null);
  const [liveStatus, setLiveStatus] = useState<KioskOrderStatusResult | null>(null);

  function updateQty(product: ProductSummary, delta: number) {
    setError(null);
    setQuantities((prev) => {
      const current = prev[product.id] ?? 0;
      const next = Math.max(0, Math.min(product.stock, current + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      }
      return { ...prev, [product.id]: next };
    });
  }

  const cartLines = useMemo(() => {
    const lines: Array<{
      product: ProductSummary;
      quantity: number;
      subtotal: number;
    }> = [];

    for (const product of products) {
      const qty = quantities[product.id] ?? 0;
      if (qty > 0) {
        lines.push({
          product,
          quantity: qty,
          subtotal: product.price * qty,
        });
      }
    }
    return lines;
  }, [products, quantities]);

  const grandTotal = useMemo(
    () => cartLines.reduce((sum, line) => sum + line.subtotal, 0),
    [cartLines],
  );

  // Pantau status pesanan setelah dikirim ke kasir (agar saat Tunai disetujui/selesai muncul Transaksi Sukses).
  useEffect(() => {
    if (!submitted) return;
    let cancelled = false;

    async function checkStatus() {
      if (!submitted) return;
      const res = await pollKioskOrderStatusAction(submitted.order.order_id);
      if (!cancelled && res) {
        setLiveStatus(res);
      }
    }

    void checkStatus();
    const timer = setInterval(() => {
      void checkStatus();
    }, 2500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [submitted]);

  async function handleSendToCashier() {
    if (cartLines.length === 0) {
      setError('Pilih minimal 1 menu terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setError(null);

    const payloadItems = cartLines.map((line) => ({
      product_id: line.product.id,
      quantity: line.quantity,
    }));

    const res = await submitKioskOrderAction({
      items: payloadItems,
      paymentMode,
      nonCashMethod,
    });

    setSubmitting(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    if (!res.order) {
      setError('Data pesanan dari kasir tidak diterima.');
      return;
    }

    setSubmitted({
      order: res.order,
      paymentMode,
      nonCashMethod,
      lines: cartLines.map((line) => ({
        productId: line.product.id,
        name: line.product.name,
        price: line.product.price,
        quantity: line.quantity,
        subtotal: line.subtotal,
      })),
    });
    setLiveStatus({
      order_id: res.order.order_id,
      order_code: res.order.order_code,
      status: res.order.status,
      pos_payment_mode: paymentMode,
      total: res.order.total,
      payment_method: paymentMode === 'cash' ? 'cod' : nonCashMethod,
      verification_status: 'awaiting_review',
      cash_received: null,
      change_amount: null,
    });
  }

  function resetKiosk() {
    setSubmitted(null);
    setLiveStatus(null);
    setQuantities({});
    setError(null);
    setPaymentMode('cash');
  }

  const isSuccess =
    liveStatus?.status === 'completed' || liveStatus?.verification_status === 'verified';

  if (submitted) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 rounded-3xl border border-line bg-surface p-6 sm:p-8">
        {isSuccess ? (
          <div className="space-y-3 rounded-2xl border border-success-line bg-success-soft p-6 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-success-ink" aria-hidden />
            <h2 className="text-2xl font-extrabold text-success-ink">Transaksi Sukses</h2>
            <p className="text-sm text-ink">
              Pembayaran untuk pesanan{' '}
              <strong>{formatOrderCode(submitted.order.order_code)}</strong> telah dikonfirmasi oleh
              kasir. Terima kasih telah berbelanja!
            </p>
            {liveStatus?.change_amount !== null &&
            liveStatus?.change_amount !== undefined &&
            liveStatus.change_amount > 0 ? (
              <p className="text-sm font-bold text-ink">
                Kembalian: {formatRupiah(liveStatus.change_amount)}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-2 rounded-2xl border border-primary/30 bg-primary/5 p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Terkirim ke Kasir
            </p>
            <h2 className="text-2xl font-extrabold text-ink">
              Kode Antrean: {formatOrderCode(submitted.order.order_code)}
            </h2>
            {submitted.paymentMode === 'cash' ? (
              <p className="flex items-center gap-2 text-sm text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
                Metode <strong>Tunai</strong> — silakan lakukan pembayaran di kasir. Layar ini
                otomatis menampilkan <strong>Transaksi Sukses</strong> setelah kasir menyetujui.
              </p>
            ) : (
              <div className="space-y-1 text-sm text-ink">
                <p>
                  Metode <strong>Non-Tunai ({NON_CASH_METHOD_LABEL[submitted.nonCashMethod]})</strong>{' '}
                  dipilih.
                </p>
                <p className="text-muted">
                  Selesaikan pembayaran via{' '}
                  <strong>{NON_CASH_METHOD_LABEL[submitted.nonCashMethod]}</strong> sejumlah{' '}
                  <strong>{formatRupiah(submitted.order.total)}</strong> lalu tunjukkan/konfirmasikan
                  ke kasir.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3 rounded-2xl border border-line bg-soft/50 p-4">
          <h3 className="text-sm font-bold uppercase tracking-wider text-muted">
            Rincian Produk & Kuantitas
          </h3>
          <ul className="divide-y divide-line text-sm">
            {submitted.lines.map((line) => (
              <li
                key={line.productId}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div>
                  <p className="font-semibold text-ink">{line.name}</p>
                  <p className="text-xs text-muted">
                    {formatRupiah(line.price)} × {line.quantity}
                  </p>
                </div>
                <p className="font-bold text-ink">{formatRupiah(line.subtotal)}</p>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between border-t border-line pt-3 text-lg font-extrabold text-ink">
            <span>Total</span>
            <span>{formatRupiah(submitted.order.total)}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={resetKiosk}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-6 text-base font-bold text-white transition hover:bg-primary-hover"
        >
          <RotateCcw className="h-5 w-5" aria-hidden />
          Mulai Pesanan Baru
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.35fr_0.95fr]">
      {/* Katalog menu touchscreen */}
      <section aria-label="Pilihan menu" className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {products.map((product) => {
            const qty = quantities[product.id] ?? 0;
            const outOfStock = product.stock <= 0;
            const lineSubtotal = product.price * qty;

            return (
              <article
                key={product.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  qty > 0
                    ? 'border-primary bg-primary/5'
                    : 'border-line bg-surface'
                } ${outOfStock ? 'opacity-60' : ''}`}
              >
                <div className="flex gap-3.5">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-soft text-muted">
                    {product.image_path ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={getPublicAssetUrl(product.image_path)}
                        alt={product.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="h-7 w-7" aria-hidden />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-bold text-ink">{product.name}</h2>
                    <p className="mt-0.5 text-sm font-extrabold text-primary">
                      {formatRupiah(product.price)}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {outOfStock ? 'Stok habis' : `Stok tersedia: ${product.stock}`}
                    </p>
                    {qty > 0 ? (
                      <p className="mt-1 text-xs font-bold text-ink">
                        Subtotal: {formatRupiah(lineSubtotal)}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={qty <= 0 || outOfStock}
                    onClick={() => updateQty(product, -1)}
                    aria-label={`Kurangi ${product.name}`}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink transition hover:bg-soft disabled:opacity-40"
                  >
                    <Minus className="h-5 w-5" aria-hidden />
                  </button>
                  <span className="min-w-9 text-center text-lg font-extrabold text-ink">
                    {qty}
                  </span>
                  <button
                    type="button"
                    disabled={outOfStock || qty >= product.stock}
                    onClick={() => updateQty(product, 1)}
                    aria-label={`Tambah ${product.name}`}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-white transition hover:bg-primary-hover disabled:opacity-40"
                  >
                    <Plus className="h-5 w-5" aria-hidden />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Ringkasan kuantitas, subtotal per item, dan pilihan Tunai / Non-Tunai */}
      <aside
        aria-label="Ringkasan pesanan"
        className="h-fit space-y-5 rounded-3xl border border-line bg-surface p-5 sm:p-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-ink">Pesanan Kamu</h2>
          {cartLines.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setQuantities({});
                setError(null);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-danger-ink hover:underline"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              Kosongkan
            </button>
          ) : null}
        </div>

        {cartLines.length === 0 ? (
          <p className="rounded-2xl bg-soft p-6 text-center text-sm text-muted">
            Tap tombol <strong>+</strong> pada menu di samping untuk memilih produk dan kuantitas.
          </p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {cartLines.map(({ product, quantity, subtotal }) => (
              <li
                key={product.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-ink">{product.name}</p>
                  <p className="text-xs text-muted">
                    {formatRupiah(product.price)} × {quantity}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateQty(product, -1)}
                    aria-label={`Kurangi jumlah ${product.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-line"
                  >
                    <Minus className="h-4 w-4" aria-hidden />
                  </button>
                  <span className="w-6 text-center font-bold">{quantity}</span>
                  <button
                    type="button"
                    disabled={quantity >= product.stock}
                    onClick={() => updateQty(product, 1)}
                    aria-label={`Tambah jumlah ${product.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-line disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                  </button>
                  <span className="ml-1 min-w-20 text-right font-extrabold text-ink">
                    {formatRupiah(subtotal)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Pilihan metode pembayaran: Tunai atau Non-Tunai */}
        <div className="space-y-3 border-t border-line pt-4">
          <span className="block text-sm font-bold text-ink">Pilih Metode Pembayaran</span>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPaymentMode('cash')}
              className={`flex min-h-14 items-center justify-center gap-2 rounded-2xl border px-4 text-sm font-extrabold transition ${
                paymentMode === 'cash'
                  ? 'border-primary bg-primary text-white'
                  : 'border-line-strong bg-surface text-ink hover:bg-soft'
              }`}
            >
              <Banknote className="h-5 w-5" aria-hidden />
              {POS_PAYMENT_MODE_LABEL.cash}
            </button>
            <button
              type="button"
              onClick={() => setPaymentMode('non_cash')}
              className={`flex min-h-14 items-center justify-center gap-2 rounded-2xl border px-4 text-sm font-extrabold transition ${
                paymentMode === 'non_cash'
                  ? 'border-primary bg-primary text-white'
                  : 'border-line-strong bg-surface text-ink hover:bg-soft'
              }`}
            >
              <CreditCard className="h-5 w-5" aria-hidden />
              {POS_PAYMENT_MODE_LABEL.non_cash}
            </button>
          </div>

          {paymentMode === 'non_cash' ? (
            <div className="space-y-2 rounded-2xl bg-soft p-3.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-muted">
                Pilih Metode Non-Tunai
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {NON_CASH_METHODS.map((method) => {
                  const active = nonCashMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setNonCashMethod(method)}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                        active
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-line bg-surface text-ink hover:bg-sunken'
                      }`}
                    >
                      {NON_CASH_METHOD_LABEL[method]}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-line pt-4">
          <span className="text-base font-bold text-muted">Total Pembayaran</span>
          <span className="text-2xl font-extrabold text-ink">{formatRupiah(grandTotal)}</span>
        </div>

        {error ? (
          <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger-ink">
            {error}
          </p>
        ) : null}

        <button
          type="button"
          disabled={submitting || cartLines.length === 0}
          onClick={handleSendToCashier}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-6 text-base font-extrabold text-white transition hover:bg-primary-hover disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          ) : (
            <Send className="h-5 w-5" aria-hidden />
          )}
          Kirim ke Kasir
        </button>
      </aside>
    </div>
  );
}