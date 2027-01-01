"use client";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  KeyRound,
  MessageSquare,
  Package,
  Wallet,
  XCircle,
} from "lucide-react";
import { rupiah, formatDate, STATUS_LABEL } from "@/lib/format";
import type { AdminTab, OverviewData } from "./types";
import { ORDER_STATUS_STYLE } from "./types";

export default function OverviewTab({
  refreshKey,
  onNavigate,
}: {
  refreshKey: number;
  onNavigate: (tab: AdminTab) => void;
}) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/cyyrells/overview", { cache: "no-store" });
        const json = await res.json();
        if (!cancelled && json.ok) setData(json);
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (loading && !data) {
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton h-24 rounded-3xl" />
        ))}
      </div>
    );
  }
  if (!data) return <p className="card p-5 text-sm text-muted">Gagal memuat ringkasan.</p>;

  const statCards = [
    { label: "Menunggu Bayar", value: data.counts.PENDING ?? 0, icon: <Clock size={16} />, bg: "bg-[#fff0d9] text-[#8a5a00]", tab: "orders" as AdminTab },
    { label: "Perlu Verifikasi", value: data.counts.WAITING_VERIFICATION ?? 0, icon: <AlertTriangle size={16} />, bg: "bg-[#e6eeff] text-[#2b4c8c]", tab: "orders" as AdminTab },
    { label: "Lunas", value: data.counts.PAID ?? 0, icon: <CheckCircle2 size={16} />, bg: "bg-[#dff7e6] text-[#146c37]", tab: "orders" as AdminTab },
    { label: "Ditolak", value: data.counts.REJECTED ?? 0, icon: <XCircle size={16} />, bg: "bg-[#ffe3ea] text-[#8a2545]", tab: "orders" as AdminTab },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {statCards.map((c) => (
          <button key={c.label} onClick={() => onNavigate(c.tab)} className="card lift p-4 text-left">
            <span className={`grid h-9 w-9 place-items-center rounded-full ${c.bg}`}>{c.icon}</span>
            <p className="mt-2.5 text-2xl font-extrabold text-ink">{c.value}</p>
            <p className="text-[11px] font-semibold text-muted">{c.label}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="card p-4">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-surface text-accent"><Wallet size={16} /></span>
          <p className="mt-2.5 text-xl font-extrabold text-ink">{rupiah(data.revenue)}</p>
          <p className="text-[11px] font-semibold text-muted">Total Pendapatan (Lunas)</p>
        </div>
        <div className="card p-4">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-surface text-accent"><KeyRound size={16} /></span>
          <p className="mt-2.5 text-xl font-extrabold text-ink">{data.available_codes}</p>
          <p className="text-[11px] font-semibold text-muted">Kode Tersedia</p>
        </div>
        <div className="card p-4">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-surface text-accent"><MessageSquare size={16} /></span>
          <p className="mt-2.5 text-xl font-extrabold text-ink">{data.unread_chats}</p>
          <p className="text-[11px] font-semibold text-muted">Chat Belum Dibaca</p>
        </div>
      </div>

      {data.low_stock.length > 0 && (
        <div className="rounded-2xl border border-[#f4d29a] bg-[#fff7e8] px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#8a5a00]">
            <AlertTriangle size={14} /> Stok menipis (≤ 2)
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {data.low_stock.map((p) => (
              <span key={p.id} className="rounded-full border border-[#f4d29a] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#8a5a00]">
                {p.name}: {p.stock}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="card p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-ink">Pesanan Terbaru</h2>
          <button onClick={() => onNavigate("orders")} className="flex items-center gap-1 text-[11px] font-bold text-accent hover:underline">
            Lihat semua <ArrowRight size={12} />
          </button>
        </div>
        <div className="mt-3 space-y-2">
          {data.recent_orders.length === 0 && (
            <p className="flex items-center gap-2 rounded-xl bg-surface-soft px-3 py-3 text-xs text-muted">
              <Package size={15} /> Belum ada pesanan.
            </p>
          )}
          {data.recent_orders.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-soft px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-ink">{o.invoice_code}</p>
                <p className="truncate text-[11px] text-muted">{o.product_name} × {o.qty} · {o.buyer_email}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-accent">{rupiah(o.total_amount)}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ORDER_STATUS_STYLE[o.status] ?? ""}`}>
                  {STATUS_LABEL[o.status] ?? o.status}
                </span>
                <span className="hidden text-[10px] text-muted sm:inline">{formatDate(o.created_at)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
