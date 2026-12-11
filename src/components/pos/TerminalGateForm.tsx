'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, Loader2, ShieldCheck, User } from 'lucide-react';
import { verifyTerminalCodeAction } from '@/lib/pos/actions/terminal-access';
import { TERMINAL_ROLE_LABEL } from '@/lib/pos/labels';
import type { TerminalRole } from '@/types/pos';

const ROLE_OPTIONS: readonly TerminalRole[] = ['pos', 'kiosk', 'reseller_menu'];

export function TerminalGateForm({
  defaultRole = 'pos',
}: {
  defaultRole?: TerminalRole;
}) {
  const router = useRouter();
  const [role, setRole] = useState<TerminalRole>(
    ROLE_OPTIONS.includes(defaultRole) ? defaultRole : 'pos',
  );
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    startTransition(async () => {
      const result = await verifyTerminalCodeAction(username, role, code);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setMessage(result.message ?? 'Akses terverifikasi.');
      setCode('');
      if (result.redirectTo) {
        router.push(result.redirectTo);
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 rounded-2xl border border-line bg-surface p-6">
      <div className="space-y-2">
        <span className="block text-sm font-semibold text-ink">Pilih role</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {ROLE_OPTIONS.map((item) => {
            const active = role === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setRole(item);
                  setError(null);
                }}
                className={`rounded-xl border px-3 py-3 text-left text-sm font-semibold transition ${
                  active
                    ? 'border-primary bg-primary/10 text-ink'
                    : 'border-line bg-surface text-muted hover:bg-soft'
                }`}
              >
                {TERMINAL_ROLE_LABEL[item]}
              </button>
            );
          })}
        </div>
      </div>

      <label className="block space-y-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          <User className="h-4 w-4 text-muted" aria-hidden />
          Username
        </span>
        <input
          type="text"
          required
          autoComplete="username"
          placeholder="Contoh: reseller1, kasir2, kiosk3"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className="w-full rounded-lg border border-line-strong bg-surface px-3.5 py-3 text-base text-ink focus:border-primary"
        />
      </label>

      <label className="block space-y-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          <KeyRound className="h-4 w-4 text-muted" aria-hidden />
          Kode untuk {TERMINAL_ROLE_LABEL[role]}
        </span>
        <input
          type="password"
          required
          autoComplete="off"
          placeholder="Masukkan kode akses"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className="w-full rounded-lg border border-line-strong bg-surface px-3.5 py-3 text-base text-ink focus:border-primary"
        />
        <span className="block text-xs text-muted">
          Username yang sama bisa memiliki kode berbeda untuk tiap role yang diizinkan.
        </span>
      </label>

      {error ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-sm text-danger-ink">
          {error}
        </p>
      ) : null}

      {message ? (
        <p role="status" className="flex items-center gap-2 text-sm font-semibold text-success-ink">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
          {message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        Masuk ke {TERMINAL_ROLE_LABEL[role]}
      </button>
    </form>
  );
}