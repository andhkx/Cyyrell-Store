"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Clock, Copy, KeyRound, RotateCcw, Search, Trash2, Upload, X } from "lucide-react";
import { formatDate } from "@/lib/format";
import {
  gsDays,
  gsLabel,
  isGsProduct,
  matchRoleProduct,
  rawPrefix,
  type CodeProduct,
} from "@/lib/codes";
import Pagination from "./Pagination";
import { useConfirm } from "./useConfirm";

type Summary = Record<string, { AVAILABLE: number; RESERVED: number; SOLD: number; EXPIRED: number }>;
type CodeRow = {
  id: string;
  product_id: string;
  product_name: string;
  code: string;
  status: "AVAILABLE" | "RESERVED" | "SOLD" | "EXPIRED";
  created_at: string;
  sold_at: string | null;
  expires_at: string;
};
type ScopeSummary = { AVAILABLE: number; RESERVED: number; SOLD: number; EXPIRED: number };

const STATUS_BADGE: Record<string, string> = {
  AVAILABLE: "bg-[#dff7e6] text-[#146c37]",
  RESERVED: "bg-[#fff0d9] text-[#8a5a00]",
  SOLD: "bg-[#eee6ec] text-[#6d5262]",
  EXPIRED: "bg-[#ffe3ea] text-[#8a2545]",
};
const STATUS_LABEL: Record<string, string> = {
  AVAILABLE: "Tersedia",
  RESERVED: "Menunggu",
  SOLD: "Habis",
  EXPIRED: "Kedaluwarsa",
};
const STATUS_FILTERS = ["ALL", "AVAILABLE", "RESERVED", "SOLD", "EXPIRED"] as const;
const EXPIRY_SORTS = [
  { id: "soonest", label: "Bentar Lagi Kedaluwarsa" },
  { id: "latest", label: "Paling Lama Kedaluwarsa" },
] as const;
type ExpirySort = (typeof EXPIRY_SORTS)[number]["id"];

const filterChip = (active: boolean) =>
  `rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
    active
      ? "border-accent bg-accent text-white shadow-pink"
      : "border-line bg-surface-soft text-muted hover:border-accent/60 hover:text-ink"
  }`;

