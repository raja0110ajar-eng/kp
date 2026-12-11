import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Lock, ShieldCheck } from 'lucide-react';
import { ResellerMenuClient } from '@/components/pos/ResellerMenuClient';
import {
  canAccessResellerMenu,
  getResellerProducts,
} from '@/lib/pos/actions/reseller-menu';
import {
  clearTerminalAccessAction,
  getVerifiedTerminalUsername,
} from '@/lib/pos/actions/terminal-access';

export const metadata: Metadata = {
  title: 'Kelola Menu Reseller | Karsa Pandiga',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function ResellerMenuPage() {
  const allowed = await canAccessResellerMenu();
  if (!allowed) {
    redirect('/pos/gate?role=reseller_menu');
  }

  const [initialProducts, activeUsername] = await Promise.all([
    getResellerProducts(),
    getVerifiedTerminalUsername('reseller_menu'),
  ]);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Workspace Reseller Menu
            </p>
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
              Tambah & Atur Menu Produk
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
              href="/pos/gate?role=reseller_menu"
              className="rounded-xl border border-line px-3 py-2 text-xs font-bold text-muted transition hover:bg-soft hover:text-ink"
            >
              Ganti Akun / Kode
            </Link>

            <form
              action={async () => {
                'use server';
                await clearTerminalAccessAction('reseller_menu');
                redirect('/pos/gate?role=reseller_menu');
              }}
            >
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-bold text-muted transition hover:bg-soft hover:text-ink"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden />
                Kunci Mode Reseller
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <ResellerMenuClient initialProducts={initialProducts} />
      </main>
    </div>
  );
}