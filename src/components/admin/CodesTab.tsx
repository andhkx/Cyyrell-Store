"use client";
import { useCallback, useEffect, useState } from "react";
import { KeyRound, Trash2, Upload } from "lucide-react";
import { formatDate } from "@/lib/format";

type ProductLite = { id: string; name: string; price: number; is_active: boolean; sort_order: number };
type CodeRow = { id: string; code: string; status: string; created_at: string; sold_at: string | null };
type Summary = Record<string, { AVAILABLE: number; RESERVED: number; SOLD: number }>;

const STATUS_BADGE: Record<string, string> = {
  AVAILABLE: "bg-[#dff7e6] text-[#146c37]",
  RESERVED: "bg-[#fff0d9] text-[#8a5a00]",
  SOLD: "bg-[#eee6ec] text-[#6d5262]",
};

export default function CodesTab({ refreshKey }: { refreshKey: number }) {
  const [products, setProducts] = useState<ProductLite[]>([]);
  const [summary, setSummary] = useState<Summary>({});
  const [codes, setCodes] = useState<CodeRow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  const load = useCallback(async (productId: string) => {
    try {
      const query = productId ? `?product_id=${encodeURIComponent(productId)}` : "";
      const res = await fetch(`/api/cyyrells/codes${query}`, { cache: "no-store" });
      const json = await res.json();
      if (!json.ok) return;
      setProducts(json.products ?? []);
      setSummary(json.summary ?? {});
      setCodes(json.codes ?? []);
      if (!productId && (json.products ?? []).length > 0) {
        setSelectedId(json.products[0].id);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(selectedId);
  }, [load, selectedId, refreshKey]);

  const importCodes = async () => {
    if (!selectedId || importing) return;
    if (!text.trim()) {
      setMessageError(true);
      setMessage("Tempel minimal satu kode terlebih dahulu.");
      return;
    }
    setImporting(true);
    setMessage("");
    try {
      const res = await fetch("/api/cyyrells/codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: selectedId, text }),
      });
      const json = await res.json();
      if (!json.ok) {
        setMessageError(true);
        const map: Record<string, string> = {
          CODES_EMPTY: "Tidak ada kode valid yang ditemukan.",
          TOO_MANY_CODES: "Maksimal 2000 kode per import.",
          PRODUCT_NOT_FOUND: "Produk tidak ditemukan.",
        };
        setMessage(map[json.error] ?? "Import gagal.");
        return;
      }
      setMessageError(false);
      setMessage(`Import selesai: ${json.inserted} kode masuk, ${json.skipped} dilewati (duplikat/tidak valid).`);
      setText("");
      await load(selectedId);
    } catch {
      setMessageError(true);
      setMessage("Koneksi bermasalah saat import.");
    } finally {
      setImporting(false);
    }
  };

  const deleteCode = async (c: CodeRow) => {
    if (!window.confirm(`Hapus kode ${c.code}?`)) return;
    try {
      const res = await fetch(`/api/cyyrells/codes?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!json.ok) {
        setMessageError(true);
        setMessage("Kode terjual tidak bisa dihapus.");
        return;
      }
      setMessageError(false);
      setMessage("Kode dihapus.");
      await load(selectedId);
    } catch {
      setMessageError(true);
      setMessage("Koneksi bermasalah.");
    }
  };

  const selectedProduct = products.find((p) => p.id === selectedId);
  const selSummary = summary[selectedId] ?? { AVAILABLE: 0, RESERVED: 0, SOLD: 0 };
  const lines = text
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs font-bold text-ink">Pilih Produk</label>
            <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="field">
              {products.map((p) => {
                const s = summary[p.id] ?? { AVAILABLE: 0, RESERVED: 0, SOLD: 0 };
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} — tersedia {s.AVAILABLE}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="flex gap-2">
            <span className="rounded-full bg-[#dff7e6] px-3 py-1.5 text-[11px] font-bold text-[#146c37]">Tersedia {selSummary.AVAILABLE}</span>
            <span className="rounded-full bg-[#fff0d9] px-3 py-1.5 text-[11px] font-bold text-[#8a5a00]">Reserved {selSummary.RESERVED}</span>
            <span className="rounded-full bg-[#eee6ec] px-3 py-1.5 text-[11px] font-bold text-[#6d5262]">Terjual {selSummary.SOLD}</span>
          </div>
        </div>

        <div className="mt-4 border-t border-line pt-4">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-ink">
              Import Stok Kode {selectedProduct ? `— ${selectedProduct.name}` : ""}
            </label>
            <span className="text-[11px] text-muted">{lines.length} baris terdeteksi</span>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            placeholder={"Tempel kode di sini, satu per baris (atau pisahkan dengan koma)\nKODE-AAA-111\nKODE-BBB-222"}
            className="field mt-2 resize-y font-mono text-xs"
          />
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-muted">Kode duplikat otomatis dilewati. Maksimal 2000 kode per import.</p>
            <button onClick={importCodes} disabled={importing || !selectedId} className="btn-pink flex items-center gap-1.5 px-4 py-2 text-xs">
              <Upload size={14} /> {importing ? "Mengimport..." : "Import Kode"}
            </button>
          </div>
          {message ? (
            <p className={`mt-2.5 rounded-xl px-3 py-2 text-xs font-semibold ${messageError ? "bg-[#ffe3ef] text-[#8a2545]" : "bg-[#e9f7ee] text-[#146c37]"}`}>
              {message}
            </p>
          ) : null}
        </div>
      </div>

      <div className="card p-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
            <KeyRound size={15} /> Daftar Kode {selectedProduct ? `(${selectedProduct.name})` : ""}
          </h3>
          <span className="text-[11px] text-muted">{codes.length} ditampilkan (maks. 500 terbaru)</span>
        </div>
        {loading && codes.length === 0 ? (
          <div className="mt-3 space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="skeleton h-10 rounded-xl" />
            ))}
          </div>
        ) : codes.length === 0 ? (
          <p className="mt-3 rounded-xl bg-surface-soft px-3 py-5 text-center text-xs text-muted">Belum ada kode untuk produk ini.</p>
        ) : (
          <div className="mt-3 max-h-[480px] space-y-1.5 overflow-y-auto pr-1">
            {codes.map((c) => (
              <div key={c.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface-soft px-3 py-2">
                <code className="min-w-0 flex-1 break-all font-mono text-xs font-semibold text-ink">{c.code}</code>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[c.status] ?? ""}`}>{c.status}</span>
                <span className="hidden shrink-0 text-[10px] text-muted sm:inline">{formatDate(c.sold_at ?? c.created_at)}</span>
                {c.status !== "SOLD" && (
                  <button
                    onClick={() => deleteCode(c)}
                    aria-label={`Hapus kode ${c.code}`}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[#f0a9bd] bg-[#ffe9ef] text-[#8a2545]"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
