'use client';

import { useEffect, useRef, useState } from 'react';
import { Printer, Receipt, RefreshCw, Unplug, Usb, X } from 'lucide-react';
import { CashierPosClient } from '@/components/pos/CashierPosClient';
import {
  ThermalReceipt,
  type ReceiptData,
  type ReceiptPaperWidth,
} from '@/components/pos/ThermalReceipt';
import {
  connectThermalPrinter,
  disconnectThermalPrinter,
  isThermalPrinterConnected,
  printReceiptToConnectedPrinter,
} from '@/lib/pos/escpos-print';
import {
  getTodayCompletedPosOrders,
  type PosCompletedOrderSummary,
  type PosQueueOrder,
} from '@/lib/pos/actions/cashier';
import { PAYMENT_METHOD_LABEL } from '@/lib/admin/labels';
import { formatDateTime, formatRupiah } from '@/lib/format';
import { formatOrderCode } from '@/lib/orders/order-code';

export function KasirWorkspaceClient({
  initialOrders,
  initialCompletedToday,
}: {
  initialOrders: PosQueueOrder[];
  initialCompletedToday: PosCompletedOrderSummary[];
}) {
  const [completedOrders, setCompletedOrders] =
    useState<PosCompletedOrderSummary[]>(initialCompletedToday);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);

  const [printerConnected, setPrinterConnected] = useState(false);
  const [connectingPrinter, setConnectingPrinter] = useState(false);
  const [autoPrintOnApprove, setAutoPrintOnApprove] = useState(true);
  const [paperWidth, setPaperWidth] = useState<ReceiptPaperWidth>('58mm');
  const [printerStatus, setPrinterStatus] = useState<string | null>(null);
  const [refreshingHistory, setRefreshingHistory] = useState(false);

  const knownCompletedIdsRef = useRef<Set<string>>(
    new Set(initialCompletedToday.map((o) => o.id)),
  );
  const autoPrintRef = useRef(autoPrintOnApprove);
  const paperWidthRef = useRef(paperWidth);

  useEffect(() => {
    autoPrintRef.current = autoPrintOnApprove;
  }, [autoPrintOnApprove]);

  useEffect(() => {
    paperWidthRef.current = paperWidth;
  }, [paperWidth]);

  useEffect(() => {
    setPrinterConnected(isThermalPrinterConnected());
    return () => {
      void disconnectThermalPrinter();
    };
  }, []);

  function toReceiptData(row: PosCompletedOrderSummary): ReceiptData {
    return {
      orderId: row.id,
      orderCode: row.orderCode,
      customerName: row.customerName,
      paymentMethod: row.paymentMethod,
      total: row.total,
      cashReceived: row.cashReceived,
      changeAmount: row.changeAmount,
      completedAt: row.completedAt,
      items: row.items,
    };
  }

  async function handleConnectPrinter() {
    setConnectingPrinter(true);
    setPrinterStatus(null);
    const res = await connectThermalPrinter(9600);
    setConnectingPrinter(false);

    if (res.ok) {
      setPrinterConnected(true);
      setPrinterStatus(
        'Printer thermal terhubung. Pesanan yang disetujui akan otomatis tercetak.',
      );
    } else {
      setPrinterConnected(false);
      setPrinterStatus(res.error ?? 'Gagal menghubungkan printer thermal.');
    }
  }

  async function handleDisconnectPrinter() {
    await disconnectThermalPrinter();
    setPrinterConnected(false);
    setPrinterStatus('Koneksi printer thermal dilepas.');
  }

  async function sendReceiptToPrinter(receipt: ReceiptData) {
    const res = await printReceiptToConnectedPrinter(receipt, paperWidthRef.current);
    setPrinterConnected(isThermalPrinterConnected());
    if (res.ok) {
      setPrinterStatus(
        `Otomatis tercetak (${paperWidthRef.current}) untuk ${formatOrderCode(receipt.orderCode)}.`,
      );
    } else {
      setPrinterStatus(res.error ?? 'Gagal mencetak ke printer thermal.');
    }
  }

  async function refreshCompletedOrders(triggerAutoPrintForNew = false) {
    setRefreshingHistory(true);
    try {
      const latestCompleted = await getTodayCompletedPosOrders();
      setCompletedOrders(latestCompleted);

      const newlyCompletedList = latestCompleted.filter(
        (row) => !knownCompletedIdsRef.current.has(row.id),
      );

      for (const row of latestCompleted) {
        knownCompletedIdsRef.current.add(row.id);
      }

      if (triggerAutoPrintForNew && newlyCompletedList.length > 0) {
        const latestNew = newlyCompletedList[0];
        const receipt = toReceiptData(latestNew);
        setActiveReceipt(receipt);

        if (autoPrintRef.current && isThermalPrinterConnected()) {
          await sendReceiptToPrinter(receipt);
        }
      }
    } finally {
      setRefreshingHistory(false);
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshCompletedOrders(true);
    }, 3000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalOmzetHariIni = completedOrders.reduce((sum, row) => sum + row.total, 0);

  return (
    <div className="space-y-8">
      <section
        aria-label="Koneksi printer thermal"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 sm:px-6 print:hidden"
      >
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Usb className="h-4 w-4 text-primary" aria-hidden />
            <span className="text-sm font-extrabold text-ink">
              Printer Thermal:{' '}
              {printerConnected ? (
                <span className="text-success-ink">Terhubung (Siap Auto-Cetak)</span>
              ) : (
                <span className="text-muted">Belum Terhubung</span>
              )}
            </span>
          </div>
          {printerStatus ? (
            <p role="status" className="text-xs font-semibold text-muted">
              {printerStatus}
            </p>
          ) : (
            <p className="text-xs text-muted">
              Klik Hubungkan Printer sekali, lalu setiap pesanan yang disetujui akan otomatis tercetak.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-soft px-3 py-2 text-xs font-bold text-ink">
            <input
              type="checkbox"
              checked={autoPrintOnApprove}
              onChange={(e) => setAutoPrintOnApprove(e.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            Auto-Cetak Disetujui
          </label>

          <select
            aria-label="Ukuran kertas printer thermal"
            value={paperWidth}
            onChange={(e) => setPaperWidth(e.target.value as ReceiptPaperWidth)}
            className="rounded-xl border border-line bg-surface px-2.5 py-2 text-xs font-bold text-ink"
          >
            <option value="58mm">58mm</option>
            <option value="80mm">80mm</option>
          </select>

          {printerConnected ? (
            <button
              type="button"
              onClick={() => void handleDisconnectPrinter()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3.5 py-2 text-xs font-bold text-muted transition hover:bg-soft hover:text-ink"
            >
              <Unplug className="h-3.5 w-3.5" aria-hidden />
              Putuskan
            </button>
          ) : (
            <button
              type="button"
              disabled={connectingPrinter}
              onClick={() => void handleConnectPrinter()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white transition hover:bg-primary-hover disabled:opacity-60"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden />
              {connectingPrinter ? 'Menghubungkan...' : 'Hubungkan Printer'}
            </button>
          )}
        </div>
      </section>

      <CashierPosClient initialOrders={initialOrders} />

      {activeReceipt ? (
        <section
          aria-labelledby="panel-struk-thermal"
          className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-primary" aria-hidden />
              <h2 id="panel-struk-thermal" className="text-lg font-extrabold text-ink">
                Resi / Struk — {formatOrderCode(activeReceipt.orderCode)}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              {printerConnected ? (
                <button
                  type="button"
                  onClick={() => void sendReceiptToPrinter(activeReceipt)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-soft px-3.5 py-2 text-xs font-bold text-ink transition hover:bg-sunken"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden />
                  Cetak Ulang ke Printer
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                className="inline-flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-xs font-bold text-muted transition hover:bg-soft hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                Tutup Resi
              </button>
            </div>
          </div>

          <ThermalReceipt receipt={activeReceipt} defaultWidth={paperWidth} />
        </section>
      ) : null}

      <section
        aria-labelledby="riwayat-kasir-hari-ini"
        className="space-y-3 rounded-2xl border border-line bg-surface p-5 sm:p-6 print:hidden"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="riwayat-kasir-hari-ini" className="text-lg font-extrabold text-ink">
              Transaksi Selesai Hari Ini ({completedOrders.length})
            </h2>
            <p className="text-xs text-muted">
              Tampilan riwayat saja (tidak dapat diubah atau dihapus dari mode kasir).
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={refreshingHistory}
              onClick={() => void refreshCompletedOrders(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-ink transition hover:bg-soft disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshingHistory ? 'animate-spin' : ''}`}
                aria-hidden
              />
              Muat Ulang
            </button>
            <p className="text-sm font-extrabold text-ink">
              Total Hari Ini: {formatRupiah(totalOmzetHariIni)}
            </p>
          </div>
        </div>

        {completedOrders.length === 0 ? (
          <p className="rounded-xl bg-soft p-6 text-center text-sm text-muted">
            Belum ada transaksi kasir selesai hari ini.
          </p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {completedOrders.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <div>
                  <p className="font-bold text-ink">
                    {formatOrderCode(item.orderCode)} · {item.customerName}
                  </p>
                  <p className="text-xs text-muted">
                    {formatDateTime(item.completedAt)} ·{' '}
                    {item.paymentMethod ? PAYMENT_METHOD_LABEL[item.paymentMethod] : '-'}
                    {item.changeAmount !== null && item.changeAmount > 0
                      ? ` · Kembali ${formatRupiah(item.changeAmount)}`
                      : ''}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setPrinterStatus(null);
                      setActiveReceipt(toReceiptData(item));
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-ink transition hover:bg-soft"
                  >
                    <Receipt className="h-3.5 w-3.5 text-primary" aria-hidden />
                    Lihat / Cetak Resi
                  </button>
                  <span className="font-extrabold text-ink">{formatRupiah(item.total)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}