function parseLines(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/[\r\n,;]+/)) {
    const code = raw.trim().toUpperCase();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

function expiryCountdown(iso: string): { text: string; expired: boolean; soon: boolean } {
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return { text: "sudah lewat", expired: true, soon: false };
  const totalHours = Math.floor(ms / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const soon = ms <= 24 * 3600 * 1000;
  if (days > 0) return { text: `sisa ${days} hari ${hours} jam`, expired: false, soon };
  const minutes = Math.max(1, Math.floor((ms % 3600000) / 60000));
  return {
    text: hours > 0 ? `sisa ${hours} jam ${minutes} menit` : `sisa ${minutes} menit`,
    expired: false,
    soon: true,
  };
}

export default function CodesTab({ refreshKey }: { refreshKey: number }) {
  const [confirmEl, ask] = useConfirm();
  const [products, setProducts] = useState<CodeProduct[]>([]);
  const [summary, setSummary] = useState<Summary>({});
  const [scopeSummary, setScopeSummary] = useState<ScopeSummary>({ AVAILABLE: 0, RESERVED: 0, SOLD: 0, EXPIRED: 0 });
  const [codes, setCodes] = useState<CodeRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<"role" | "gs">("role");
  const [gsDaysSel, setGsDaysSel] = useState<number | null>(null);
  const [roleProductId, setRoleProductId] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("ALL");
  const [expirySort, setExpirySort] = useState<ExpirySort>("soonest");
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const gsProducts = useMemo(
    () =>
      products
        .filter((p) => isGsProduct(p))
        .map((p) => ({ ...p, days: gsDays(p) ?? 0 }))
        .filter((p) => p.days > 0)
        .sort((a, b) => a.days - b.days),
    [products],
  );
  const roleProducts = useMemo(() => products.filter((p) => !isGsProduct(p)), [products]);

  const defaultGsDays =
    gsProducts.find((p) => (summary[p.id]?.AVAILABLE ?? 0) > 0)?.days ??
    gsProducts[0]?.days ??
    null;
  const effectiveGsDays = gsDaysSel ?? defaultGsDays;
  const selectedGsProduct = gsProducts.find((p) => p.days === effectiveGsDays) ?? null;
  const gsProductId = category === "gs" ? selectedGsProduct?.id ?? "" : "";
  const productIdFilter = category === "gs" ? gsProductId : roleProductId;
  const activeProductName =
    category === "gs"
      ? selectedGsProduct
        ? `Global Sender ${gsLabel(selectedGsProduct.days)}`
        : "Global Sender"
      : roleProducts.find((p) => p.id === roleProductId)?.name ?? "Role";

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ category, page: String(page) });
        if (productIdFilter) params.set("product_id", productIdFilter);
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        params.set("sort", expirySort);
        if (q) params.set("q", q);
        const res = await fetch(`/api/cyyrell/codes?${params.toString()}`, { cache: "no-store" });
        const json = await res.json();
        if (!json.ok || cancelled) return;
        setProducts(json.products ?? []);
        setSummary(json.summary ?? {});
        setScopeSummary(json.scope_summary ?? { AVAILABLE: 0, RESERVED: 0, SOLD: 0, EXPIRED: 0 });
        setCodes(json.codes ?? []);
        setTotal(json.total ?? 0);
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [category, productIdFilter, statusFilter, expirySort, q, page, refreshKey, reloadTick]);

  useEffect(() => {
    const pages = Math.max(1, Math.ceil(total / 10));
    if (page > pages) setPage(pages);
  }, [total, page]);

  const lines = useMemo(() => parseLines(text), [text]);
  const preview = useMemo(() => {
    if (lines.length === 0) return null;
    const counts: Record<string, number> = {};
    let unknown = 0;
    if (category === "gs") {
      const label = selectedGsProduct ? `Global Sender ${gsLabel(selectedGsProduct.days)}` : "Global Sender";
      for (const code of lines) {
        if (rawPrefix(code) === "GLOBAL") counts[label] = (counts[label] ?? 0) + 1;
        else unknown += 1;
      }
    } else {
      for (const code of lines) {
        const p = matchRoleProduct(code, roleProducts);
        if (p) counts[p.name] = (counts[p.name] ?? 0) + 1;
        else unknown += 1;
      }
    }
    return { counts, unknown, total: lines.length };
  }, [lines, category, roleProducts, selectedGsProduct]);

  const selectCategory = (next: "role" | "gs") => {
    if (next === category) return;
    setCategory(next);
    setPage(1);
    setMessage("");
    setSearchInput("");
    setQ("");
    setStatusFilter("ALL");
    setExpirySort("soonest");
    if (next === "gs" && gsDaysSel === null && defaultGsDays !== null) {
      setGsDaysSel(defaultGsDays);
    }
  };

  const hasActiveFilters =
    q !== "" ||
    searchInput.trim() !== "" ||
    statusFilter !== "ALL" ||
    expirySort !== "soonest" ||
    (category === "role" ? roleProductId !== "" : effectiveGsDays !== defaultGsDays);

  const resetFilters = () => {
    setSearchInput("");
    setQ("");
    setStatusFilter("ALL");
    setExpirySort("soonest");
    setRoleProductId("");
    setGsDaysSel(null);
    setPage(1);
  };

  const copyCode = async (code: string, id: string) => {
    try {
      let ok = false;
      if (navigator.clipboard?.writeText) {
        ok = await navigator.clipboard
          .writeText(code)
          .then(() => true)
          .catch(() => false);
      }
      if (!ok) {
        const ta = document.createElement("textarea");
        ta.value = code;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      }
      if (ok) {
        setCopiedId(id);
        setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
      }
    } catch {
      // clipboard tidak tersedia
    }
  };

  const importCodes = async () => {
    if (importing) return;
    if (!text.trim() || lines.length === 0) {
      setMessageError(true);
      setMessage("Tempel minimal satu kode terlebih dahulu.");
      return;
    }
    if (category === "gs" && !selectedGsProduct) {
      setMessageError(true);
      setMessage("Pilih durasi Global Sender terlebih dahulu.");
      return;
    }
    setImporting(true);
    setMessage("");
    try {
      const payload =
        category === "gs"
          ? { category: "gs", days: selectedGsProduct?.days, text }
          : { category: "role", text };
      const res = await fetch("/api/cyyrell/codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.ok) {
        setMessageError(true);
        const map: Record<string, string> = {
          CODES_EMPTY: "Tidak ada kode yang ditemukan.",
          NO_RECOGNIZED_CODES:
            category === "gs"
              ? "Tidak ada kode dikenali. Kode Global Sender harus berawalan GLOBAL-."
              : "Tidak ada kode dikenali. Contoh awalan: PREMIUM, RESELLER, COADMIN, ADMIN, SUPER.",
          TOO_MANY_CODES: "Maksimal 2000 kode per import.",
          GS_DURATION_REQUIRED: "Pilih durasi Global Sender terlebih dahulu.",
          GS_DURATION_NOT_FOUND: "Produk Global Sender untuk durasi itu belum ada.",
        };
        setMessage(map[json.error] ?? "Import gagal.");
        return;
      }
      setMessageError(false);
      const breakdown = Object.entries(json.breakdown ?? {})
        .map(([name, count]) => `${name}: ${count}`)
        .join(", ");
      const extra =
        (json.unknownCount ? ` ${json.unknownCount} kode tidak dikenali dilewati.` : "") +
        (breakdown ? ` Terdeteksi — ${breakdown}.` : "");
      setMessage(
        `Import selesai: ${json.inserted} kode masuk (berlaku 7 hari), ${json.skipped} dilewati (duplikat/tidak valid).${extra}`,
      );
      setText("");
      setPage(1);
      setReloadTick((t) => t + 1);
    } catch {
      setMessageError(true);
      setMessage("Koneksi bermasalah saat import.");
    } finally {
      setImporting(false);
    }
  };

  const deleteCode = async (c: CodeRow) => {
    const ok = await ask({
      title: "Hapus kode ini?",
      message: (
        <>
          <span className="font-mono text-[11px] text-ink">{c.code}</span> akan dihapus permanen.
        </>
      ),
      confirmLabel: "Hapus Kode",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/cyyrell/codes?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!json.ok) {
        setMessageError(true);
        setMessage("Kode yang sedang menunggu atau sudah habis tidak bisa dihapus.");
        return;
      }
      setMessageError(false);
      setMessage("Kode dihapus.");
      setReloadTick((t) => t + 1);
    } catch {
      setMessageError(true);
      setMessage("Koneksi bermasalah.");
    }
  };

  const importLabel =
    category === "gs"
      ? `Import Kode — Global Sender ${effectiveGsDays ? gsLabel(effectiveGsDays) : ""}`
      : "Import Kode Role";

  return (
    <div className="space-y-4">
      {confirmEl}
      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-ink">Stok Kode</h2>
            <p className="mt-0.5 text-[11px] leading-5 text-muted">
              Kode berlaku 7 hari sejak diimport ke web. Pembeli didahulukan mendapat kode yang paling cepat kedaluwarsa.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-full border border-line bg-surface-soft p-1">
            {(
              [
                { id: "role", label: "Role" },
                { id: "gs", label: "Global Sender" },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                onClick={() => selectCategory(c.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  category === c.id ? "bg-accent text-white shadow-pink" : "text-muted hover:text-ink"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <span className="rounded-full bg-[#dff7e6] px-3 py-1.5 text-[11px] font-bold text-[#146c37]">
            Tersedia {scopeSummary.AVAILABLE}
          </span>
          <span className="rounded-full bg-[#fff0d9] px-3 py-1.5 text-[11px] font-bold text-[#8a5a00]">
            Menunggu {scopeSummary.RESERVED}
          </span>
          <span className="rounded-full bg-[#eee6ec] px-3 py-1.5 text-[11px] font-bold text-[#6d5262]">
            Habis {scopeSummary.SOLD}
          </span>
          <span className="rounded-full bg-[#ffe3ea] px-3 py-1.5 text-[11px] font-bold text-[#8a2545]">
            Kedaluwarsa {scopeSummary.EXPIRED}
          </span>
        </div>
      </div>

      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-sm font-extrabold text-ink">{importLabel}</label>
          <span className="rounded-full bg-surface px-2.5 py-1 text-[10px] font-bold text-muted">
            {lines.length} kode terdeteksi
          </span>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          placeholder={
            category === "gs"
              ? "Tempel kode GLOBAL di sini, satu per baris...\nGLOBAL-XXXX-XXXX-XXXX"
              : "Tempel kode role di sini, satu per baris...\nPREMIUM-XXXX-XXXX-XXXX"
          }
          className="field mt-2 resize-y font-mono text-xs"
        />
        {preview ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            {Object.entries(preview.counts).map(([name, count]) => (
              <span key={name} className="rounded-full bg-[#e9f7ee] px-2.5 py-1 font-bold text-[#146c37]">
                {name}: {count}
              </span>
            ))}
            {preview.unknown > 0 ? (
              <span className="rounded-full bg-[#ffe3ef] px-2.5 py-1 font-bold text-[#8a2545]">
                Tidak dikenali: {preview.unknown}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] leading-5 text-muted">
            Duplikat dilewati, maksimal 2000 kode.{" "}
            {category === "role" ? "Prefix: PREMIUM, RESELLER, COADMIN, ADMIN, SUPER." : "Kode wajib berawalan GLOBAL-."}
          </p>
          <button
            onClick={importCodes}
            disabled={importing || lines.length === 0 || (category === "gs" && !selectedGsProduct)}
            className="btn-pink flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <Upload size={14} /> {importing ? "Mengimport..." : "Import Kode"}
          </button>
        </div>
        {message ? (
          <p
            className={`mt-2.5 rounded-xl px-3 py-2 text-xs font-semibold ${
              messageError ? "bg-[#ffe3ef] text-[#8a2545]" : "bg-[#e9f7ee] text-[#146c37]"
            }`}
          >
            {message}
          </p>
        ) : null}
      </div>

      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
            <KeyRound size={15} />
            Daftar Kode {activeProductName}
          </h3>
          <span className="text-[11px] text-muted">{total} kode</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQ(searchInput.trim());
            setPage(1);
          }}
          className="mt-3 flex items-center gap-2"
        >
          <div className="relative min-w-0 flex-1">
            <Search size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (!e.target.value.trim() && q) {
                  setQ("");
                  setPage(1);
                }
              }}
              placeholder="Cari kode spesifik..."
              className="field h-10 !py-0 !pl-10 text-xs"
              aria-label="Cari kode"
            />
          </div>
          <button type="submit" className="btn-pink h-10 shrink-0 px-5 text-xs">
            Cari
          </button>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="btn-soft flex h-10 shrink-0 items-center gap-1.5 px-4 text-xs"
            >
              <RotateCcw size={13} /> Reset
            </button>
          ) : null}
        </form>

        {category === "gs" && gsProducts.length > 0 ? (
          <div className="mt-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Durasi Global Sender</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {gsProducts.map((p) => {
                const active = p.days === effectiveGsDays;
                const avail = summary[p.id]?.AVAILABLE ?? 0;
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      setGsDaysSel(p.days);
                      setPage(1);
                    }}
                    className={filterChip(active)}
                  >
                    {gsLabel(p.days)}
                    <span className={`ml-1 text-[10px] font-semibold ${active ? "text-white/80" : "text-muted/80"}`}>
                      · {avail}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {category === "role" ? (
          <div className="mt-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Filter produk role</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                onClick={() => { setRoleProductId(""); setPage(1); }}
                className={filterChip(roleProductId === "")}
              >
                Semua
              </button>
              {roleProducts.map((p) => {
                const active = roleProductId === p.id;
                const avail = summary[p.id]?.AVAILABLE ?? 0;
                return (
                  <button
                    key={p.id}
                    onClick={() => { setRoleProductId(p.id); setPage(1); }}
                    className={filterChip(active)}
                  >
                    {p.name}
                    <span className={`ml-1 text-[10px] font-semibold ${active ? "text-white/80" : "text-muted/80"}`}>
                      · {avail}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Status kode</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((f) => (
              <button key={f} onClick={() => { setStatusFilter(f); setPage(1); }} className={filterChip(statusFilter === f)}>
                {f === "ALL" ? "Semua" : STATUS_LABEL[f]}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Urutkan kedaluwarsa</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {EXPIRY_SORTS.map((o) => (
              <button key={o.id} onClick={() => { setExpirySort(o.id); setPage(1); }} className={filterChip(expirySort === o.id)}>
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {loading && codes.length === 0 ? (
          <div className="mt-3 space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="skeleton h-16 rounded-2xl" />
            ))}
          </div>
        ) : codes.length === 0 ? (
          <p className="mt-3 rounded-xl bg-surface-soft px-3 py-6 text-center text-xs text-muted">
            {q ? `Tidak ada kode yang cocok dengan "${q}".` : "Tidak ada kode untuk pilihan ini."}
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {codes.map((c) => {
              const cd = expiryCountdown(c.expires_at);
              const copied = copiedId === c.id;
              return (
                <div
                  key={c.id}
                  className="flex items-start gap-2.5 rounded-2xl border border-line bg-surface-soft p-3 transition hover:border-accent"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="break-all rounded-lg bg-white/70 px-2 py-1 font-mono text-[11px] font-bold text-ink">
                        {c.code}
                      </code>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[c.status] ?? ""}`}
                      >
                        {STATUS_LABEL[c.status] ?? c.status}
                      </span>
                      <button
                        onClick={() => copyCode(c.code, c.id)}
                        aria-label={`Salin kode ${c.code}`}
                        title={copied ? "Tersalin!" : "Salin kode"}
                        className={`ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-full border transition ${
                          copied
                            ? "border-[#a8e2bd] bg-[#dff7e6] text-[#146c37]"
                            : "border-line bg-surface-soft text-muted hover:border-accent/60 hover:text-ink"
                        }`}
                      >
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] font-semibold text-ink">{c.product_name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} /> Kedaluwarsa {formatDate(c.expires_at)}
                      </span>
                      {c.status === "AVAILABLE" || c.status === "EXPIRED" ? (
                        <span
                          className={`rounded-full px-2 py-0.5 font-bold ${
                            c.status === "EXPIRED"
                              ? "bg-[#ffe3ea] text-[#8a2545]"
                              : cd.soon
                                ? "bg-[#fff0d9] text-[#8a5a00]"
                                : "bg-[#e9f7ee] text-[#146c37]"
                          }`}
                        >
                          {cd.text}
                        </span>
                      ) : null}
                      <span>Masuk {formatDate(c.created_at)}</span>
                    </div>
                  </div>
                  {(c.status === "AVAILABLE" || c.status === "EXPIRED") && (
                    <button
                      onClick={() => deleteCode(c)}
                      aria-label={`Hapus kode ${c.code}`}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#f0a9bd] bg-[#ffe9ef] text-[#8a2545] transition hover:bg-[#ffd6e2]"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <Pagination page={page} total={total} perPage={10} onChange={setPage} label="kode" />
      </div>
    </div>
  );
}
