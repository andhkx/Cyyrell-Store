"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, ImageIcon, Search, Trash2, X } from "lucide-react";
import { rupiah, formatDate, STATUS_LABEL } from "@/lib/format";
import type { AdminOrder } from "./types";
import { ORDER_STATUS_STYLE } from "./types";
import Pagination from "./Pagination";
import { useConfirm } from "./useConfirm";
import Portal from "./Portal";

const FILTERS = ["ALL", "PENDING", "WAITING_VERIFICATION", "PAID", "REJECTED", "EXPIRED"];
const PER_PAGE = 10;

export default function OrdersTab({ refreshKey }: { refreshKey: number }) {
  const [confirmEl, ask] = useConfirm();
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminOrder | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (status !== "ALL") params.set("status", status);
      if (q) params.set("q", q);
      const res = await fetch(`/api/cyyrell/orders?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (json.ok) setOrders(json.orders ?? []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [status, q]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useEffect(() => {
    setPage(1);
  }, [status, q]);

  const pages = Math.max(1, Math.ceil(orders.length / PER_PAGE));
  const safePage = Math.min(page, pages);
  const visibleOrders = orders.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  const approve = async (o: AdminOrder) => {
    if (busyId) return;
    const ok = await ask({
      title: `ACC pembayaran ${o.invoice_code}?`,
      message: (
        <>
          Nominal <span className="font-bold text-ink">{rupiah(o.total_amount)}</span>. Kode aktivasi
          langsung dikirim ke pembeli setelah di-ACC.
        </>
      ),
      confirmLabel: "ACC Sekarang",
    });
    if (!ok) return;
    setBusyId(o.id);
    setMessage("");
    try {
      const res = await fetch(`/api/cyyrell/orders/${o.id}/approve`, { method: "POST" });
      const json = await res.json();
      if (!json.ok) {
        if (json.error === "INSUFFICIENT_STOCK") setMessage(`Gagal ACC ${o.invoice_code}: stok kode tidak cukup.`);
        else if (json.error === "INVALID_STATUS") setMessage(`Gagal ACC ${o.invoice_code}: status pesanan sudah berubah.`);
        else setMessage(`Gagal ACC ${o.invoice_code}.`);
      } else {
        setMessage(`Berhasil ACC ${o.invoice_code}. ${json.codes?.length ?? 0} kode terkirim.`);
      }
      await load();
    } catch {
      setMessage("Koneksi bermasalah.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (o: AdminOrder) => {
    if (busyId) return;
    const ok = await ask({
      title: `Hapus pesanan ${o.invoice_code}?`,
      message: "Kode yang tertaut dikembalikan ke stok. Pesanan hilang permanen dan tidak bisa dikembalikan.",
      confirmLabel: "Hapus Pesanan",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(o.id);
    setMessage("");
    try {
      const res = await fetch(`/api/cyyrell/orders/${o.id}`, { method: "DELETE" });
      const json = await res.json();
      setMessage(
        json.ok
          ? `Pesanan ${o.invoice_code} dihapus. Kode dikembalikan ke stok.`
          : `Gagal menghapus ${o.invoice_code}.`,
      );
      await load();
    } catch {
      setMessage("Koneksi bermasalah.");
    } finally {
      setBusyId(null);
    }
  };

  const submitReject = async () => {
    if (!rejectTarget || busyId) return;
    setBusyId(rejectTarget.id);
    try {
      const res = await fetch(`/api/cyyrell/orders/${rejectTarget.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: rejectNote.trim() }),
      });
      const json = await res.json();
      if (json.ok) {
        setMessage(`Pesanan ${rejectTarget.invoice_code} ditolak.`);
        setRejectTarget(null);
        setRejectNote("");
        await load();
      } else {
        setMessage(`Gagal menolak ${rejectTarget.invoice_code}.`);
      }
    } catch {
      setMessage("Koneksi bermasalah.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {confirmEl}
      <div className="card p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQ(searchInput.trim());
          }}
          className="flex gap-2"
        >
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Cari invoice atau email..."
            className="field flex-1"
          />
          <button type="submit" className="btn-pink flex items-center gap-1.5 px-4 py-2 text-xs">
            <Search size={14} /> Cari
          </button>
        </form>
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setStatus(f)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                status === f ? "bg-accent text-white" : "border border-line bg-surface-soft text-muted hover:text-ink"
              }`}
            >
              {f === "ALL" ? "Semua" : STATUS_LABEL[f] ?? f}
            </button>
          ))}
        </div>
      </div>

      {message ? (
        <p className="rounded-2xl border border-line bg-surface-soft px-4 py-2.5 text-xs font-semibold text-ink">{message}</p>
      ) : null}

      {loading && orders.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-32 rounded-3xl" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="card p-8 text-center text-sm text-muted">Tidak ada pesanan untuk filter ini.</div>
      ) : (
        <div className="space-y-3">
          {visibleOrders.map((o) => {
            const actionable = o.status === "PENDING" || o.status === "WAITING_VERIFICATION";
            return (
              <div key={o.id} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-extrabold text-ink">{o.invoice_code}</p>
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${ORDER_STATUS_STYLE[o.status] ?? ""}`}>
                        {STATUS_LABEL[o.status] ?? o.status}
                      </span>
                    </div>
                    {(o.items && o.items.length > 1) ? (
                      <div className="mt-1 space-y-0.5">
                        {o.items.map((it) => (
                          <p key={`${it.product_id}-${it.price}`} className="text-xs font-semibold text-ink">
                            {it.product_name} × {it.qty}
                          </p>
                        ))}
                        <p className="text-[10px] font-bold text-accent">Total {o.qty} item</p>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs font-semibold text-ink">{o.product_name} × {o.qty}</p>
                    )}
                    <p className="text-[11px] text-muted">{o.buyer_email} · {formatDate(o.created_at)}</p>
                  </div>
                  <p className="text-base font-extrabold text-accent">{rupiah(o.total_amount)}</p>
                </div>

                {o.admin_note ? (
                  <p className="mt-2 rounded-xl bg-[#ffe9ef] px-3 py-2 text-[11px] text-[#8a2545]">Catatan admin: {o.admin_note}</p>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  {o.proof_signed_url ? (
                    <button
                      onClick={() => setProofUrl(o.proof_signed_url)}
                      className="relative h-16 w-16 overflow-hidden rounded-xl border border-line"
                      title="Lihat bukti pembayaran"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={o.proof_signed_url} alt="Bukti pembayaran" className="h-full w-full object-cover" />
                    </button>
                  ) : (
                    <span className="flex items-center gap-1 rounded-xl border border-line bg-surface-soft px-2.5 py-1.5 text-[11px] text-muted">
                      <ImageIcon size={13} /> Belum ada bukti
                    </span>
                  )}
                  <a
                    href={`/order/${o.invoice_code}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-soft px-3 py-1.5 text-[11px]"
                  >
                    Lihat Invoice
                  </a>
                  <div className="ml-auto flex items-center gap-2">
                    {actionable && (
                      <>
                        <button
                          onClick={() => approve(o)}
                          disabled={busyId === o.id}
                          className="btn-pink flex items-center gap-1 px-4 py-1.5 text-[11px]"
                        >
                          <Check size={13} /> {busyId === o.id ? "Memproses..." : "ACC"}
                        </button>
                        <button
                          onClick={() => {
                            setRejectTarget(o);
                            setRejectNote("");
                          }}
                          disabled={busyId === o.id}
                          className="rounded-full border border-[#e68bbe] bg-[#ffe9ef] px-4 py-1.5 text-[11px] font-bold text-[#8a2545] transition hover:bg-[#ffd6e2]"
                        >
                          Tolak
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => remove(o)}
                      disabled={busyId === o.id}
                      title="Hapus pesanan"
                      aria-label={`Hapus pesanan ${o.invoice_code}`}
                      className="grid h-8 w-8 place-items-center rounded-full border border-line bg-surface-soft text-muted transition hover:border-[#e68bbe] hover:text-[#8a2545]"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          <div className="card px-4">
            <Pagination page={safePage} total={orders.length} perPage={PER_PAGE} onChange={setPage} label="pesanan" />
          </div>
        </div>
      )}

      {/* Proof lightbox */}
      {proofUrl && (
        <Portal>
          <div className="sheet-backdrop grid place-items-center p-4" onClick={() => setProofUrl(null)}>
          <div className="relative max-h-[88dvh] max-w-2xl" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={proofUrl} alt="Bukti pembayaran" className="max-h-[80dvh] rounded-2xl border border-line bg-white object-contain" />
            <button
              onClick={() => setProofUrl(null)}
              aria-label="Tutup"
              className="btn-pink absolute -right-2 -top-2 grid h-9 w-9 place-items-center !p-0"
            >
              <X size={16} />
            </button>
          </div>
        </div>
        </Portal>
      )}

      {/* Reject modal */}
      {rejectTarget && (
        <Portal>
          <div className="sheet-backdrop grid place-items-center p-4" onClick={() => setRejectTarget(null)}>
          <div className="card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-extrabold text-ink">Tolak Pesanan {rejectTarget.invoice_code}</h3>
            <p className="mt-1 text-xs text-muted">Tulis alasan penolakan agar pembeli tahu apa yang harus diperbaiki.</p>
            <textarea
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              rows={3}
              placeholder="Contoh: Nominal transfer tidak sesuai atau bukti buram."
              className="field mt-3 resize-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setRejectTarget(null)} className="btn-soft px-4 py-2 text-xs">Batal</button>
              <button
                onClick={submitReject}
                disabled={busyId === rejectTarget.id}
                className="rounded-full bg-[#d6607e] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#bf4f6c]"
              >
                {busyId === rejectTarget.id ? "Memproses..." : "Tolak Pesanan"}
              </button>
            </div>
          </div>
        </div>
        </Portal>
      )}
    </div>
  );
}
