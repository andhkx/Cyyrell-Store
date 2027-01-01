-- CyyRells Store — initial schema
create extension if not exists pgcrypto;

-- updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- 1. categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  sort_order int not null default 0,
  is_active bool not null default true,
  created_at timestamptz not null default now()
);

-- 2. products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete restrict,
  name text not null,
  slug text not null unique,
  price int not null check (price >= 0),
  badge_image text,
  note text,
  is_active bool not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists trg_products_updated on public.products;
create trigger trg_products_updated before update on public.products
for each row execute function public.set_updated_at();

-- 3. orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  invoice_code text not null unique,
  product_id uuid not null references public.products(id) on delete restrict,
  buyer_email text not null,
  qty int not null check (qty > 0),
  base_amount int not null,
  unique_code int not null default 0,
  total_amount int not null,
  status text not null default 'PENDING'
    check (status in ('PENDING','WAITING_VERIFICATION','PAID','REJECTED','EXPIRED')),
  proof_url text,
  admin_note text,
  paid_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_orders_status on public.orders(status);
create index if not exists idx_orders_email on public.orders(buyer_email);
drop trigger if exists trg_orders_updated on public.orders;
create trigger trg_orders_updated before update on public.orders
for each row execute function public.set_updated_at();

-- 4. product_codes
create table if not exists public.product_codes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  code text not null unique,
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE','RESERVED','SOLD')),
  order_id uuid references public.orders(id) on delete set null,
  sold_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_codes_product_status on public.product_codes(product_id, status);
create index if not exists idx_codes_order on public.product_codes(order_id);

-- 5. chat_rooms
create table if not exists public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  session_token text not null unique,
  buyer_name text,
  buyer_email text,
  invoice_code text,
  last_message_at timestamptz not null default now(),
  unread_admin_count int not null default 0,
  unread_buyer_count int not null default 0,
  created_at timestamptz not null default now()
);

-- 6. chat_messages
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  sender_role text not null check (sender_role in ('BUYER','ADMIN')),
  message text not null,
  is_read bool not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_chatmsg_room on public.chat_messages(room_id, created_at);

-- 7. settings
create table if not exists public.settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);
drop trigger if exists trg_settings_updated on public.settings;
create trigger trg_settings_updated before update on public.settings
for each row execute function public.set_updated_at();

-- RLS: everything locked to anon/authenticated; only service_role (server) touches these tables.
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.product_codes enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.chat_messages enable row level security;
alter table public.settings enable row level security;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;

-- Atomic approve + allocate codes (anti race condition)
create or replace function public.approve_order_and_assign_codes(p_order_id uuid)
returns table(code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_codes text[];
  v_count int;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if v_order.status not in ('PENDING','WAITING_VERIFICATION') then
    raise exception 'INVALID_STATUS';
  end if;

  select array_agg(t.code) into v_codes
  from (
    select pc.code
    from public.product_codes pc
    where pc.product_id = v_order.product_id and pc.status = 'AVAILABLE'
    order by pc.created_at asc
    for update skip locked
    limit v_order.qty
  ) t;

  v_count := coalesce(array_length(v_codes, 1), 0);
  if v_count < v_order.qty then
    raise exception 'INSUFFICIENT_STOCK';
  end if;

  update public.product_codes
  set status = 'SOLD', order_id = p_order_id, sold_at = now()
  where code = any(v_codes);

  update public.orders
  set status = 'PAID', paid_at = now()
  where id = p_order_id;

  return query select unnest(v_codes);
end $$;

revoke all on function public.approve_order_and_assign_codes(uuid) from public, anon, authenticated;
grant execute on function public.approve_order_and_assign_codes(uuid) to service_role;

-- Storage buckets
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 3145728, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('store-public', 'store-public', true, 3145728, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

-- Default settings
insert into public.settings (key, value) values
  ('store_name', 'CyyRells Store'),
  ('qris_image_url', '/assets/qris.png'),
  ('qris_merchant_name', 'CyyRells Store'),
  ('announcement', '')
on conflict (key) do nothing;

-- Seed categories
insert into public.categories (name, slug, sort_order) values
  ('Account', 'account', 1),
  ('Lainnya', 'lainnya', 2)
on conflict (slug) do nothing;

-- Seed products
insert into public.products (category_id, name, slug, price, badge_image, note, sort_order)
select c.id, v.name, v.slug, v.price, v.badge_image, v.note, v.sort_order
from (values
  ('account', 'Premium', 'premium', 4000, '/assets/premium.webp', null::text, 1),
  ('account', 'Reseller', 'reseller', 1000, '/assets/reseller.webp', 'Wajib sudah punya role Premium terlebih dahulu sebelum membeli.', 2),
  ('account', 'Co Admin', 'coadmin', 7000, '/assets/coadmin.webp', 'Wajib sudah punya role Reseller terlebih dahulu sebelum membeli.', 3),
  ('account', 'Admin', 'admin', 12000, '/assets/admin.webp', 'Wajib sudah punya role Co Admin terlebih dahulu sebelum membeli.', 4),
  ('account', 'Super Admin', 'superadmin', 20000, '/assets/superadmin.webp', 'Wajib sudah punya role Admin terlebih dahulu sebelum membeli.', 5),
  ('lainnya', 'Global Sender (GS) 1h', 'gs-1h', 2000, '/assets/global-sender.png', 'Pastikan durasi Global Sender kamu sudah habis sebelum redeem, karena kode tidak bisa diklaim jika masih ada durasi aktif.', 6),
  ('lainnya', 'Global Sender (GS) 3h', 'gs-3h', 3000, '/assets/global-sender.png', 'Pastikan durasi Global Sender kamu sudah habis sebelum redeem, karena kode tidak bisa diklaim jika masih ada durasi aktif.', 7),
  ('lainnya', 'Global Sender (GS) 5h', 'gs-5h', 5000, '/assets/global-sender.png', 'Pastikan durasi Global Sender kamu sudah habis sebelum redeem, karena kode tidak bisa diklaim jika masih ada durasi aktif.', 8),
  ('lainnya', 'Global Sender (GS) 7h', 'gs-7h', 7000, '/assets/global-sender.png', 'Pastikan durasi Global Sender kamu sudah habis sebelum redeem, karena kode tidak bisa diklaim jika masih ada durasi aktif.', 9)
) as v(cat_slug, name, slug, price, badge_image, note, sort_order)
join public.categories c on c.slug = v.cat_slug
on conflict (slug) do nothing;
