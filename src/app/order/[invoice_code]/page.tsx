"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ImageUp,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  Wallet,
  XCircle,
} from "lucide-react";
import { rupiah, formatDate, STATUS_LABEL } from "@/lib/format";
import HeartOutlineLoader from "@/components/HeartOutlineLoader";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { EVENT_ORDER, topicOrder } from "@/lib/realtime";
import { fireNotification, playChime } from "@/lib/notify";
import { compressImage } from "@/lib/image";

type OrderData = {
  invoice_code: string;
  buyer_email: string;
  qty: number;
  base_amount: number;
  unique_code: number;
  total_amount: number;
  status: "PENDING" | "WAITING_VERIFICATION" | "PAID" | "REJECTED" | "EXPIRED" | "CANCELED";
  payment_method?: string;
  admin_note: string | null;
  has_proof: boolean;
  proof_preview_url?: string | null;
  paid_at: string | null;
  expires_at: string;
  created_at: string;
};
type ProductInfo = { name: string; price: number; badge_image: string | null; note: string | null };
type SettingsInfo = {
  qris_image_url?: string;
  qris_merchant_name?: string;
  store_name?: string;
  payment_method?: string;
  dana_number?: string;
  dana_holder_name?: string;
};
type OrderItem = {
  product_id: string;
  name: string;
  price: number;
  qty: number;
  image: string | null;
};
type OrderResponse = {
  ok: boolean;
  order: OrderData;
  product: ProductInfo | null;
  items?: OrderItem[];
  settings: SettingsInfo;
  codes?: string[];
};

const STATUS_STYLE: Record<string, string> = {
  PENDING: "bg-[#fff0d9] text-[#8a5a00] border-[#f4d29a]",
  WAITING_VERIFICATION: "bg-[#e6eeff] text-[#2b4c8c] border-[#b9ccf5]",
  PAID: "bg-[#dff7e6] text-[#146c37] border-[#a8e2bd]",
  REJECTED: "bg-[#ffe3ea] text-[#8a2545] border-[#f0a9bd]",
  EXPIRED: "bg-[#eee6ec] text-[#6d5262] border-[#d8c3d0]",
  CANCELED: "bg-[#eee6ec] text-[#6d5262] border-[#d8c3d0]",
};

