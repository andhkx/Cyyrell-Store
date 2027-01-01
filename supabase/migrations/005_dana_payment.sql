-- Metode pembayaran Transfer DANA (default saat QRIS belum tersedia) + snapshot metode di order.

alter table public.orders
  add column if not exists payment_method text not null default 'dana';

insert into public.settings (key, value) values
  ('payment_method', 'dana'),
  ('dana_number', '085640430654'),
  ('dana_holder_name', '')
on conflict (key) do nothing;
