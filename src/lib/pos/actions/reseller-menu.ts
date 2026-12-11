'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/service';
import { hasVerifiedTerminalAccess } from '@/lib/pos/actions/terminal-access';
import { UUID_REGEX } from '@/lib/admin/validation';
import type { ActionResult } from '@/lib/admin/action-result';

export interface ResellerProductRow {
  id: string;
  name: string;
  slug: string;
  price: number;
  stock: number;
  isActive: boolean;
  leadTimeDays: number;
}

export async function canAccessResellerMenu(): Promise<boolean> {
  const verifiedReseller = await hasVerifiedTerminalAccess('reseller_menu');
  if (verifiedReseller) return true;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data, error } = await supabase.rpc('is_admin');
  if (error) return false;
  return data === true;
}

export async function getResellerProducts(): Promise<ResellerProductRow[]> {
  const allowed = await canAccessResellerMenu();
  if (!allowed) return [];

  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from('products')
    .select('id, name, slug, price, stock, is_active, lead_time_days')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Gagal memuat daftar menu reseller: ${error.message}`);
  }

  interface RawProduct {
    id: string;
    name: string;
    slug: string;
    price: number;
    stock: number;
    is_active: boolean;
    lead_time_days: number;
  }

  return ((data ?? []) as unknown as RawProduct[]).map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    price: row.price,
    stock: row.stock,
    isActive: row.is_active,
    leadTimeDays: row.lead_time_days,
  }));
}

function slugifyMenuName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || 'menu'}-${suffix}`;
}

export async function createResellerMenuAction(input: {
  name: string;
  price: number;
  stock: number;
  leadTimeDays?: number;
  description?: string;
}): Promise<ActionResult> {
  const allowed = await canAccessResellerMenu();
  if (!allowed) {
    return { ok: false, error: 'Akses reseller belum terverifikasi.' };
  }

  const name = input.name.trim();
  const price = Math.trunc(input.price);
  const stock = Math.trunc(input.stock);
  const leadTimeDays =
    input.leadTimeDays !== undefined ? Math.max(0, Math.trunc(input.leadTimeDays)) : 1;

  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: 'Nama menu harus 2–120 karakter.' };
  }
  if (!Number.isFinite(price) || price <= 0) {
    return { ok: false, error: 'Harga menu harus lebih dari 0.' };
  }
  if (!Number.isFinite(stock) || stock < 0) {
    return { ok: false, error: 'Stok awal tidak boleh kurang dari 0.' };
  }

  const supabase = createServiceRoleClient();
  const slug = slugifyMenuName(name);

  const { error } = await supabase.from('products').insert({
    name,
    slug,
    description: input.description?.trim() || name,
    price,
    stock,
    lead_time_days: leadTimeDays,
    is_active: true,
    is_featured: false,
  });

  if (error) {
    return { ok: false, error: `Gagal menambah menu: ${error.message}` };
  }

  revalidatePath('/reseller/menu');
  revalidatePath('/kiosk');
  revalidatePath('/products');

  return { ok: true, message: `Menu "${name}" berhasil ditambahkan.` };
}

export async function updateResellerMenuStockPriceAction(input: {
  productId: string;
  price: number;
  stock: number;
}): Promise<ActionResult> {
  const allowed = await canAccessResellerMenu();
  if (!allowed) {
    return { ok: false, error: 'Akses reseller belum terverifikasi.' };
  }

  if (!UUID_REGEX.test(input.productId)) {
    return { ok: false, error: 'ID menu tidak valid.' };
  }

  const price = Math.trunc(input.price);
  const stock = Math.trunc(input.stock);

  if (!Number.isFinite(price) || price <= 0) {
    return { ok: false, error: 'Harga jual harus lebih dari 0.' };
  }
  if (!Number.isFinite(stock) || stock < 0) {
    return { ok: false, error: 'Stok tidak boleh kurang dari 0.' };
  }

  const supabase = createServiceRoleClient();
  const { error } = await supabase
    .from('products')
    .update({ price, stock })
    .eq('id', input.productId);

  if (error) {
    return { ok: false, error: `Gagal memperbarui harga & stok: ${error.message}` };
  }

  revalidatePath('/reseller/menu');
  revalidatePath('/kiosk');
  revalidatePath('/products');

  return { ok: true, message: 'Harga dan stok menu berhasil diperbarui.' };
}

export async function toggleResellerMenuActiveAction(
  productId: string,
  isActive: boolean,
): Promise<ActionResult> {
  const allowed = await canAccessResellerMenu();
  if (!allowed) {
    return { ok: false, error: 'Akses reseller belum terverifikasi.' };
  }

  if (!UUID_REGEX.test(productId)) {
    return { ok: false, error: 'ID menu tidak valid.' };
  }

  const supabase = createServiceRoleClient();
  const { error } = await supabase
    .from('products')
    .update({ is_active: isActive })
    .eq('id', productId);

  if (error) {
    return { ok: false, error: `Gagal memperbarui status menu: ${error.message}` };
  }

  revalidatePath('/reseller/menu');
  revalidatePath('/kiosk');
  revalidatePath('/products');

  return {
    ok: true,
    message: isActive ? 'Menu diaktifkan.' : 'Menu dinonaktifkan.',
  };
}