function useCountdown(target: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!target) return { expired: true, text: "-" };
  const diff = new Date(target).getTime() - now;
  if (diff <= 0) return { expired: true, text: "00:00:00" };
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  return {
    expired: false,
    text: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`,
  };
}

function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
  } catch {
    // fallthrough
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

export default function OrderPage() {
  const params = useParams<{ invoice_code: string }>();
  const invoice = useMemo(() => decodeURIComponent(String(params?.invoice_code ?? "")).toUpperCase(), [params]);
  const [data, setData] = useState<OrderResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [copied, setCopied] = useState<string>("");
  const [copiedAll, setCopiedAll] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const prevStatusRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const countdown = useCountdown(data?.order.expires_at);

  const load = useCallback(
    async (silent = false) => {
      if (!invoice) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(invoice)}`, { cache: "no-store" });
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        const json = (await res.json()) as OrderResponse;
        if (!json.ok) return;
        setData(json);
        setNotFound(false);
        localStorage.setItem("cyy_buyer_email", json.order.buyer_email);
        localStorage.setItem("cyy_invoice", json.order.invoice_code);

        const prev = prevStatusRef.current;
        const next = json.order.status;
        if (prev && prev !== next) {
          if (next === "PAID") {
            playChime("user");
            fireNotification(
              "Pembayaran Lunas — Kode Siap!",
              `Invoice ${json.order.invoice_code} sudah di-ACC. Buka halaman pesanan untuk melihat kode.`,
              `/order/${json.order.invoice_code}`,
              "cyy-order",
            );
          } else if (next === "REJECTED") {
            playChime("user");
            fireNotification(
              "Bukti Pembayaran Ditolak",
              json.order.admin_note || "Cek alasan penolakan di halaman invoice lalu kirim ulang bukti.",
              `/order/${json.order.invoice_code}`,
              "cyy-order",
            );
          }
        }
        prevStatusRef.current = next;
      } catch {
        // ignore transient errors
      } finally {
        setLoading(false);
      }
    },
    [invoice],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Realtime + polling fallback
  useEffect(() => {
    if (!invoice) return;
    const sb = supabaseBrowser();
    const ch = sb
      .channel(topicOrder(invoice))
      .on("broadcast", { event: EVENT_ORDER }, () => load(true))
      .subscribe();
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, 8000);
    return () => {
      clearInterval(poll);
      sb.removeChannel(ch);
    };
  }, [invoice, load]);

  // Clean up local preview
  useEffect(() => {
    return () => {
      if (previewUrl?.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const pickFile = async (f: File | null) => {
    setUploadError("");
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) {
      setUploadError("Format harus PNG, JPG, atau WEBP.");
      return;
    }
    if (f.size > 20 * 1024 * 1024) {
      setUploadError("Ukuran gambar terlalu besar (maksimal 20MB).");
      return;
    }
    setCompressing(true);
    try {
      const optimized = await compressImage(f, { maxDim: 1600, maxBytes: 800 * 1024 });
      if (optimized.size > 3 * 1024 * 1024) {
        setUploadError("Gambar masih terlalu besar setelah dikompres. Coba gambar lain.");
        return;
      }
      setFile(optimized);
      if (previewUrl?.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(optimized));
    } catch {
      setUploadError("Gagal memproses gambar. Coba pilih ulang.");
    } finally {
      setCompressing(false);
    }
  };

  const submitProof = async () => {
    if (!file || uploading || compressing || !data) return;
    setUploading(true);
    setUploadError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/orders/${encodeURIComponent(data.order.invoice_code)}/proof`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!json.ok) {
        const map: Record<string, string> = {
          FILE_REQUIRED: "Pilih file bukti pembayaran terlebih dahulu.",
          MIME_NOT_ALLOWED: "Format harus PNG, JPG, atau WEBP.",
          FILE_TOO_LARGE: "Ukuran maksimal 3MB.",
          STATUS_LOCKED: "Status pesanan tidak bisa menerima bukti baru.",
          ORDER_EXPIRED: "Batas waktu pembayaran sudah lewat. Buat pesanan baru.",
        };
        setUploadError(map[json.error] ?? "Upload gagal. Coba lagi.");
        return;
      }
      setFile(null);
      if (previewUrl?.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      await load(true);
    } catch {
      setUploadError("Koneksi bermasalah saat upload. Coba lagi.");
    } finally {
      setUploading(false);
    }
  };

  const cancelOrder = async () => {
    if (!data || canceling) return;
    setCanceling(true);
    setCancelError("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(data.order.invoice_code)}/cancel`,
        { method: "POST" },
      );
      const json = await res.json();
      if (!json.ok) {
        const map: Record<string, string> = {
          ALREADY_PAID: "Pesanan sudah dibayar, tidak bisa dibatalkan.",
          WAITING_VERIFICATION: "Bukti sudah dikirim dan sedang diverifikasi. Tidak bisa dibatalkan.",
          ORDER_EXPIRED: "Pesanan sudah kedaluwarsa.",
          STATUS_LOCKED: "Status pesanan tidak bisa dibatalkan.",
        };
        setCancelError(map[json.error] ?? "Gagal membatalkan pesanan. Coba lagi.");
        setConfirmCancel(false);
        return;
      }
      setConfirmCancel(false);
      await load(true);
    } catch {
      setCancelError("Koneksi bermasalah. Coba lagi.");
    } finally {
      setCanceling(false);
    }
  };

  const copy = async (text: string, key: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? "" : c)), 1600);
    }
  };

  const copyAll = async () => {
    if (!data?.codes?.length) return;
    const ok = await copyText(data.codes.join("\n"));
    if (ok) {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    }
  };

  const openChat = () => {
    window.dispatchEvent(
      new CustomEvent("cyy-open-chat", {
        detail: { invoice_code: invoice, buyer_email: data?.order.buyer_email },
      }),
    );
  };

  if (loading && !data) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col items-center justify-center px-4">
        <HeartOutlineLoader size={80} />
        <p className="mt-3 text-sm font-semibold text-muted">Memuat invoice...</p>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="mx-auto grid min-h-dvh w-full max-w-md place-items-center px-4">
        <div className="card w-full p-7 text-center">
          <p className="text-lg font-extrabold text-ink">Invoice tidak ditemukan</p>
          <p className="mt-1.5 text-sm text-muted">Periksa kembali kode invoice kamu, atau lacak lewat email.</p>
          <div className="mt-4 flex justify-center gap-2">
            <Link href="/lacak" className="btn-pink px-5 py-2 text-sm">Lacak Pesanan</Link>
            <Link href="/" className="btn-soft px-5 py-2 text-sm">Kembali ke Toko</Link>
          </div>
        </div>
      </main>
    );
  }

  if (!data) return null;

  const { order, product, settings, codes } = data;
  const items = data.items ?? [];
  const storeName = settings.store_name || "Cyyrell Store";
  const payMethod = String(order.payment_method || settings.payment_method || "dana") === "qris" ? "qris" : "dana";
  const danaNumber = settings.dana_number || "085640430654";
  const isPaid = order.status === "PAID";
  const isCanceled = order.status === "CANCELED";
  const isExpired =
    order.status === "EXPIRED" || (countdown.expired && order.status === "PENDING");
  const canUpload = !isPaid && !isExpired && !isCanceled;
  const canCancel = order.status === "PENDING" && !isExpired && !countdown.expired;
  const showCountdown = !isPaid && !isExpired && (order.status === "PENDING" || order.status === "REJECTED");
  const shownProof = previewUrl || order.proof_preview_url || null;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-4 pb-28 pt-5">
      <header className="flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center overflow-hidden rounded-xl border border-line bg-surface-soft">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/icon-192.png" alt="Cyyrell Store" className="h-full w-full object-cover" />
          </span>
          <span className="text-sm font-extrabold text-ink">{storeName}</span>
        </Link>
        <Link href="/lacak" className="btn-soft px-3.5 py-1.5 text-xs">Lacak Pesanan</Link>
      </header>

      {/* Invoice summary */}
      <section className="card reveal mt-5 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Kode Invoice</p>
            <div className="mt-0.5 flex items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight text-ink">{order.invoice_code}</h1>
              <button
                onClick={() => copy(order.invoice_code, "invoice")}
                aria-label="Salin kode invoice"
                className="btn-soft grid h-7 w-7 place-items-center !p-0"
              >
                {copied === "invoice" ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-muted">Dibuat {formatDate(order.created_at)}</p>
          </div>
          <span className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold ${STATUS_STYLE[order.status] ?? STATUS_STYLE.PENDING}`}>
            {STATUS_LABEL[order.status] ?? order.status}
          </span>
        </div>

        <div className="mt-4 space-y-2">
          {(items.length > 0
            ? items
            : [
                {
                  product_id: "p",
                  name: product?.name ?? "Produk",
                  price: order.base_amount / Math.max(order.qty, 1),
                  qty: order.qty,
                  image: product?.badge_image ?? null,
                },
              ]
          ).map((it) => (
            <div
              key={`${it.product_id}-${it.price}`}
              className="flex items-center gap-3 rounded-2xl border border-line bg-surface-soft p-3"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={it.image || product?.badge_image || "/assets/icon-192.png"}
                alt={it.name}
                className="h-12 w-12 shrink-0 rounded-xl border border-line bg-surface object-contain p-0.5"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-extrabold text-ink">{it.name}</p>
                <p className="text-xs text-muted">
                  {it.qty} × {rupiah(it.price)}
                </p>
              </div>
              <p className="shrink-0 text-sm font-extrabold text-ink">{rupiah(it.price * it.qty)}</p>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between rounded-2xl bg-surface px-4 py-3">
          <div className="min-w-0">
            <p className="text-[11px] text-muted">Email Pembeli</p>
            <p className="truncate text-[11px] font-semibold text-ink">{order.buyer_email}</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-muted">Total</p>
            <p className="text-base font-extrabold text-accent">{rupiah(order.total_amount)}</p>
          </div>
        </div>

        {showCountdown && (
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-surface px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <Clock size={14} /> Batas pembayaran
            </span>
            <span className="font-mono text-sm font-extrabold text-ink">{countdown.text}</span>
          </div>
        )}
        {order.status === "WAITING_VERIFICATION" && (
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-surface px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <Clock size={14} /> Menunggu verifikasi admin
            </span>
            <span className="text-[11px] font-bold text-muted">Bukti sudah terkirim</span>
          </div>
        )}
      </section>

      {/* PAID: codes revealed */}
      {isPaid && (
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 280, damping: 26 }}
          className="card mt-4 border-[#a8e2bd] bg-[#f3fbf5] p-5"
        >
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-[#dff7e6] text-[#146c37]">
              <CheckCircle2 size={20} />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-[#146c37]">Pembayaran Terverifikasi!</h2>
              <p className="text-xs text-[#2c7a4b]">Kode aktivasi kamu sudah siap di bawah ini.</p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            {(codes ?? []).map((code, i) => (
              <div
                key={`${code}-${i}`}
                className="flex items-center gap-2 rounded-2xl border border-[#a8e2bd] bg-white/80 px-3.5 py-3"
              >
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#dff7e6] text-[11px] font-bold text-[#146c37]">
                  {i + 1}
                </span>
                <code className="min-w-0 flex-1 break-all font-mono text-[13px] font-bold text-ink">{code}</code>
                <button
                  onClick={() => copy(code, `code-${i}`)}
                  className="btn-soft shrink-0 px-3 py-1.5 text-[11px]"
                >
                  {copied === `code-${i}` ? "Tersalin!" : "Salin"}
                </button>
              </div>
            ))}
            {(codes ?? []).length === 0 && (
              <p className="rounded-xl bg-white/70 px-3 py-2 text-xs text-[#2c7a4b]">
                Kode sedang disiapkan. Muat ulang halaman ini sebentar lagi.
              </p>
            )}
          </div>

          {(codes ?? []).length > 0 && (
            <button onClick={copyAll} className="btn-pink mt-3 flex w-full items-center justify-center gap-2 py-2.5 text-sm">
              {copiedAll ? <Check size={16} /> : <Copy size={16} />}
              {copiedAll ? "Semua Kode Tersalin!" : "Salin Semua Kode"}
            </button>
          )}

          {product?.note ? (
            <p className="mt-3 rounded-2xl border border-[#a8e2bd] bg-white/70 px-3.5 py-2.5 text-[11px] leading-5 text-[#2c7a4b]">
              {product.note}
            </p>
          ) : null}
          <p className="mt-3 text-[11px] text-[#2c7a4b]">
            Pembayaran dikonfirmasi {formatDate(order.paid_at)}. Simpan kode ini baik-baik.
          </p>
        </motion.section>
      )}

      {/* REJECTED reason */}
      {order.status === "REJECTED" && !isExpired && (
        <section className="mt-4 rounded-2xl border border-[#f0a9bd] bg-[#ffe9ef] p-4">
          <div className="flex items-start gap-2.5">
            <XCircle size={18} className="mt-0.5 shrink-0 text-[#8a2545]" />
            <div>
              <p className="text-sm font-extrabold text-[#8a2545]">Bukti Pembayaran Ditolak</p>
              <p className="mt-1 text-xs leading-5 text-[#7a2b45]">
                {order.admin_note || "Bukti tidak valid atau nominal tidak sesuai."}
              </p>
              <p className="mt-1.5 text-[11px] text-[#7a2b45]">Silakan unggah ulang bukti pembayaran yang benar di bawah.</p>
            </div>
          </div>
        </section>
      )}

      {/* CANCELED */}
      {isCanceled && (
        <section className="card mt-4 p-5 text-center">
          <p className="text-base font-extrabold text-ink">Pesanan Dibatalkan</p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Kamu membatalkan pesanan ini. Kode yang sempat ditahan sudah dilepas untuk pembeli lain.
          </p>
          <Link href="/" className="btn-pink mt-4 inline-block px-6 py-2.5 text-sm">
            Belanja Lagi
          </Link>
        </section>
      )}

      {/* EXPIRED */}
      {isExpired && (
        <section className="card mt-4 p-5 text-center">
          <p className="text-base font-extrabold text-ink">Pesanan Kedaluwarsa</p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Batas waktu pembayaran sudah lewat. Silakan buat pesanan baru untuk mendapatkan invoice baru.
          </p>
          <Link href="/" className="btn-pink mt-4 inline-block px-6 py-2.5 text-sm">Buat Pesanan Baru</Link>
        </section>
      )}

      {/* Payment & proof upload */}
      {!isPaid && !isExpired && !isCanceled && (
        <>
          {canCancel ? (
            <section className="card mt-4 p-4">
              {!confirmCancel ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-ink">Berubah pikiran?</p>
                    <p className="text-[11px] leading-5 text-muted">
                      Batalkan pesanan ini sebelum membayar. Kode yang ditahan akan dilepas.
                    </p>
                  </div>
                  <button
                    onClick={() => setConfirmCancel(true)}
                    className="btn-soft shrink-0 px-4 py-2 text-[11px] text-[#8a2545]"
                  >
                    Batalkan Pesanan
                  </button>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-extrabold text-ink">Yakin batalkan pesanan ini?</p>
                  <p className="mt-1 text-[11px] leading-5 text-muted">
                    Invoice {order.invoice_code} akan ditutup dan tidak bisa dipakai lagi.
                  </p>
                  {cancelError ? (
                    <p className="mt-2 rounded-xl border border-[#e68bbe] bg-[#ffe3ef] px-3 py-2 text-[11px] font-semibold text-[#8a2545]">
                      {cancelError}
                    </p>
                  ) : null}
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      onClick={() => setConfirmCancel(false)}
                      disabled={canceling}
                      className="btn-soft flex-1 py-2 text-xs disabled:opacity-50"
                    >
                      Jangan, lanjut bayar
                    </button>
                    <button
                      onClick={cancelOrder}
                      disabled={canceling}
                      className="btn-pink flex-1 py-2 text-xs disabled:opacity-50"
                    >
                      {canceling ? "Membatalkan..." : "Ya, Batalkan"}
                    </button>
                  </div>
                </div>
              )}
            </section>
          ) : null}

          <section className="card reveal mt-4 p-5" style={{ animationDelay: "80ms" }}>
            {payMethod === "dana" ? (
              <>
                <div className="flex items-center gap-2.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#e8f4ff] text-[#118eea]">
                    <Wallet size={19} />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-ink">Pembayaran Transfer Dana</h2>
                    <p className="text-[11px] text-muted">
                      Transfer ke nomor DANA di bawah, lalu unggah bukti pembayaran.
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[#b9dcf7] bg-[#f2f9ff] px-4 py-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#3b78a8]">Nomor DANA</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="font-mono text-xl font-extrabold tracking-wide text-ink sm:text-2xl">{danaNumber}</p>
                      <button
                        onClick={() => copy(danaNumber, "dana")}
                        className="btn-soft flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[11px]"
                      >
                        {copied === "dana" ? <Check size={13} /> : <Copy size={13} />}
                        {copied === "dana" ? "Tersalin" : "Salin"}
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-[#3b78a8]">
                      {settings.dana_holder_name
                        ? `Atas nama: ${settings.dana_holder_name}`
                        : "Transfer ke akun DANA di atas."}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-surface px-4 py-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Total Bayar (tepat)</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-2xl font-extrabold text-ink">{rupiah(order.total_amount)}</p>
                      <button
                        onClick={() => copy(String(order.total_amount), "nominal")}
                        className="btn-soft flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[11px]"
                      >
                        {copied === "nominal" ? <Check size={13} /> : <Copy size={13} />}
                        {copied === "nominal" ? "Tersalin" : "Salin Nominal"}
                      </button>
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] leading-5 text-muted">
                  Transfer tepat sesuai nominal agar admin mudah mencocokkan pembayaran, lalu unggah screenshot bukti transfer di bawah.
                </p>
              </>
            ) : (
              <>
                <h2 className="text-base font-extrabold text-ink">Pembayaran QRIS</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Scan QRIS di bawah, transfer tepat sesuai nominal, lalu unggah bukti pembayaran.
                </p>

                <div className="mt-4 grid gap-4 sm:grid-cols-[200px_1fr] sm:items-center">
                  <div className="mx-auto w-full max-w-[220px] overflow-hidden rounded-2xl border border-line bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={settings.qris_image_url || "/assets/qris.png"}
                      alt="QRIS Pembayaran"
                      className="aspect-square w-full rounded-xl object-contain"
                    />
                  </div>
                  <div className="space-y-2.5">
                    <div className="rounded-2xl border border-line bg-surface-soft px-4 py-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Merchant</p>
                      <p className="text-sm font-extrabold text-ink">{settings.qris_merchant_name || storeName}</p>
                    </div>
                    <div className="rounded-2xl bg-surface px-4 py-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Total Bayar (tepat)</p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="text-2xl font-extrabold text-ink">{rupiah(order.total_amount)}</p>
                        <button
                          onClick={() => copy(String(order.total_amount), "nominal")}
                          className="btn-soft flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[11px]"
                        >
                          {copied === "nominal" ? <Check size={13} /> : <Copy size={13} />}
                          {copied === "nominal" ? "Tersalin" : "Salin Nominal"}
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] leading-5 text-muted">
                        Transfer sesuai nominal agar admin mudah mencocokkan pembayaran.
                      </p>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>

          <section className="card reveal mt-4 p-5" style={{ animationDelay: "140ms" }}>
            <div className="flex items-center gap-2">
              <ImageUp size={18} className="text-accent" />
              <h2 className="text-base font-extrabold text-ink">
                {order.status === "REJECTED" ? "Kirim Ulang Bukti Pembayaran" : order.has_proof ? "Ganti Bukti Pembayaran" : "Unggah Bukti Pembayaran"}
              </h2>
            </div>
            <p className="mt-1 text-xs leading-5 text-muted">
              Format PNG, JPG, atau WEBP. Maksimal 3MB. Pastikan nominal & waktu transfer terlihat jelas.
            </p>

            {order.status === "WAITING_VERIFICATION" && !file ? (
              <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-[#b9ccf5] bg-[#eef3ff] px-3.5 py-3">
                <ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#2b4c8c]" />
                <div>
                  <p className="text-xs font-extrabold text-[#2b4c8c]">Bukti sedang diverifikasi admin</p>
                  <p className="mt-0.5 text-[11px] leading-5 text-[#4263a3]">
                    Halaman ini akan otomatis menampilkan kode begitu pembayaran di-ACC.
                  </p>
                </div>
              </div>
            ) : null}

            {shownProof ? (
              <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-surface-soft p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shownProof} alt="Pratinjau bukti pembayaran" className="mx-auto max-h-72 rounded-xl object-contain" />
                {file ? (
                  <p className="mt-2 text-center text-[11px] text-muted">
                    Pratinjau file baru: {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB, sudah dikompres)
                  </p>
                ) : null}
              </div>
            ) : null}

            {canUpload && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] ?? null;
                    e.currentTarget.value = "";
                    void pickFile(picked);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={compressing || uploading}
                  className="mt-3 flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[#f4b8da] bg-surface-soft px-4 py-5 text-center transition hover:bg-surface disabled:opacity-70"
                >
                  <UploadCloud size={22} className="text-accent" />
                  <span className="text-xs font-bold text-ink">
                    {compressing ? "Mengompres Gambar..." : file ? "Ganti File" : "Pilih Gambar Bukti Transfer"}
                  </span>
                  <span className="text-[11px] text-muted">
                    {compressing
                      ? "Mohon tunggu, gambar sedang dikecilkan otomatis"
                      : file
                        ? file.name
                        : "Ketuk untuk memilih dari galeri / file (otomatis dikompres)"}
                  </span>
                </button>

                {uploadError ? (
                  <p className="mt-2.5 rounded-xl border border-[#e68bbe] bg-[#ffe3ef] px-3 py-2 text-xs font-semibold text-[#8a2545]">
                    {uploadError}
                  </p>
                ) : null}

                <button
                  onClick={submitProof}
                  disabled={!file || uploading || compressing}
                  className="btn-pink mt-3 flex w-full items-center justify-center gap-2 py-3 text-sm"
                >
                  {uploading ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" /> Mengunggah...
                    </>
                  ) : compressing ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" /> Mengompres Gambar...
                    </>
                  ) : order.status === "REJECTED" ? (
                    "Kirim Ulang Bukti"
                  ) : (
                    "Kirim Bukti Pembayaran"
                  )}
                </button>
              </>
            )}
          </section>
        </>
      )}

      {/* Help / chat */}
      <section className="card mt-4 flex items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm font-extrabold text-ink">Butuh bantuan?</p>
          <p className="text-[11px] text-muted">Chat admin langsung dari sini, kode invoice otomatis terlampir.</p>
        </div>
        <button onClick={openChat} className="btn-pink flex shrink-0 items-center gap-1.5 px-4 py-2 text-xs">
          <MessageCircle size={14} /> Chat Admin
        </button>
      </section>

      <p className="mt-5 text-center text-[11px] text-muted">
        Simpan kode invoice <span className="font-bold text-ink">{order.invoice_code}</span> untuk melacak pesanan.
      </p>
    </main>
  );
}
