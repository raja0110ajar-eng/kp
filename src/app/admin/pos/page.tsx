import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, Lock } from 'lucide-react';
import { CashierPosClient } from '@/components/pos/CashierPosClient';
import {
  canAccessCashierPos,
  getPosQueueOrders,
} from '@/lib/pos/actions/cashier';
import { clearTerminalAccessAction } from '@/lib/pos/actions/terminal-access';

export const metadata: Metadata = {
  title: 'Kasir POS | Karsa Pandiga',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function AdminPosPage() {
  const allowed = await canAccessCashierPos();
  if (!allowed) {
    redirect('/pos/gate?role=pos');
  }

  const initialOrders = await getPosQueueOrders();

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/pos/gate?role=pos"
          className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-link"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Ganti username / kode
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3.5 py-2 text-xs font-bold text-muted transition hover:bg-soft hover:text-ink"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden />
            Kunci Mode Kasir
          </button>
        </form>
      </div>

      <header>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Kasir POS (Antrean & Pembayaran)
        </h1>
        <p className="text-sm text-muted">
          Proses pesanan masuk dari layar touchscreen pelanggan, hitung kembalian tunai, dan
          selesaikan transaksi dengan pemotongan stok otomatis.
        </p>
      </header>

      <CashierPosClient initialOrders={initialOrders} />
    </main>
  );
}