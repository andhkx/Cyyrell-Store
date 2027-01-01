import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = { title: "Syarat & Ketentuan — Cyyrell Store" };

export default function SyaratPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-4 pb-24 pt-5">
      <header className="flex items-center gap-3">
        <Link href="/" aria-label="Kembali" className="btn-soft grid h-10 w-10 place-items-center !p-0">
          <ArrowLeft size={17} />
        </Link>
        <div>
          <h1 className="text-lg font-extrabold text-ink">Syarat & Ketentuan</h1>
          <p className="text-[11px] text-muted">Cyyrell Store — Kode Aktivasi Jester Project</p>
        </div>
      </header>

      <div className="card mt-5 space-y-4 p-5 text-sm leading-6 text-ink">
        <section>
          <h2 className="font-extrabold">1. Produk</h2>
          <p className="text-muted">
            Kami menjual kode aktivasi digital untuk Jester Project (Role Premium, Reseller, Co Admin, Admin, Super Admin, dan Global Sender). Pastikan kamu membeli role yang sesuai dengan kebutuhan dan sudah memenuhi syarat role sebelumnya.
          </p>
        </section>
        <section>
          <h2 className="font-extrabold">2. Pembayaran</h2>
          <p className="text-muted">
            Pembayaran dilakukan melalui Transfer Dana (atau QRIS jika metode QRIS sedang aktif) dengan nominal yang tertera di invoice. Bukti pembayaran wajib diunggah maksimal 3MB (PNG/JPG/WEBP). Verifikasi dilakukan manual oleh admin.
          </p>
        </section>
        <section>
          <h2 className="font-extrabold">3. Pengiriman Kode</h2>
          <p className="text-muted">
            Kode aktivasi hanya ditampilkan di halaman invoice setelah status pesanan berstatus LUNAS (di-ACC admin). Simpan kode baik-baik; kode yang sudah diklaim/digunakan di luar tanggung jawab kami.
          </p>
        </section>
        <section>
          <h2 className="font-extrabold">4. Global Sender</h2>
          <p className="text-muted">
            Pastikan durasi Global Sender kamu sudah habis sebelum redeem, karena kode tidak bisa diklaim jika masih ada durasi aktif.
          </p>
        </section>
        <section>
          <h2 className="font-extrabold">5. Penolakan & Kedaluwarsa</h2>
          <p className="text-muted">
            Bukti pembayaran yang tidak valid atau nominal tidak sesuai dapat ditolak dan wajib diunggah ulang. Invoice yang belum dibayar hingga batas waktu akan otomatis kedaluwarsa.
          </p>
        </section>
        <section>
          <h2 className="font-extrabold">6. Bantuan</h2>
          <p className="text-muted">
            Semua komunikasi dilakukan melalui fitur Live Chat di situs ini. Admin akan membalas secepatnya.
          </p>
        </section>
      </div>
    </main>
  );
}
