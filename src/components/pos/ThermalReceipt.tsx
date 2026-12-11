'use client';

import { useState } from 'react';
import { Printer } from 'lucide-react';
import { PAYMENT_METHOD_LABEL } from '@/lib/admin/labels';
import { formatDateTime, formatRupiah } from '@/lib/format';
import { formatOrderCode } from '@/lib/orders/order-code';
import type { PaymentMethod } from '@/types/domain';

export type ReceiptPaperWidth = '58mm' | '80mm';

export interface ReceiptItemLine {
  id: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface ReceiptData {
  orderId: string;
  orderCode: string;
  customerName: string;
  paymentMethod: PaymentMethod | null;
  total: number;
  cashReceived: number | null;
  changeAmount: number | null;
  completedAt: string;
  items: ReceiptItemLine[];
}

export function ThermalReceipt({
  receipt,
  defaultWidth = '58mm',
}: {
  receipt: ReceiptData;
  defaultWidth?: ReceiptPaperWidth;
}) {
  const [paperWidth, setPaperWidth] = useState<ReceiptPaperWidth>(defaultWidth);

  const widthClass = paperWidth === '58mm' ? 'w-[58mm] text-[11px]' : 'w-[80mm] text-xs';

  function handlePrint() {
    window.print();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-1.5" role="group" aria-label="Ukuran kertas struk">
          {(['58mm', '80mm'] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setPaperWidth(w)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                paperWidth === w
                  ? 'border-primary bg-primary text-white'
                  : 'border-line bg-surface text-muted hover:bg-soft hover:text-ink'
              }`}
            >
              Kertas {w}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white transition hover:bg-primary-hover"
        >
          <Printer className="h-4 w-4" aria-hidden />
          Cetak Resi ({paperWidth})
        </button>
      </div>

      <style>{`
        @page {
          size: ${paperWidth} auto;
          margin: 3mm;
        }
        @media print {
          body * {
            visibility: hidden;
          }
          #kp-thermal-receipt,
          #kp-thermal-receipt * {
            visibility: visible;
          }
          #kp-thermal-receipt {
            position: fixed;
            left: 0;
            top: 0;
            width: ${paperWidth};
            margin: 0;
            padding: 0;
            border: none !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #000000 !important;
          }
        }
      `}</style>

      <div className="flex justify-center overflow-x-auto rounded-2xl border border-line bg-soft p-4 print:border-0 print:bg-transparent print:p-0">
        <article
          id="kp-thermal-receipt"
          className={`${widthClass} rounded-xl border border-dashed border-line-strong bg-white p-3 font-mono leading-snug text-black`}
        >
          <div className="border-b border-dashed border-black/40 pb-2 text-center">
            <p className="text-sm font-extrabold uppercase tracking-wide">Karsa Pandiga</p>
            <p className="text-[10px] text-black/75">Struk Pembayaran Kasir</p>
          </div>

          <div className="space-y-0.5 border-b border-dashed border-black/40 py-2 text-[10px]">
            <div className="flex justify-between gap-2">
              <span>Kode</span>
              <span className="font-bold">{formatOrderCode(receipt.orderCode)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Waktu</span>
              <span>{formatDateTime(receipt.completedAt)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Pelanggan</span>
              <span className="truncate">{receipt.customerName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Metode</span>
              <span>
                {receipt.paymentMethod ? PAYMENT_METHOD_LABEL[receipt.paymentMethod] : '-'}
              </span>
            </div>
          </div>

          <ul className="space-y-1.5 border-b border-dashed border-black/40 py-2">
            {receipt.items.map((item) => (
              <li key={item.id} className="space-y-0.5">
                <p className="font-bold break-words">{item.productName}</p>
                <div className="flex justify-between gap-2 text-[10px]">
                  <span>
                    {item.quantity} x {formatRupiah(item.unitPrice)}
                  </span>
                  <span className="font-semibold">{formatRupiah(item.lineTotal)}</span>
                </div>
              </li>
            ))}
          </ul>

          <div className="space-y-1 pt-2">
            <div className="flex justify-between gap-2 text-xs font-extrabold">
              <span>TOTAL</span>
              <span>{formatRupiah(receipt.total)}</span>
            </div>

            {receipt.cashReceived !== null ? (
              <div className="flex justify-between gap-2 text-[10px]">
                <span>Tunai Diterima</span>
                <span>{formatRupiah(receipt.cashReceived)}</span>
              </div>
            ) : null}

            {receipt.changeAmount !== null ? (
              <div className="flex justify-between gap-2 text-[10px] font-bold">
                <span>Kembalian</span>
                <span>{formatRupiah(receipt.changeAmount)}</span>
              </div>
            ) : null}
          </div>

          <div className="mt-3 border-t border-dashed border-black/40 pt-2 text-center text-[10px] text-black/75">
            Terima kasih telah berbelanja!
          </div>
        </article>
      </div>
    </div>
  );
}