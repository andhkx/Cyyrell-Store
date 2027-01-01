-- Fix ambiguous "code" reference (output column name collided with table column).
create or replace function public.approve_order_and_assign_codes(p_order_id uuid)
returns table(assigned_code text)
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
