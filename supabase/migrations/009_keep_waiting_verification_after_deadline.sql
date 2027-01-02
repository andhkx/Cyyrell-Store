-- Batas 30 menit adalah batas pembayaran/upload bukti, bukan batas verifikasi admin.
-- Pesanan yang sudah mengunggah bukti (WAITING_VERIFICATION) tetap menunggu verifikasi
-- dan kode reserved tidak dilepas hanya karena lewat expires_at.
create or replace function public.release_expired_order_codes()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.orders
  set status = 'EXPIRED'
  where status = 'PENDING'
    and expires_at < now();

  update public.product_codes pc
  set status = 'AVAILABLE', order_id = null
  where pc.status = 'RESERVED'
    and exists (
      select 1 from public.orders o
      where o.id = pc.order_id
        and o.status = 'EXPIRED'
    );
end $$;
