-- Kode disimpan ke web berlaku 7 hari sejak diinput (expires_at = waktu input + 7 hari).
-- Pembeli didahulukan mendapat kode yang paling dekat kedaluwarsa (FEFO).

alter table public.product_codes add column if not exists expires_at timestamptz;
update public.product_codes
  set expires_at = coalesce(created_at, now()) + interval '7 days'
  where expires_at is null;
alter table public.product_codes alter column expires_at set default (now() + interval '7 days');
alter table public.product_codes alter column expires_at set not null;
create index if not exists idx_codes_product_expiry
  on public.product_codes(product_id, status, expires_at);

-- 1. Reservasi: hanya kode belum kedaluwarsa, urut dari yang paling cepat habis.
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
    where pc.product_id = v_order.product_id
      and pc.status = 'AVAILABLE'
      and pc.expires_at > now()
    order by pc.expires_at asc, pc.created_at asc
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

-- 2. Approve: pakai reserved yang valid; reserved kedaluwarsa dilepas; fallback FEFO.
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

  update public.product_codes pc
  set status = 'AVAILABLE', order_id = null
  where pc.order_id = p_order_id
    and pc.status = 'RESERVED'
    and pc.expires_at <= now();

  select array_agg(t.code) into v_codes
  from (
    select pc.code
    from public.product_codes pc
    where pc.order_id = p_order_id
      and pc.status = 'RESERVED'
      and pc.expires_at > now()
    order by pc.expires_at asc, pc.created_at asc
    for update
  ) t;

  v_count := coalesce(array_length(v_codes, 1), 0);

  if v_count < v_order.qty then
    select array_agg(t.code) into v_extra
    from (
      select pc.code
      from public.product_codes pc
      where pc.product_id = v_order.product_id
        and pc.status = 'AVAILABLE'
        and pc.expires_at > now()
      order by pc.expires_at asc, pc.created_at asc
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
