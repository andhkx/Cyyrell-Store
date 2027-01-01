"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Search } from "lucide-react";
import { rupiah, formatDate, STATUS_LABEL } from "@/lib/format";

type TrackOrder = {
  invoice_code: string;
  product_name: string;
  qty: number;
  total_amount: number;
  status: string;
  created_at: string;
  paid_at: string | null;
};

const STATUS_STYLE: Record<string, string> = {
  PENDING: "bg-[#fff0d9] text-[#8a5a00]",
  WAITING_VERIFICATION: "bg-[#e6eeff] text-[#2b4c8c]",
  PAID: "bg-[#dff7e6] text-[#146c37]",
  REJECTED: "bg-[#ffe3ea] text-[#8a2545]",
  EXPIRED: "bg-[#eee6ec] text-[#6d5262]",
};

export default function LacakPage() {
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [orders, setOrders] = useState<TrackOrder[] | null>(null);
  const [error, setError] = useState("");

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const term = q.trim();
    if (!term) {
      setError("Masukkan kode invoice atau email.");
      return;
    }
    setSearching(true);
    setError("");
    try {
      const res = await fetch(`/api/orders/track?q=${encodeURIComponent(term)}`, { cache: "no-store" });
      const json = await res.json();
      if (!json.ok) {
        setOrders([]);
        setError("Pesanan tidak ditemukan. Periksa kembali kode invoice atau email.");
        return;
      }
      setOrders(json.orders ?? []);
      if ((json.orders ?? []).length === 0) setError("Tidak ada pesanan untuk email tersebut.");
    } catch {
      setError("Koneksi bermasalah. Coba lagi.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-4 pb-24 pt-5">
      <header className="flex items-center gap-3">
        <Link href="/" aria-label="Kembali" className="btn-soft grid h-10 w-10 place-items-center !p-0">
          <ArrowLeft size={17} />
        </Link>
        <div>
          <h1 className="text-lg font-extrabold text-ink">Lacak Pesanan</h1>
          <p className="text-[11px] text-muted">Cari dengan kode invoice atau email pembeli.</p>
        </div>
      </header>

      <form onSubmit={search} className="card mt-5 flex flex-col gap-2 p-4 sm:flex-row">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="CYY-20270101-XXXX atau nama@email.com"
          className="field flex-1"
          aria-label="Kode invoice atau email"
        />
        <button type="submit" disabled={searching} className="btn-pink flex items-center justify-center gap-2 px-5 py-2.5 text-sm">
          <Search size={16} /> {searching ? "Mencari..." : "Cari"}
        </button>
      </form>

      {error ? (
        <p className="mt-4 rounded-2xl border border-line bg-surface-soft px-4 py-3 text-xs font-semibold text-muted">{error}</p>
      ) : null}

      {orders && orders.length > 0 && (
        <div className="mt-5 space-y-3">
          {orders.map((o) => (
            <Link
              key={o.invoice_code}
              href={`/order/${o.invoice_code}`}
              className="card lift block p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Invoice</p>
                  <p className="text-sm font-extrabold text-ink">{o.invoice_code}</p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${STATUS_STYLE[o.status] ?? STATUS_STYLE.PENDING}`}>
                  {STATUS_LABEL[o.status] ?? o.status}
                </span>
              </div>
              <div className="mt-2.5 flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-ink">{o.product_name} × {o.qty}</p>
                  <p className="text-[11px] text-muted">{formatDate(o.created_at)}</p>
                </div>
                <p className="text-sm font-extrabold text-accent">{rupiah(o.total_amount)}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
