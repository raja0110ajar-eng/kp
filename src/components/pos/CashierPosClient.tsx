'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Loader2,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  completePosOrderAction,
  getPosQueueOrders,
  type PosQueueOrder,
} from '@/lib/pos/actions/cashier';
import {
  NON_CASH_METHOD_LABEL,
  POS_PAYMENT_MODE_LABEL,
  computeCashChange,
} from '@/lib/pos/labels';
import { PAYMENT_METHOD_LABEL } from '@/lib/admin/labels';
import { formatDateTime, formatRupiah } from '@/lib/format';
import { formatOrderCode } from '@/lib/orders/order-code';
import type { PaymentMethod } from '@/types/domain';
import { NON_CASH_METHODS, type NonCashPaymentMethod } from '@/types/pos';

const QUICK_CASH_DENOMINATIONS = [10000, 20000, 50000, 100000] as const;

export function CashierPosClient({
  initialOrders,
}: {
  initialOrders: PosQueueOrder[];
}) {
  const [orders, setOrders] = useState<PosQueueOrder[]>(initialOrders);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialOrders[0]?.id ?? null,
  );
  const [refreshing, setRefreshing] = useState(false);

  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('cod');
  const [cashInput, setCashInput] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCompleted, setLastCompleted] = useState<{
    orderCode: string;
    total: number;
    cashReceived: number | null;
    changeAmount: number | null;
  } | null>(null);

  const refreshQueue = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const latest = await getPosQueueOrders();
      setOrders(latest);
      setSelectedId((prev) => {
        if (prev && latest.some((o) => o.id === prev)) return prev;
        return latest[0]?.id ?? null;
      });
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshQueue(false);
    }, 3000);
    return () => clearInterval(timer);
  }, [refreshQueue]);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === selectedId) ?? null,
    [orders, selectedId],
  );

  // Sinkronkan metode pembayaran default saat memilih antrean baru.
  useEffect(() => {
    if (!activeOrder) return;
    if (activeOrder.posPaymentMode === 'cash' || activeOrder.paymentMethod === 'cod') {
      setSelectedMethod('cod');
      setCashInput(String(activeOrder.total));
    } else if (
      activeOrder.paymentMethod &&
      NON_CASH_METHODS.includes(activeOrder.paymentMethod as NonCashPaymentMethod)
    ) {
      setSelectedMethod(activeOrder.paymentMethod);
      setCashInput('');
    } else {
      setSelectedMethod('qris');
      setCashInput('');
    }
    setError(null);
  }, [activeOrder]);

  const parsedCash = useMemo(() => {
    const cleaned = cashInput.replace(/[^0-9]/g, '');
    if (!cleaned) return null;
    const num = Number.parseInt(cleaned, 10);
    return Number.isFinite(num) ? num : null;
  }, [cashInput]);

  const changeAmount = useMemo(() => {
    if (!activeOrder || selectedMethod !== 'cod' || parsedCash === null) return null;
    return computeCashChange(activeOrder.total, parsedCash);
  }, [activeOrder, selectedMethod, parsedCash]);

  async function handleCompleteTransaction() {
    if (!activeOrder) return;
    setSubmitting(true);
    setError(null);

    const res = await completePosOrderAction({
      orderId: activeOrder.id,
      method: selectedMethod,
      cashReceived: selectedMethod === 'cod' ? parsedCash : null,
    });

    setSubmitting(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setLastCompleted({
      orderCode: activeOrder.orderCode,
      total: activeOrder.total,
      cashReceived: res.result?.cash_received ?? (selectedMethod === 'cod' ? parsedCash : null),
      changeAmount: res.result?.change_amount ?? changeAmount,
    });

    await refreshQueue(false);
  }

  return (
    <div className="space-y-5">
      {lastCompleted ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success-line bg-success-soft p-4 text-sm text-success-ink"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
            <div>
              <p className="font-bold">
                Transaksi {formatOrderCode(lastCompleted.orderCode)} selesai — Total{' '}
                {formatRupiah(lastCompleted.total)}
              </p>
              {lastCompleted.changeAmount !== null && lastCompleted.changeAmount >= 0 ? (
                <p className="text-xs text-ink">
                  Uang diterima: {formatRupiah(lastCompleted.cashReceived ?? 0)} · Kembalian:{' '}
                  <strong>{formatRupiah(lastCompleted.changeAmount)}</strong>
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastCompleted(null)}
            className="text-xs font-bold underline"
          >
            Tutup
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
        {/* Daftar antrean dari layar touchscreen pelanggan */}
        <section aria-label="Antrean layar pelanggan" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Users className="h-4 w-4 text-primary" aria-hidden />
              Antrean Masuk ({orders.length})
            </h2>
            <button
              type="button"
              onClick={() => void refreshQueue(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink transition hover:bg-soft"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
              Segarkan
            </button>
          </div>

          {orders.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">
              Belum ada antrean pesanan baru dari layar touchscreen pelanggan.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {orders.map((order) => {
                const isSelected = order.id === activeOrder?.id;
                const modeLabel =
                  order.posPaymentMode === 'cash'
                    ? POS_PAYMENT_MODE_LABEL.cash
                    : order.paymentMethod &&
                        NON_CASH_METHODS.includes(order.paymentMethod as NonCashPaymentMethod)
                      ? `${POS_PAYMENT_MODE_LABEL.non_cash} · ${NON_CASH_METHOD_LABEL[order.paymentMethod as NonCashPaymentMethod]}`
                      : POS_PAYMENT_MODE_LABEL.non_cash;

                return (
                  <li key={order.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(order.id)}
                      className={`w-full rounded-2xl border p-4 text-left transition ${
                        isSelected
                          ? 'border-primary bg-primary/5'
                          : 'border-line bg-surface hover:bg-soft/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-extrabold text-ink">
                          {formatOrderCode(order.orderCode)}
                        </span>
                        <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-bold text-ink">
                          {modeLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {order.customerName} · {formatDateTime(order.createdAt)}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-sm">
                        <span className="text-xs text-muted">
                          {order.items.reduce((sum, i) => sum + i.quantity, 0)} item
                        </span>
                        <span className="font-extrabold text-primary">
                          {formatRupiah(order.total)}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Panel proses pembayaran & penyelesaian transaksi */}
        <section
          aria-label="Detail dan pembayaran kasir"
          className="h-fit space-y-5 rounded-3xl border border-line bg-surface p-5 sm:p-6"
        >
          {!activeOrder ? (
            <p className="py-10 text-center text-sm text-muted">
              Pilih salah satu antrean di sebelah kiri untuk memproses pembayaran.
            </p>
          ) : (
            <>
              <header className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-4">
                <div>
                  <h2 className="text-xl font-extrabold text-ink">
                    {formatOrderCode(activeOrder.orderCode)}
                  </h2>
                  <p className="text-xs text-muted">
                    Pilihan awal layar pelanggan:{' '}
                    <strong>
                      {activeOrder.posPaymentMode
                        ? POS_PAYMENT_MODE_LABEL[activeOrder.posPaymentMode]
                        : '-'}
                    </strong>
                    {activeOrder.paymentMethod
                      ? ` (${PAYMENT_METHOD_LABEL[activeOrder.paymentMethod]})`
                      : ''}
                  </p>
                </div>
                <p className="text-2xl font-extrabold text-ink">
                  {formatRupiah(activeOrder.total)}
                </p>
              </header>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Rincian Pesanan
                </h3>
                <ul className="divide-y divide-line rounded-2xl border border-line bg-soft/40 px-4 text-sm">
                  {activeOrder.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div>
                        <p className="font-semibold text-ink">{item.productName}</p>
                        <p className="text-xs text-muted">
                          {formatRupiah(item.unitPrice)} × {item.quantity}
                        </p>
                      </div>
                      <span className="font-bold text-ink">{formatRupiah(item.lineTotal)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Pilihan metode saat kasir menuntaskan transaksi */}
              <div className="space-y-3">
                <span className="block text-sm font-bold text-ink">Metode Pembayaran Diterima</span>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setSelectedMethod('cod')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                      selectedMethod === 'cod'
                        ? 'border-primary bg-primary text-white'
                        : 'border-line bg-surface text-ink hover:bg-soft'
                    }`}
                  >
                    <Banknote className="h-4 w-4" aria-hidden />
                    Tunai
                  </button>
                  {NON_CASH_METHODS.map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setSelectedMethod(method)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                        selectedMethod === method
                          ? 'border-primary bg-primary text-white'
                          : 'border-line bg-surface text-ink hover:bg-soft'
                      }`}
                    >
                      <CreditCard className="h-4 w-4" aria-hidden />
                      {NON_CASH_METHOD_LABEL[method]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Kalkulator uang tunai & kembalian */}
              {selectedMethod === 'cod' ? (
                <div className="space-y-3 rounded-2xl bg-soft p-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted">
                      Uang Tunai Diterima
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={cashInput}
                      onChange={(e) => setCashInput(e.target.value)}
                      placeholder="Contoh: 50000"
                      className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-base font-bold text-ink focus:border-primary"
                    />
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setCashInput(String(activeOrder.total))}
                      className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-sunken"
                    >
                      Uang Pas ({formatRupiah(activeOrder.total)})
                    </button>
                    {QUICK_CASH_DENOMINATIONS.map((nominal) => (
                      <button
                        key={nominal}
                        type="button"
                        onClick={() => setCashInput(String(nominal))}
                        className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-sunken"
                      >
                        {formatRupiah(nominal)}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between border-t border-line pt-3 text-sm">
                    <span className="font-semibold text-muted">Kembalian</span>
                    <span
                      className={`text-lg font-extrabold ${
                        changeAmount !== null ? 'text-success-ink' : 'text-danger-ink'
                      }`}
                    >
                      {changeAmount !== null ? formatRupiah(changeAmount) : 'Uang belum cukup'}
                    </span>
                  </div>
                </div>
              ) : null}

              {error ? (
                <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger-ink">
                  {error}
                </p>
              ) : null}

              <button
                type="button"
                disabled={submitting || (selectedMethod === 'cod' && changeAmount === null)}
                onClick={() => void handleCompleteTransaction()}
                className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-6 text-base font-extrabold text-white transition hover:bg-primary-hover disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                ) : (
                  <CheckCircle2 className="h-5 w-5" aria-hidden />
                )}
                {selectedMethod === 'cod'
                  ? 'Setujui & Selesaikan Tunai'
                  : 'Konfirmasi Lunas & Selesaikan'}
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}