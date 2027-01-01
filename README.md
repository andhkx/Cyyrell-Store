# CyyRells Store

Toko digital single-product-page untuk kode aktivasi **Jester Project** (Role & Global Sender). Dibangun dengan Next.js App Router + TypeScript + Tailwind + Supabase.

## Fitur

- Halaman pembelian langsung di `/` (tanpa landing page, tanpa login pembeli, tanpa WhatsApp).
- Kategori & produk dinamis dari Supabase, stok real-time, modal bottom sheet, catatan produk.
- Invoice `/order/[invoice_code]`: status, countdown 24 jam, QRIS manual, upload bukti pembayaran (maks 3MB; PNG/JPG/WEBP), kode otomatis tampil setelah admin ACC, alasan penolakan + kirim ulang bukti.
- Lacak pesanan `/lacak` via kode invoice atau email.
- Live Chat realtime (Supabase Realtime broadcast) dengan unread count, notifikasi browser, dan chime Web Audio.
- Notifikasi pembeli saat `PAID`/`REJECTED` dan balasan admin; notifikasi admin untuk pesanan baru, bukti baru, chat baru.
- Halaman statis `/syarat-ketentuan` dan `/kebijakan-privasi`.
- Panel admin di `/cyyrells` (login di `/cyyrells-login`) dengan 6 tab: Ringkasan, Pesanan, Produk & Kategori, Stok Kode (bulk import), Live Chat, Pengaturan (QRIS & pengumuman).
- Keamanan: RLS deny-all untuk anon di semua tabel; `product_codes` hanya diakses server; approve + alokasi kode atomik lewat RPC `approve_order_and_assign_codes`; cookie admin HMAC `HttpOnly; Secure; SameSite=Lax`.

## Setup

1. `npm install`
2. Salin `.env.example` menjadi `.env.local`, isi:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_JWKS_URL`
   - `ADMIN_USERNAME` (default lokal: `cytou`)
   - `ADMIN_PASSWORD`
   - `ADMIN_SESSION_SECRET` (32 byte hex acak)
3. Terapkan migrasi database ke project Supabase:
   ```bash
   npx supabase db push --db-url "<SESSION_POOLER_URL>"
   ```
   Migrasi ada di `supabase/migrations/001_init.sql` (schema, RLS, RPC, bucket, seed) dan `002_fix_approve_rpc.sql`.
4. Jalankan `npm run dev`, buka `http://localhost:3000`.
5. Login admin di `/cyyrells-login`.
6. Upload gambar QRIS asli di **Panel Admin → Pengaturan → Upload QRIS Baru** (gambar bawaan `/assets/qris.png` hanya placeholder).
7. Upload stok kode di **Panel Admin → Stok Kode → Import Kode**.

## Deploy ke Cloudflare Workers (OpenNext)

Project sudah dikonfigurasi dengan `@opennextjs/cloudflare` + `wrangler.jsonc` (worker `cyyrellstore`).

- Build command (Workers Builds): `npx opennextjs-cloudflare build`
- Deploy command (Workers Builds): `npx wrangler deploy`
- Build env vars yang wajib ada: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`.
- Runtime Worker secrets wajib diset (binding yang sama) lewat dashboard **Workers → cyyrellstore → Settings → Variables and Secrets** atau `wrangler secret put`.
- Deploy manual dari lokal: `npm run cf:build && npm run cf:deploy` (butuh login wrangler).
- Preview lokal Cloudflare: `npm run cf:preview`.
- Cookie admin otomatis `Secure` saat `NODE_ENV=production` (HTTPS).
- Realtime memakai Supabase Realtime broadcast (tanpa policy tabel), dengan polling fallback.
- `ADMIN_SESSION_SECRET` dan `ADMIN_PASSWORD` wajib kuat; jangan commit `.env.local`.

## Struktur Singkat

- `src/app/page.tsx` — halaman pembelian
- `src/app/order/[invoice_code]/page.tsx` — invoice & bukti bayar
- `src/app/lacak`, `src/app/syarat-ketentuan`, `src/app/kebijakan-privasi`
- `src/app/cyyrells-login`, `src/app/cyyrells` — admin
- `src/app/api/*` — API publik & admin
- `src/components/LiveChatWrapper.tsx`, `src/components/NotificationPrompt.tsx`, `src/components/PetalsBackground.tsx`
- `src/lib/*` — format, admin session, Supabase clients, notifikasi, realtime
- `public/sw.js` — service worker notifikasi
