import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Lock, ShieldCheck } from 'lucide-react';
import { CashierPosClient } from '@/components/pos/CashierPosClient';
import {
  canAccessCashierPos,
  getPosQueueOrders,
  getTodayCompletedPosOrders,
} from '@/lib/pos/actions/cashier';
import {
  clearTerminalAccessAction,
  getVerifiedTerminalUsername,
} from '@/lib/pos/actions/terminal-access';
import { PAYMENT_METHOD_LABEL } from '@/lib/admin/labels';
import { formatDateTime, formatRupiah } from '@/lib/format';
import { formatOrderCode } from '@/lib/orders/order-code';

export const metadata: Metadata = {
  title: 'Kasir Mandiri | Karsa Pandiga',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function KasirPage() {
  const allowed = await canAccessCashierPos();
  if (!allowed) {
    redirect('/pos/gate?role=pos');
  }

  const [initialOrders, completedToday, activeUsername] = await Promise.all([
    getPosQueueOrders(),
    getTodayCompletedPosOrders(),
    getVerifiedTerminalUsername('pos'),
  ]);

  const totalOmzetHariIni = completedToday.reduce((sum, row) => sum + row.total, 0);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Workspace Kasir (Akses Terbatas)
            </p>
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
              Antrean & Pembayaran Kasir
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeUsername ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-soft px-3 py-1.5 text-xs font-bold text-ink">
                <ShieldCheck className="h-3.5 w-3.5 text-success-ink" aria-hidden />
                {activeUsername}
              </span>
            ) : null}

            <Link
              href="/pos/gate?role=pos"
              className="rounded-xl border border-line px-3 py-2 text-xs font-bold text-muted transition hover:bg-soft hover:text-ink"
            >
              Ganti Akun / Kode
            </Link>

            <form
              action={async () => {
                'use server';
                await clearTerminalAccessAction('pos');
                redirect('/pos/gate?role=pos');
              }}
            >
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-bold text-muted transition hover:bg-soft hover:text-ink"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden />
                Kunci Kasir
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
        <CashierPosClient initialOrders={initialOrders} />

        <section
          aria-labelledby="riwayat-kasir-hari-ini"
          className="space-y-3 rounded-2xl border border-line bg-surface p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 id="riwayat-kasir-hari-ini" className="text-lg font-extrabold text-ink">
                Transaksi Selesai Hari Ini ({completedToday.length})
              </h2>
              <p className="text-xs text-muted">
                Tampilan riwayat saja (tidak dapat diubah atau dihapus dari mode kasir).
              </p>
            </div>
            <p className="text-sm font-extrabold text-ink">
              Total Hari Ini: {formatRupiah(totalOmzetHariIni)}
            </p>
          </div>

          {completedToday.length === 0 ? (
            <p className="rounded-xl bg-soft p-6 text-center text-sm text-muted">
              Belum ada transaksi kasir selesai hari ini.
            </p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {completedToday.map((item) => (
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
                  <span className="font-extrabold text-ink">{formatRupiah(item.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}