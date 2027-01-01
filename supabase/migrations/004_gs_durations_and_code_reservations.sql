-- Global Sender 10/14/21 hari + reservasi kode saat pesanan dibuat.

-- 1. Tambah varian durasi Global Sender 10, 14, 21 hari (Rp1.000/hari).
insert into public.products (category_id, name, slug, price, badge_image, note, sort_order)
select c.id, v.name, v.slug, v.price, '/assets/global-sender.png', v.note, v.sort_order
from (values
  ('Global Sender (GS) 10h', 'gs-10h', 10000, 'Pastikan durasi Global Sender kamu sudah habis sebelum redeem, karena kode tidak bisa diklaim jika masih ada durasi aktif.', 10),
  ('Global Sender (GS) 14h', 'gs-14h', 14000, 'Pastikan durasi Global Sender kamu sudah habis sebelum redeem, karena kode tidak bisa diklaim jika masih ada durasi aktif.', 11),
  ('Global Sender (GS) 21h', 'gs-21h', 21000, 'Pastikan durasi Global Sender kamu sudah habis sebelum redeem, karena kode tidak bisa diklaim jika masih ada durasi aktif.', 12)
) as v(name, slug, price, note, sort_order)
join public.categories c on c.slug = 'lainnya'
on conflict (slug) do nothing;

-- 2. Reservasi kode saat order dibuat (supaya stok "Menunggu" nyata & anti oversell).
create or replace function public.reserve_order_codes(p_order_id uuid)
returns int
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

  update public.product_codes pc
  set status = 'RESERVED', order_id = p_order_id
  where pc.code = any(v_codes) and pc.status = 'AVAILABLE';

  return v_count;
end $$;

revoke all on function public.reserve_order_codes(uuid) from public, anon, authenticated;
grant execute on function public.reserve_order_codes(uuid) to service_role;

-- 3. Approve: pakai kode RESERVED milik order dulu, fallback AVAILABLE untuk order lama.
create or replace function public.approve_order_and_assign_codes(p_order_id uuid)
returns table(assigned_code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_codes text[];
  v_extra text[];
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
    where pc.order_id = p_order_id and pc.status = 'RESERVED'
    order by pc.created_at asc
    for update
  ) t;

  v_count := coalesce(array_length(v_codes, 1), 0);

  if v_count < v_order.qty then
    select array_agg(t.code) into v_extra
    from (
      select pc.code
      from public.product_codes pc
      where pc.product_id = v_order.product_id and pc.status = 'AVAILABLE'
      order by pc.created_at asc
      for update skip locked
      limit (v_order.qty - v_count)
    ) t;
    v_codes := coalesce(v_codes, array[]::text[]) || coalesce(v_extra, array[]::text[]);
    v_count := coalesce(array_length(v_codes, 1), 0);
  end if;

  if v_count < v_order.qty then
    raise exception 'INSUFFICIENT_STOCK';
  end if;

  v_codes := v_codes[1:v_order.qty];

  update public.product_codes pc
  set status = 'SOLD', order_id = p_order_id, sold_at = now()
  where pc.code = any(v_codes);

  update public.orders
  set status = 'PAID', paid_at = now()
  where id = p_order_id;

  return query select unnest(v_codes);
end $$;

revoke all on function public.approve_order_and_assign_codes(uuid) from public, anon, authenticated;
grant execute on function public.approve_order_and_assign_codes(uuid) to service_role;

-- 4. Lepas kode RESERVED dari order kedaluwarsa (dipanggil lazy dari API).
create or replace function public.release_expired_order_codes()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.product_codes pc
  set status = 'AVAILABLE', order_id = null
  where pc.status = 'RESERVED'
    and exists (
      select 1 from public.orders o
      where o.id = pc.order_id
        and o.status in ('PENDING','WAITING_VERIFICATION')
        and o.expires_at < now()
    );

  update public.orders
  set status = 'EXPIRED'
  where status in ('PENDING','WAITING_VERIFICATION')
    and expires_at < now();
end $$;

revoke all on function public.release_expired_order_codes() from public, anon, authenticated;
grant execute on function public.release_expired_order_codes() to service_role;
