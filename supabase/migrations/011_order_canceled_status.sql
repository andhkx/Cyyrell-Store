-- Status CANCELED: pembeli bisa membatalkan pesanan yang belum dibayar.
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders
  add constraint orders_status_check
  check (status in ('PENDING','WAITING_VERIFICATION','PAID','REJECTED','EXPIRED','CANCELED'));
