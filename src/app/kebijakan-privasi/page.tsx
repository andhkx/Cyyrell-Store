import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = { title: "Kebijakan Privasi — CyyRells Store" };

export default function PrivasiPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-4 pb-24 pt-5">
      <header className="flex items-center gap-3">
        <Link href="/" aria-label="Kembali" className="btn-soft grid h-10 w-10 place-items-center !p-0">
          <ArrowLeft size={17} />
        </Link>
        <div>
          <h1 className="text-lg font-extrabold text-ink">Kebijakan Privasi</h1>
          <p className="text-[11px] text-muted">CyyRells Store — Kode Aktivasi Jester Project</p>
        </div>
      </header>

      <div className="card mt-5 space-y-4 p-5 text-sm leading-6 text-ink">
        <section>
          <h2 className="font-extrabold">Data yang Kami Kumpulkan</h2>
          <p className="text-muted">
            Kami menyimpan email pembeli, riwayat pesanan, bukti pembayaran yang diunggah, serta pesan Live Chat. Kami tidak meminta kata sandi atau data sensitif lainnya.
          </p>
        </section>
        <section>
          <h2 className="font-extrabold">Penggunaan Data</h2>
          <p className="text-muted">
            Data digunakan hanya untuk memproses pesanan, memverifikasi pembayaran, menampilkan kode aktivasi di invoice, dan membalas pesan Live Chat.
          </p>
        </section>
        <section>
          <h2 className="font-extrabold">Penyimpanan & Keamanan</h2>
          <p className="text-muted">
            Data disimpan di Supabase dengan akses terbatas. Kode produk hanya dapat diakses oleh server dan tidak dapat dibaca langsung dari browser. Bukti pembayaran disimpan di penyimpanan privat dengan tautan sementara.
          </p>
        </section>
        <section>
          <h2 className="font-extrabold">Berbagi Data</h2>
          <p className="text-muted">
            Kami tidak menjual atau membagikan data pembeli kepada pihak ketiga, kecuali diwajibkan oleh hukum.
          </p>
        </section>
        <section>
          <h2 className="font-extrabold">Penghapusan Data</h2>
          <p className="text-muted">
            Kamu dapat meminta penghapusan data pesanan atau riwayat chat dengan menghubungi admin melalui Live Chat di situs ini.
          </p>
        </section>
      </div>
    </main>
  );
}
