-- =====================================================================
-- Karsa Pandiga - Migrasi 0011: Akses Username + Kode per Role & POS/Kiosk
-- Jalankan SETELAH 0010. Uji di lingkungan uji terlebih dahulu.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- 1. Status antrean kasir/kiosk sebelum pembayaran disetujui/diselesaikan kasir.
-- Jika muncul error "unsafe use of new value of enum", jalankan baris ini sendiri dulu.
alter type public.order_status add value if not exists 'awaiting_pos_payment' before 'awaiting_payment';

-- 2. Tipe channel pesanan & role terminal.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'order_channel' and typnamespace = 'public'::regnamespace) then
    create type public.order_channel as enum ('online', 'pos');
  end if;

  if not exists (select 1 from pg_type where typname = 'terminal_role' and typnamespace = 'public'::regnamespace) then
    create type public.terminal_role as enum ('reseller_menu', 'pos', 'kiosk');
  end if;
end $$;

alter table public.orders
  add column if not exists channel public.order_channel not null default 'online',
  add column if not exists pos_payment_mode text check (pos_payment_mode is null or pos_payment_mode in ('cash', 'non_cash'));

create index if not exists orders_channel_status_idx on public.orders (channel, status, created_at desc);

-- 3. Detail pembayaran kasir.
alter table public.payments
  add column if not exists cash_received integer check (cash_received is null or cash_received >= 0),
  add column if not exists change_amount integer check (change_amount is null or change_amount >= 0);

-- 4. Tabel akses berbasis username + role + kode ter-hash.
-- Jika tabel lama sempat dibuat dengan user_id, drop & buat ulang agar bersih memakai username.
drop table if exists public.terminal_role_access cascade;

create table public.terminal_role_access (
  id uuid primary key default gen_random_uuid(),
  username text not null check (username ~ '^[a-z0-9_.-]{3,40}$'),
  role public.terminal_role not null,
  code_hash text not null check (char_length(code_hash) >= 10),
  is_active boolean not null default true,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (username, role)
);

alter table public.terminal_role_access enable row level security;
revoke all on public.terminal_role_access from public, anon, authenticated;

