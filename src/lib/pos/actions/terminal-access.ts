'use server';

import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { createPublicClient } from '@/lib/supabase/public';
import type { ActionResult } from '@/lib/admin/action-result';
import { TERMINAL_ROLE_DEST, TERMINAL_ROLE_LABEL } from '@/lib/pos/labels';
import type { TerminalRole } from '@/types/pos';

const ALLOWED_ROLES: readonly TerminalRole[] = ['reseller_menu', 'pos', 'kiosk'];

function getCookieSecret(): string {
  const envSecret = process.env.TERMINAL_ACCESS_SECRET;
  if (envSecret && envSecret.length >= 16) return envSecret;
  return 'karsa-pandiga-dev-terminal-secret-change-me';
}

function cookieNameForRole(role: TerminalRole): string {
  return `kp_term_${role}`;
}

function signPayload(username: string, role: TerminalRole, expMs: number): string {
  const payload = `${username}.${role}.${expMs}`;
  const sig = crypto
    .createHmac('sha256', getCookieSecret())
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

function verifyPayload(token: string, expectedRole: TerminalRole): string | null {
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [username, role, expStr, sig] = parts;
  if (!username || role !== expectedRole) return null;
  const expMs = Number(expStr);
  if (!Number.isFinite(expMs) || Date.now() > expMs) return null;

  const expectedSig = crypto
    .createHmac('sha256', getCookieSecret())
    .update(`${username}.${role}.${expStr}`)
    .digest('hex');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return username;
}

export async function verifyTerminalCodeAction(
  usernameInput: string,
  roleInput: string,
  codeInput: string,
): Promise<ActionResult & { redirectTo?: string }> {
  const role = ALLOWED_ROLES.find((item) => item === roleInput);
  if (!role) {
    return { ok: false, error: 'Role akses tidak valid.' };
  }

  const username = usernameInput.trim().toLowerCase();
  const code = codeInput.trim();
  if (!username || !code) {
    return { ok: false, error: 'Masukkan username dan kode terlebih dahulu.' };
  }

  const supabase = createPublicClient();
  const { data: valid, error: rpcError } = await supabase.rpc('verify_terminal_login_code', {
    p_username: username,
    p_role: role,
    p_code: code,
  });

  if (rpcError || valid !== true) {
    return {
      ok: false,
      error: `Username atau kode ${TERMINAL_ROLE_LABEL[role]} tidak sesuai, atau percobaan terlalu sering.`,
    };
  }

  const expMs = Date.now() + 1000 * 60 * 60 * 12; // 12 jam
  const cookieStore = await cookies();
  cookieStore.set(cookieNameForRole(role), signPayload(username, role, expMs), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: new Date(expMs),
  });

  return {
    ok: true,
    message: `Akses ${TERMINAL_ROLE_LABEL[role]} (${username}) aktif.`,
    redirectTo: TERMINAL_ROLE_DEST[role],
  };
}

export async function getVerifiedTerminalUsername(role: TerminalRole): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(cookieNameForRole(role))?.value;
  if (!token) return null;
  return verifyPayload(token, role);
}

export async function hasVerifiedTerminalAccess(role: TerminalRole): Promise<boolean> {
  const username = await getVerifiedTerminalUsername(role);
  return username !== null;
}

export async function clearTerminalAccessAction(role: TerminalRole): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(cookieNameForRole(role));
}