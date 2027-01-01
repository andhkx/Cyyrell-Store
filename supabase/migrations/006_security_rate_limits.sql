-- Rate limit terpusat (DB) untuk login admin, order, chat, lacak, proof.
-- Tahan brute force / spam lintas isolate Cloudflare Workers.

create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count int not null default 0
);

alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from public, anon, authenticated;
grant all on table public.rate_limits to service_role;

create or replace function public.check_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns table(allowed boolean, retry_after int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start timestamptz;
  v_count int;
begin
  insert into public.rate_limits(key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update set
    count = case
      when public.rate_limits.window_start <= now() - make_interval(secs => p_window_seconds) then 1
      else public.rate_limits.count + 1
    end,
    window_start = case
      when public.rate_limits.window_start <= now() - make_interval(secs => p_window_seconds) then now()
      else public.rate_limits.window_start
    end
  returning public.rate_limits.window_start, public.rate_limits.count into v_start, v_count;

  allowed := v_count <= greatest(1, p_limit);
  retry_after := case
    when allowed then 0
    else greatest(1, ceil(extract(epoch from (v_start + make_interval(secs => p_window_seconds) - now())))::int)
  end;
  return next;
end $$;

revoke all on function public.check_rate_limit(text, int, int) from public;
grant execute on function public.check_rate_limit(text, int, int) to service_role;

create or replace function public.prune_rate_limits()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.rate_limits where window_start < now() - interval '2 days';
$$;

revoke all on function public.prune_rate_limits() from public;
grant execute on function public.prune_rate_limits() to service_role;
