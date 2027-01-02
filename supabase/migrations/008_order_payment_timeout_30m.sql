-- Batas waktu pembayaran pesanan dipersingkat dari 24 jam menjadi 30 menit.
-- Stok yang direservasi tidak tertahan lama; pembeli tetap punya waktu cukup untuk transfer + unggah bukti.
alter table public.orders
  alter column expires_at set default (now() + interval '30 minutes');
