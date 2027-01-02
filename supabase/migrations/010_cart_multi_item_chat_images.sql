-- Keranjang: 1 order bisa berisi banyak produk (order_items),
-- chat bisa kirim foto, dan chat dibersihkan otomatis setelah 7 hari.

-- 1. Tabel order_items
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name text not null,
  price int not null,
  qty int not null check (qty > 0),
  created_at timestamptz not null default now()
);
create index if not exists idx_order_items_order on public.order_items(order_id);

-- 2. Backfill item untuk order lama (semua order lama = 1 produk)
insert into public.order_items (order_id, product_id, product_name, price, qty)
select o.id,
       o.product_id,
       coalesce(p.name, 'Produk'),
       case when o.qty > 0 then greatest(0, round(o.base_amount::numeric / o.qty)::int) else 0 end,
       o.qty
from public.orders o
left join public.products p on p.id = o.product_id
where not exists (select 1 from public.order_items i where i.order_id = o.id);

-- 3. Chat: dukung foto
alter table public.chat_messages add column if not exists image_path text;
alter table public.chat_messages alter column message set default '';

-- 4. Bucket untuk foto chat (privat, akses lewat signed URL dari server)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-uploads', 'chat-uploads', false, 3145728, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

-- 5. Bersihkan chat otomatis setelah 7 hari
create or replace function public.purge_expired_chats()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.chat_messages where created_at < now() - interval '7 days';
  delete from public.chat_rooms
  where last_message_at < now() - interval '7 days'
    and not exists (select 1 from public.chat_messages m where m.room_id = chat_rooms.id);
end $$;

revoke all on function public.purge_expired_chats() from public, anon, authenticated;
grant execute on function public.purge_expired_chats() to service_role;

-- 6. Reserve stok multi-produk: semua item order harus punya stok cukup.
create or replace function public.reserve_order_codes(p_order_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_codes text[];
  v_count int;
  v_total int := 0;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  for v_item in
    select product_id, qty from public.order_items
    where order_id = p_order_id
    order by product_id
  loop
    select array_agg(t.code) into v_codes
    from (
      select pc.code
      from public.product_codes pc
      where pc.product_id = v_item.product_id
        and pc.status = 'AVAILABLE'
        and pc.expires_at > now()
      order by pc.expires_at asc, pc.created_at asc
      for update skip locked
      limit v_item.qty
    ) t;

    v_count := coalesce(array_length(v_codes, 1), 0);
    if v_count < v_item.qty then
      raise exception 'INSUFFICIENT_STOCK';
    end if;

    update public.product_codes pc
    set status = 'RESERVED', order_id = p_order_id
    where pc.code = any(v_codes) and pc.status = 'AVAILABLE';

    v_total := v_total + v_count;
  end loop;

  return v_total;
end $$;

revoke all on function public.reserve_order_codes(uuid) from public, anon, authenticated;
grant execute on function public.reserve_order_codes(uuid) to service_role;

-- 7. Approve multi-produk: kode RESERVED order dipakai dulu, sisanya fallback FEFO.
create or replace function public.approve_order_and_assign_codes(p_order_id uuid)
returns table(assigned_code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_codes text[];
  v_extra text[];
  v_have int;
  v_need int;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if v_order.status not in ('PENDING','WAITING_VERIFICATION') then
    raise exception 'INVALID_STATUS';
  end if;

  -- kode RESERVED yang sudah kedaluwarsa dilepas dulu
  update public.product_codes pc
  set status = 'AVAILABLE', order_id = null
  where pc.order_id = p_order_id
    and pc.status = 'RESERVED'
    and pc.expires_at <= now();

  for v_item in
    select product_id, qty from public.order_items
    where order_id = p_order_id
    order by product_id
  loop
    select array_agg(t.code) into v_codes
    from (
      select pc.code
      from public.product_codes pc
      where pc.order_id = p_order_id
        and pc.product_id = v_item.product_id
        and pc.status = 'RESERVED'
        and pc.expires_at > now()
      order by pc.expires_at asc, pc.created_at asc
      for update
    ) t;
    v_have := coalesce(array_length(v_codes, 1), 0);

    if v_have < v_item.qty then
      v_need := v_item.qty - v_have;
      select array_agg(t.code) into v_extra
      from (
        select pc.code
        from public.product_codes pc
        where pc.product_id = v_item.product_id
          and pc.status = 'AVAILABLE'
          and pc.expires_at > now()
        order by pc.expires_at asc, pc.created_at asc
        for update skip locked
        limit v_need
      ) t;
      v_codes := coalesce(v_codes, array[]::text[]) || coalesce(v_extra, array[]::text[]);
    end if;

    if coalesce(array_length(v_codes, 1), 0) < v_item.qty then
      raise exception 'INSUFFICIENT_STOCK';
    end if;

    update public.product_codes pc
    set status = 'SOLD', order_id = p_order_id, sold_at = now()
    where pc.code = any(v_codes[1:v_item.qty]);
  end loop;

  update public.orders
  set status = 'PAID', paid_at = now()
  where id = p_order_id;

  return query select pc.code from public.product_codes pc where pc.order_id = p_order_id and pc.status = 'SOLD';
end $$;

revoke all on function public.approve_order_and_assign_codes(uuid) from public, anon, authenticated;
grant execute on function public.approve_order_and_assign_codes(uuid) to service_role;

-- 8. Release kode RESERVED untuk order EXPIRED (multi-produk tidak perlu diubah: filter order_id).
