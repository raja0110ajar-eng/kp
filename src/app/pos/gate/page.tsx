import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { TerminalGateForm } from '@/components/pos/TerminalGateForm';
import { firstParam, type RawSearchParams } from '@/lib/search-params';
import type { TerminalRole } from '@/types/pos';

export const metadata: Metadata = {
  title: 'Masuk Mode Terminal | Karsa Pandiga',
  robots: { index: false, follow: false },
};

function parseRole(raw: string): TerminalRole {
  if (raw === 'kiosk' || raw === 'reseller_menu' || raw === 'pos') return raw;
  return 'pos';
}

export default async function TerminalGatePage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const defaultRole = parseRole(firstParam(params.role));

  return (
    <main className="mx-auto max-w-xl space-y-6 px-4 py-10">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-link"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Kembali ke beranda
      </Link>

      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold tracking-tight">Akses Username & Kode</h1>
        <p className="text-sm text-muted">
          Masukkan username dan kode yang sesuai dengan role operasional yang ingin dibuka.
        </p>
      </header>

      <TerminalGateForm defaultRole={defaultRole} />
    </main>
  );
}