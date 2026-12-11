import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Lock } from 'lucide-react';
import { KioskClient } from '@/components/pos/KioskClient';
import {
  clearTerminalAccessAction,
  hasVerifiedTerminalAccess,
} from '@/lib/pos/actions/terminal-access';
import { getKioskProducts } from '@/lib/pos/actions/kiosk';

export const metadata: Metadata = {
  title: 'Touchscreen Pelanggan | Karsa Pandiga',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function KioskPage() {
  const allowed = await hasVerifiedTerminalAccess('kiosk');
  if (!allowed) {
    redirect('/pos/gate?role=kiosk');
  }

  const products = await getKioskProducts();

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            Pilih Menu & Pesan Langsung
          </h1>
          <p className="text-sm text-muted">
            Sentuh menu dan kuantitas yang diinginkan, lalu kirim ke kasir.
          </p>
        </div>

        <form
          action={async () => {
            'use server';
            await clearTerminalAccessAction('kiosk');
            redirect('/pos/gate?role=kiosk');
          }}
        >
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3.5 py-2 text-xs font-bold text-muted transition hover:bg-soft hover:text-ink"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden />
            Kunci Mode Kiosk
          </button>
        </form>
      </header>

      <KioskClient products={products} />
    </main>
  );
}