"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { GalleryHorizontal, LayoutGrid, Minus, Plus, ShieldCheck, ShoppingBag, Sparkles, X, Zap } from "lucide-react";
import { rupiah, isEmail } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { EVENT_STORE, TOPIC_STORE } from "@/lib/realtime";

type Category = { id: string; name: string; slug: string; sort_order: number };
type Product = {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  price: number;
  badge_image: string | null;
  note: string | null;
  sort_order: number;
  stock: number;
};
type Settings = { store_name?: string; announcement?: string; qris_merchant_name?: string };

export default function HomePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<Settings>({});
  const [view, setView] = useState<"grid" | "swipe">("grid");
  const [selected, setSelected] = useState<Product | null>(null);
  const [qty, setQty] = useState(1);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/products", { cache: "no-store" });
      const json = await res.json();
      if (json.ok) {
        setCategories(json.categories ?? []);
        setProducts(json.products ?? []);
        setSettings(json.settings ?? {});
        // keep selected product stock fresh
        setSelected((prev) => (prev ? (json.products ?? []).find((p: Product) => p.id === prev.id) ?? null : null));
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    setEmail(localStorage.getItem("cyy_buyer_email") ?? "");
    if (localStorage.getItem("cyy_view") === "swipe") setView("swipe");
  }, [load]);

  const changeView = (v: "grid" | "swipe") => {
    setView(v);
    localStorage.setItem("cyy_view", v);
  };

  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb
      .channel(TOPIC_STORE)
      .on("broadcast", { event: EVENT_STORE }, () => load(true))
      .subscribe();
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, 30000);
    return () => {
      clearInterval(poll);
      sb.removeChannel(ch);
    };
  }, [load]);

  const sections = useMemo(
    () =>
      [...categories]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((c) => ({ ...c, items: products.filter((p) => p.category_id === c.id) }))
        .filter((s) => s.items.length > 0),
    [categories, products],
  );

  const openProduct = (p: Product) => {
    setSelected(p);
    setQty(1);
    setError("");
  };

  const closeModal = () => {
    if (submitting) return;
    setSelected(null);
    setError("");
  };

  const submitOrder = async () => {
    if (!selected || submitting) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!isEmail(cleanEmail)) {
      setError("Masukkan email yang valid untuk menerima invoice & kode.");
      return;
    }
    if (qty < 1 || qty > Math.min(20, selected.stock)) {
      setError("Jumlah tidak valid atau stok tidak cukup.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: selected.id, buyer_email: cleanEmail, qty }),
      });
      const json = await res.json();
      if (!json.ok) {
        const map: Record<string, string> = {
          EMAIL_INVALID: "Email tidak valid.",
          QTY_INVALID: "Jumlah tidak valid.",
          INSUFFICIENT_STOCK: "Stok habis atau tidak mencukupi.",
          PRODUCT_NOT_FOUND: "Produk tidak tersedia.",
        };
        setError(map[json.error] ?? "Gagal membuat pesanan. Coba lagi.");
        return;
      }
      localStorage.setItem("cyy_buyer_email", cleanEmail);
      router.push(`/order/${json.invoice_code}`);
    } catch {
      setError("Koneksi bermasalah. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderCard = (p: Product, idx: number, swipe: boolean) => {
    const out = p.stock <= 0;
    return (
      <motion.div
        key={p.id}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: Math.min(idx * 0.05, 0.3), duration: 0.35 }}
        className={`card lift flex flex-col p-2.5 ${swipe ? "w-[86%] max-w-[420px] shrink-0 snap-center sm:w-[360px]" : ""}`}
      >
        <div
          className={`relative overflow-hidden rounded-2xl border border-line bg-surface ${
            swipe ? "aspect-[4/3]" : "aspect-square"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={p.badge_image || "/assets/Jester Project.png"}
            alt={p.name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 hover:scale-105"
          />
          <span
            className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              out ? "bg-ink text-white" : "bg-surface-soft/95 text-accent"
            }`}
          >
            {out ? "Habis" : `Stok ${p.stock}`}
          </span>
        </div>
        <h3 className="mt-2.5 line-clamp-2 min-h-[2.4em] text-sm font-extrabold leading-tight text-ink">
          {p.name}
        </h3>
        <p className="mt-1 text-base font-extrabold text-accent">{rupiah(p.price)}</p>
        <button
          onClick={() => openProduct(p)}
          disabled={out}
          className="btn-pink mt-2.5 w-full py-2 text-xs"
        >
          {out ? "Stok Habis" : "Beli Sekarang"}
        </button>
      </motion.div>
    );
  };

  const storeName = settings.store_name || "Cyyrell Store";
  const maxQty = selected ? Math.max(1, Math.min(20, selected.stock)) : 1;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-6xl px-4 pb-24 pt-5 md:px-8">
      {/* Header */}
      <header className="reveal flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-2xl border border-line bg-surface-soft">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/Jester Project.png" alt="Jester Project" className="h-full w-full object-cover" />
          </span>
          <span className="leading-tight">
            <span className="block text-base font-extrabold tracking-tight text-ink">{storeName}</span>
            <span className="block text-[11px] font-medium text-muted">Kode Aktivasi Jester Project</span>
          </span>
        </Link>
        <nav className="flex items-center gap-2 text-xs font-semibold">
          <Link href="/lacak" className="btn-soft px-3.5 py-2">Lacak</Link>
        </nav>
      </header>

      {/* Hero */}
      <section className="reveal mt-5 overflow-hidden rounded-[28px] border border-line bg-surface shadow-pink" style={{ animationDelay: "60ms" }}>
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/banner.jpg" alt="Jester Project" className="h-44 w-full object-cover sm:h-60 md:h-72" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#4a2338cc] via-[#4a233855] to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 md:p-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-soft/90 px-3 py-1 text-[11px] font-bold text-accent">
              <Sparkles size={12} /> Verifikasi Cepat via QRIS
            </span>
            <h1 className="mt-2 max-w-xl text-2xl font-extrabold leading-tight text-white drop-shadow sm:text-3xl md:text-4xl">
              Upgrade Role & Global Sender <span className="text-[#f9cee7]">Jester Project</span>
            </h1>
            <p className="mt-1.5 max-w-lg text-xs leading-5 text-white/85 sm:text-sm">
              Pilih produk, bayar via QRIS, kirim bukti. Kode aktivasi langsung tampil di invoice setelah admin ACC.
            </p>
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <div className="reveal mt-4 grid grid-cols-3 gap-2.5 text-center" style={{ animationDelay: "120ms" }}>
        {[
          { icon: <Zap size={15} />, title: "Proses Cepat", sub: "ACC manual oleh admin" },
          { icon: <ShieldCheck size={15} />, title: "Kode Aman", sub: "Terkirim setelah lunas" },
          { icon: <ShoppingBag size={15} />, title: "Tanpa Akun", sub: "Cukup email & invoice" },
        ].map((t) => (
          <div key={t.title} className="card px-2 py-3">
            <span className="mx-auto grid h-8 w-8 place-items-center rounded-full bg-surface text-accent">{t.icon}</span>
            <p className="mt-1.5 text-[11px] font-bold text-ink sm:text-xs">{t.title}</p>
            <p className="text-[10px] text-muted">{t.sub}</p>
          </div>
        ))}
      </div>

      {settings.announcement ? (
        <div className="reveal mt-4 rounded-2xl border border-line bg-surface px-4 py-3 text-xs font-medium leading-5 text-ink" style={{ animationDelay: "150ms" }}>
          <span className="font-extrabold text-accent">Info: </span>
          {settings.announcement}
        </div>
      ) : null}

      {/* Products: satu baris per kategori (Role & Global Sender) */}
      <section className="mt-7">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-ink sm:text-xl">Pilih Produk</h2>
            <p className="text-xs text-muted">Harga jelas, stok real-time.</p>
          </div>
          <div
            role="group"
            aria-label="Mode tampilan produk"
            className="flex items-center gap-1 rounded-full border border-line bg-surface-soft p-1"
          >
            <button
              onClick={() => changeView("grid")}
              aria-label="Tampilan grid"
              aria-pressed={view === "grid"}
              className={`grid h-8 w-8 place-items-center rounded-full transition ${
                view === "grid" ? "bg-accent text-white shadow-pink" : "text-muted hover:text-ink"
              }`}
            >
              <LayoutGrid size={15} />
            </button>
            <button
              onClick={() => changeView("swipe")}
              aria-label="Tampilan geser"
              aria-pressed={view === "swipe"}
              className={`grid h-8 w-8 place-items-center rounded-full transition ${
                view === "swipe" ? "bg-accent text-white shadow-pink" : "text-muted hover:text-ink"
              }`}
            >
              <GalleryHorizontal size={15} />
            </button>
          </div>
        </div>

        {loading && categories.length === 0 ? (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="card overflow-hidden p-2.5">
                <div className="skeleton aspect-square w-full rounded-2xl" />
                <div className="skeleton mt-3 h-4 w-3/4" />
                <div className="skeleton mt-2 h-5 w-1/2" />
                <div className="skeleton mt-3 h-9 w-full rounded-full" />
              </div>
            ))}
          </div>
        ) : sections.length === 0 ? (
          <div className="card mt-4 p-8 text-center text-sm text-muted">Belum ada produk tersedia.</div>
        ) : (
          <div className="mt-5 space-y-7">
            {sections.map((sec) => (
              <div key={sec.id}>
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-extrabold text-ink sm:text-base">{sec.name}</h3>
                  <span className="text-[11px] font-semibold text-muted">{sec.items.length} produk</span>
                </div>
                {view === "grid" ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {sec.items.map((p, idx) => renderCard(p, idx, false))}
                  </div>
                ) : (
                  <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                    {sec.items.map((p, idx) => renderCard(p, idx, true))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Footer */}
      <footer className="mt-12 border-t border-line pt-5 text-center text-[11px] text-muted">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-semibold">
          <Link href="/lacak" className="hover:text-ink">Lacak Pesanan</Link>
          <Link href="/syarat-ketentuan" className="hover:text-ink">Syarat & Ketentuan</Link>
          <Link href="/kebijakan-privasi" className="hover:text-ink">Kebijakan Privasi</Link>
        </div>
        <p className="mt-2">© {new Date().getFullYear()} {storeName}. Semua komunikasi via Live Chat di situs ini.</p>
      </footer>

      {/* Product bottom sheet */}
      <AnimatePresence>
        {selected && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeModal}
              className="sheet-backdrop"
            />
            <motion.div
              initial={{ y: "100%", opacity: 0.6 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0.6 }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className="sheet-panel"
              role="dialog"
              aria-modal="true"
              aria-label={`Beli ${selected.name}`}
            >
              <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-border md:hidden" />
              <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-4">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selected.badge_image || "/assets/Jester Project.png"}
                    alt={selected.name}
                    className="h-16 w-16 rounded-2xl border border-line object-cover"
                  />
                  <div>
                    <h3 className="text-base font-extrabold leading-tight text-ink">{selected.name}</h3>
                    <p className="mt-0.5 text-sm font-extrabold text-accent">{rupiah(selected.price)}</p>
                    <p className="text-[11px] text-muted">Stok tersedia: {selected.stock}</p>
                  </div>
                </div>
                <button onClick={closeModal} aria-label="Tutup" className="text-muted hover:text-ink">
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-3.5 px-5 pb-6 pt-3">
                {selected.note ? (
                  <div className="rounded-2xl border border-[#f4b8da] bg-[#fff0f8] px-3.5 py-3 text-xs leading-5 text-ink">
                    <span className="font-extrabold text-accent">Catatan: </span>
                    {selected.note}
                  </div>
                ) : null}

                <div>
                  <label htmlFor="buyer-email" className="mb-1.5 block text-xs font-bold text-ink">
                    Email Pembeli
                  </label>
                  <input
                    id="buyer-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="nama@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="field"
                  />
                  <p className="mt-1 text-[11px] text-muted">Invoice & kode akan terhubung ke email ini.</p>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-line bg-surface-soft px-4 py-3">
                  <div>
                    <p className="text-xs font-bold text-ink">Jumlah</p>
                    <p className="text-[11px] text-muted">Maks. {maxQty} per pesanan</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      disabled={qty <= 1}
                      aria-label="Kurangi jumlah"
                      className="btn-soft grid h-9 w-9 place-items-center !p-0 disabled:opacity-50"
                    >
                      <Minus size={15} />
                    </button>
                    <span className="w-8 text-center text-sm font-extrabold text-ink">{qty}</span>
                    <button
                      onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                      disabled={qty >= maxQty}
                      aria-label="Tambah jumlah"
                      className="btn-soft grid h-9 w-9 place-items-center !p-0 disabled:opacity-50"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl bg-surface px-4 py-3">
                  <span className="text-xs font-bold text-ink">Subtotal</span>
                  <span className="text-lg font-extrabold text-ink">{rupiah(selected.price * qty)}</span>
                </div>

                {error ? (
                  <p className="rounded-xl border border-[#e68bbe] bg-[#ffe3ef] px-3 py-2 text-xs font-semibold text-[#8a2545]">
                    {error}
                  </p>
                ) : null}

                <button
                  onClick={submitOrder}
                  disabled={submitting || selected.stock <= 0}
                  className="btn-pink flex w-full items-center justify-center gap-2 py-3 text-sm"
                >
                  {submitting ? "Membuat Invoice..." : "Lanjut ke Pembayaran QRIS"}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </main>
  );
}