-- Fungsi verifikasi username + role + kode di sisi server/RPC.
create or replace function public.verify_terminal_login_code(
  p_username text,
  p_role public.terminal_role,
  p_code text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_clean_code text := btrim(coalesce(p_code, ''));
  v_row public.terminal_role_access%rowtype;
begin
  if v_username = '' or v_clean_code = '' then
    return false;
  end if;

  select * into v_row
  from public.terminal_role_access
  where username = v_username
    and role = p_role
    and is_active = true
  for update;

  if v_row.id is null then
    return false;
  end if;

  if v_row.locked_until is not null and v_row.locked_until > now() then
    return false;
  end if;

  if extensions.crypt(v_clean_code, v_row.code_hash) = v_row.code_hash then
    update public.terminal_role_access
    set failed_attempts = 0,
        locked_until = null,
        updated_at = now()
    where id = v_row.id;
    return true;
  end if;

  update public.terminal_role_access
  set failed_attempts = failed_attempts + 1,
      locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end,
      updated_at = now()
  where id = v_row.id;

  return false;
end;
$$;

revoke all on function public.verify_terminal_login_code(text, public.terminal_role, text) from public, anon, authenticated;
grant execute on function public.verify_terminal_login_code(text, public.terminal_role, text) to anon, authenticated;

-- 5. Membuat pesanan antrean dari layar touchscreen pelanggan (belum memotong stok permanen).
create or replace function public.create_kiosk_order(
  p_items jsonb,
  p_payment_mode text,
  p_non_cash_method public.payment_method default 'qris',
  p_customer_name text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mode text := lower(btrim(coalesce(p_payment_mode, '')));
  v_method public.payment_method;
  v_name text := nullif(left(btrim(coalesce(p_customer_name, '')), 100), '');
  v_notes text := nullif(left(btrim(coalesce(p_notes, '')), 300), '');
  v_elem jsonb;
  v_prod_id uuid;
  v_qty integer;
  v_product public.products%rowtype;
  v_line_total integer;
  v_subtotal integer := 0;
  v_order_id uuid;
  v_order_code text;
  v_status public.order_status;
begin
  if v_mode not in ('cash', 'non_cash') then
    raise exception 'invalid_payment_mode';
  end if;

  if v_mode = 'cash' then
    v_method := 'cod';
    v_status := 'awaiting_pos_payment';
  else
    if p_non_cash_method not in ('qris', 'dana', 'ovo', 'gopay', 'bank_transfer') then
      raise exception 'invalid_non_cash_method';
    end if;
    v_method := p_non_cash_method;
    v_status := 'awaiting_verification';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_items';
  end if;

  for v_elem in select * from jsonb_array_elements(p_items)
  loop
    begin
      v_prod_id := (v_elem ->> 'product_id')::uuid;
      v_qty := (v_elem ->> 'quantity')::integer;
    exception when others then
      raise exception 'invalid_item_payload';
    end;

    if v_prod_id is null or v_qty is null or v_qty <= 0 or v_qty > 999 then
      raise exception 'invalid_item_quantity';
    end if;

    select * into v_product
    from public.products
    where id = v_prod_id and is_active = true;

    if v_product.id is null then
      raise exception 'product_not_found';
    end if;

    if v_product.stock < v_qty then
      raise exception 'insufficient_stock: %', v_product.name;
    end if;

    v_line_total := v_product.price * v_qty;
    v_subtotal := v_subtotal + v_line_total;
  end loop;

  insert into public.orders (
    customer_name,
    customer_phone,
    delivery_area,
    delivery_address,
    notes,
    subtotal,
    shipping_fee,
    total,
    status,
    channel,
    pos_payment_mode
  )
  values (
    coalesce(v_name, 'Pelanggan Kiosk'),
    '080000000000',
    'school',
    'Transaksi Langsung di Kasir',
    v_notes,
    v_subtotal,
    0,
    v_subtotal,
    v_status,
    'pos',
    v_mode
  )
  returning id, order_code into v_order_id, v_order_code;

  for v_elem in select * from jsonb_array_elements(p_items)
  loop
    v_prod_id := (v_elem ->> 'product_id')::uuid;
    v_qty := (v_elem ->> 'quantity')::integer;

    select * into v_product from public.products where id = v_prod_id;

    insert into public.order_items (
      order_id,
      product_id,
      product_name,
      unit_price,
      quantity,
      line_total
    )
    values (
      v_order_id,
      v_product.id,
      v_product.name,
      v_product.price,
      v_qty,
      v_product.price * v_qty
    );
  end loop;

  insert into public.payments (
    order_id,
    method,
    expected_amount,
    ai_status,
    verification_status
  )
  values (
    v_order_id,
    v_method,
    v_subtotal,
    'not_applicable',
    'awaiting_review'
  );

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_code', v_order_code,
    'status', v_status,
    'total', v_subtotal
  );
end;
$$;

revoke all on function public.create_kiosk_order(jsonb, text, public.payment_method, text, text) from public, anon, authenticated;
grant execute on function public.create_kiosk_order(jsonb, text, public.payment_method, text, text) to anon, authenticated;

-- 6. Menyelesaikan transaksi POS & memotong stok secara atomic.
-- Dipanggil dari Server Action Next.js yang sudah memverifikasi sesi kasir/admin.
create or replace function public.pos_complete_order(
  p_order_id uuid,
  p_method public.payment_method default null,
  p_cash_received integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_method public.payment_method;
  v_change integer := null;
  v_item record;
  v_updated integer;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'order_not_found';
  end if;

  if v_order.channel <> 'pos' then
    raise exception 'not_pos_order';
  end if;

  if v_order.status in ('completed', 'cancelled') then
    raise exception 'order_already_final';
  end if;

  select * into v_payment from public.payments where order_id = v_order.id for update;
  v_method := coalesce(p_method, v_payment.method, 'cod');

  if v_method = 'cod' then
    if p_cash_received is null or p_cash_received < v_order.total then
      raise exception 'insufficient_cash';
    end if;
    v_change := p_cash_received - v_order.total;
  end if;

  for v_item in
    select product_id, product_name, quantity
    from public.order_items
    where order_id = v_order.id
    order by product_id
  loop
    update public.products
    set stock = stock - v_item.quantity
    where id = v_item.product_id
      and is_active = true
      and stock >= v_item.quantity;

    get diagnostics v_updated = row_count;
    if v_updated = 0 then
      raise exception 'insufficient_stock: %', v_item.product_name;
    end if;
  end loop;

  update public.order_items
  set unit_cost = public.product_unit_cost(product_id)
  where order_id = v_order.id;

  update public.payments
  set
    method = v_method,
    expected_amount = v_order.total,
    cash_received = case when v_method = 'cod' then p_cash_received else null end,
    change_amount = case when v_method = 'cod' then v_change else null end,
    verification_status = 'verified',
    verified_by = (select auth.uid()),
    verified_at = now()
  where order_id = v_order.id;

  update public.orders
  set status = 'completed'
  where id = v_order.id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order_code,
    'status', 'completed',
    'cash_received', p_cash_received,
    'change_amount', v_change
  );
end;
$$;

revoke all on function public.pos_complete_order(uuid, public.payment_method, integer) from public, anon, authenticated;
grant execute on function public.pos_complete_order(uuid, public.payment_method, integer) to service_role;

-- 7. Status ringan untuk layar touchscreen pelanggan memantau transaksi sukses.
create or replace function public.get_kiosk_order_status(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
begin
  select * into v_order
  from public.orders
  where id = p_order_id and channel = 'pos';

  if v_order.id is null then
    return null;
  end if;

  select * into v_payment from public.payments where order_id = v_order.id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'status', v_order.status,
    'pos_payment_mode', v_order.pos_payment_mode,
    'total', v_order.total,
    'payment_method', v_payment.method,
    'verification_status', v_payment.verification_status,
    'cash_received', v_payment.cash_received,
    'change_amount', v_payment.change_amount
  );
end;
$$;

revoke all on function public.get_kiosk_order_status(uuid) from public, anon, authenticated;
grant execute on function public.get_kiosk_order_status(uuid) to anon, authenticated;