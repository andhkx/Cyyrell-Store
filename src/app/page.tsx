"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  BadgeCheck,
  Check,
  GalleryHorizontal,
  Headphones,
  LayoutGrid,
  Lock,
  Minus,
  Plus,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { rupiah, isEmail } from "@/lib/format";
import { SITE_URL, TURNSTILE_SITE_KEY } from "@/lib/site";
import TurnstileWidget from "@/components/TurnstileWidget";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { EVENT_STORE, TOPIC_STORE } from "@/lib/realtime";
import InstallAppButton from "@/components/InstallAppButton";
import {
  addToCart,
  cartCount,
  cartSubtotal,
  clearCart,
  onCartChange,
  readCart,
  removeFromCart,
  setCartQty,
  type CartLine,
} from "@/lib/cart";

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
type Settings = {
  store_name?: string;
  announcement?: string;
  qris_merchant_name?: string;
  payment_method?: string;
  dana_number?: string;
  dana_holder_name?: string;
};
type Variant = Product & { days: number | null };
type DisplayItem = {
  key: string;
  title: string;
  image: string;
  note: string | null;
  variants: Variant[];
  isGroup: boolean;
  minPrice: number;
  maxPrice: number;
  stock: number;
  durationCount: number;
};
type Section = Category & { display: DisplayItem[] };

function parseDays(p: Pick<Product, "name" | "slug">): number | null {
  const mSlug = p.slug.toLowerCase().match(/^gs-(\d+)h$/);
  if (mSlug) return Number(mSlug[1]);
  const mName = p.name.match(/(\d+)\s*(?:h|hari)\b/i);
  return mName ? Number(mName[1]) : null;
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Baris geser: kartu aktif selalu di tengah, kartu lain mengecil. */
function SwipeRow({ children }: { children: React.ReactNode[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const center = el.scrollLeft + el.clientWidth / 2;
    let best = 0;
    let bestDist = Infinity;
    Array.from(el.children).forEach((node, i) => {
      const c = node as HTMLElement;
      const cx = c.offsetLeft + c.offsetWidth / 2;
      const d = Math.abs(cx - center);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    setActive(best);
  }, []);

  useEffect(() => {
    update();
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", update);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", update);
      ro?.disconnect();
    };
  }, [update]);

  const focusIndex = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const c = el.children[i] as HTMLElement | undefined;
    if (!c) return;
    el.scrollTo({
      left: c.offsetLeft - (el.clientWidth - c.offsetWidth) / 2,
      behavior: "smooth",
    });
  };

  return (
    <div ref={ref} className="swipe-row" aria-label="Daftar produk geser">
      {children.map((child, i) => (
        <div
          key={i}
          className="swipe-card cursor-pointer"
          onClickCapture={(e) => {
            if (i !== active) {
              e.preventDefault();
              e.stopPropagation();
              focusIndex(i);
            }
          }}
          style={{
            transform: i === active ? "scale(1)" : "scale(0.86)",
            opacity: i === active ? 1 : 0.72,
            transition: "transform .35s cubic-bezier(.2,.8,.2,1), opacity .3s ease",
            transformOrigin: "center",
          }}
        >
          {child}
        </div>
      ))}
    </div>
  );
}

const TURNSTILE_ENABLED = !!TURNSTILE_SITE_KEY;

export default function HomePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<Settings>({});
  const [view, setView] = useState<"grid" | "swipe">("grid");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // "buy" = langsung buat invoice (pakai Cloudflare), "cart" = cuma tambah ke keranjang.
  const [sheetMode, setSheetMode] = useState<"buy" | "cart">("buy");
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [qty, setQty] = useState(1);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [addedId, setAddedId] = useState("");

  useEffect(() => {
    setCart(readCart());
    return onCartChange(() => setCart(readCart()));
  }, []);

  useEffect(() => {
    if (!cartOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !cartBusy) setCartOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cartOpen, cartBusy]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/products");
      const json = await res.json();
      if (json.ok) {
        setCategories(json.categories ?? []);
        setProducts(json.products ?? []);
        setSettings(json.settings ?? {});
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
    }, 45000);
    return () => {
      clearInterval(poll);
      sb.removeChannel(ch);
    };
  }, [load]);

  const sections: Section[] = useMemo(() => {
    const sortedCats = [...categories].sort((a, b) => a.sort_order - b.sort_order);
    const out: Section[] = [];
    for (const cat of sortedCats) {
      const items = products
        .filter((p) => p.category_id === cat.id)
        .sort((a, b) => a.sort_order - b.sort_order || a.price - b.price);
      if (items.length === 0) continue;
      const isGs =
        cat.slug.toLowerCase() === "lainnya" ||
        /global\s*sender/i.test(cat.name) ||
        items.every((p) => /^gs-\d+h$/i.test(p.slug));

      if (isGs) {
        const variants: Variant[] = items
          .map((p) => ({ ...p, days: parseDays(p) }))
          .sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999) || a.price - b.price);
        const inStock = variants.filter((v) => v.stock > 0);
        const pricePool = inStock.length > 0 ? inStock : variants;
        const prices = pricePool.map((v) => v.price);
        const first = variants[0];
        out.push({
          ...cat,
          display: [
            {
              key: `cat-${cat.id}`,
              title: "Global Sender",
              image: first.badge_image || "/assets/global-sender.png",
              note: first.note,
              variants,
              isGroup: true,
              minPrice: Math.min(...prices),
              maxPrice: Math.max(...prices),
              stock: variants.reduce((sum, v) => sum + v.stock, 0),
              durationCount: inStock.length,
            },
          ],
        });
        continue;
      }

      out.push({
        ...cat,
        display: items.map((p) => ({
          key: `p-${p.id}`,
          title: p.name,
          image: p.badge_image || "/assets/icon-192.png",
          note: p.note,
          variants: [{ ...p, days: null }],
          isGroup: false,
          minPrice: p.price,
          maxPrice: p.price,
          stock: p.stock,
          durationCount: 0,
        })),
      });
    }
    return out;
  }, [categories, products]);

  const allDisplay = useMemo(() => sections.flatMap((s) => s.display), [sections]);

  /** Angka "Terjual" default deterministik 5–20: makin murah makin banyak terjual. */
  const soldMap = useMemo(() => {
    const sorted = [...allDisplay].sort(
      (a, b) => a.minPrice - b.minPrice || a.key.localeCompare(b.key),
    );
    const map: Record<string, number> = {};
    let prev = 21;
    sorted.forEach((item, i) => {
      const base = sorted.length <= 1 ? 20 : 20 - (i * 15) / (sorted.length - 1);
      let value = i === 0 ? 20 : Math.round(base + (hashString(item.key) % 3));
      value = Math.min(prev, Math.max(5, Math.min(20, value)));
      map[item.key] = value;
      prev = value;
    });
    return map;
  }, [allDisplay]);

  const selectedItem = useMemo(
    () => allDisplay.find((d) => d.key === selectedKey) ?? null,
    [allDisplay, selectedKey],
  );
  const availableVariants = useMemo(
    () => (selectedItem ? selectedItem.variants.filter((v) => v.stock > 0) : []),
    [selectedItem],
  );
  const selectedVariant = useMemo(() => {
    if (!selectedItem) return null;
    return (
      availableVariants.find((v) => v.id === selectedVariantId) ??
      availableVariants[0] ??
      null
    );
  }, [selectedItem, availableVariants, selectedVariantId]);

  const openItem = (item: DisplayItem, mode: "buy" | "cart" = "buy") => {
    if (item.stock <= 0) return;
    setSheetMode(mode);
    setSelectedKey(item.key);
    const first = item.variants.find((v) => v.stock > 0) ?? item.variants[0];
    setSelectedVariantId(first?.id ?? "");
    setQty(1);
    setError("");
  };

  const closeModal = () => {
    if (submitting) return;
    setSelectedKey(null);
    setError("");
  };

  const submitOrder = async () => {
    if (!selectedItem || !selectedVariant || submitting) return;
    if (selectedVariant.stock <= 0) {
      setError("Stok habis. Pilih durasi lain.");
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!isEmail(cleanEmail)) {
      setError("Masukkan email yang valid untuk menerima invoice & kode.");
      return;
    }
    if (qty < 1 || qty > Math.min(20, selectedVariant.stock)) {
      setError("Jumlah tidak valid atau stok tidak cukup.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: selectedVariant.id,
          buyer_email: cleanEmail,
          qty,
          turnstileToken,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        const map: Record<string, string> = {
          EMAIL_INVALID: "Email tidak valid.",
          QTY_INVALID: "Jumlah tidak valid.",
          INSUFFICIENT_STOCK: "Stok habis atau tidak mencukupi.",
          PRODUCT_NOT_FOUND: "Produk tidak tersedia.",
          TURNSTILE_FAILED: "Verifikasi keamanan gagal atau kedaluwarsa. Selesaikan verifikasi lalu coba lagi.",
          TOO_MANY_REQUESTS: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
        };
        setError(map[json.error] ?? "Gagal membuat pesanan. Coba lagi.");
        setTurnstileToken("");
        setTurnstileKey((k) => k + 1);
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

  /** Tambahkan varian terpilih (dari sheet produk) ke keranjang. */
  const addSelectedToCart = () => {
    if (!selectedItem || !selectedVariant) return;
    addToCart(
      {
        product_id: selectedVariant.id,
        name:
          selectedItem.isGroup && selectedVariant.days
            ? `${selectedItem.title} ${selectedVariant.days} Hari`
            : selectedItem.title,
        price: selectedVariant.price,
        image: selectedItem.image,
        days: selectedVariant.days,
      },
      qty,
    );
    setAddedId(selectedItem.key);
    setTimeout(() => setAddedId((k) => (k === selectedItem.key ? "" : k)), 1400);
    setSelectedKey(null);
    setError("");
  };

  const submitCartOrder = async () => {
    if (cartBusy || cart.length === 0) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!isEmail(cleanEmail)) {
      setError("Masukkan email yang valid untuk menerima invoice & kode.");
      return;
    }
    setCartBusy(true);
    setError("");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((l) => ({ product_id: l.product_id, qty: l.qty })),
          buyer_email: cleanEmail,
          turnstileToken,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        const map: Record<string, string> = {
          EMAIL_INVALID: "Email tidak valid.",
          QTY_INVALID: "Jumlah tidak valid.",
          INSUFFICIENT_STOCK: "Stok habis atau tidak mencukupi. Kurangi jumlah lalu coba lagi.",
          PRODUCT_NOT_FOUND: "Ada produk yang sudah tidak tersedia. Hapus dari keranjang.",
          TURNSTILE_FAILED:
            "Verifikasi keamanan gagal atau kedaluwarsa. Selesaikan verifikasi lalu coba lagi.",
          TOO_MANY_REQUESTS: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
        };
        setError(map[json.error] ?? "Gagal membuat pesanan. Coba lagi.");
        setTurnstileToken("");
        setTurnstileKey((k) => k + 1);
        return;
      }
      localStorage.setItem("cyy_buyer_email", cleanEmail);
      clearCart();
      setCartOpen(false);
      router.push(`/order/${json.invoice_code}`);
    } catch {
      setError("Koneksi bermasalah. Coba lagi.");
    } finally {
      setCartBusy(false);
    }
  };

  const renderCard = (item: DisplayItem, idx: number, swipe: boolean, sold: number) => {
    const out = item.stock <= 0;
    const priceLabel =
      item.isGroup && item.minPrice !== item.maxPrice
        ? `${rupiah(item.minPrice)} – ${rupiah(item.maxPrice)}`
        : rupiah(item.minPrice);
    return (
      <div
        className="card lift reveal flex h-full flex-col p-2.5"
        style={{ animationDelay: `${Math.min(idx * 60, 300)}ms` }}
      >
        <div
          className={`relative overflow-hidden rounded-2xl border border-line bg-surface ${
            swipe ? "aspect-[4/3]" : "aspect-square"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.image}
            alt={item.title}
            loading="lazy"
            className="h-full w-full object-contain p-1.5 transition duration-300 hover:scale-[1.03]"
          />
        </div>
        <h3 className="mt-2.5 line-clamp-2 min-h-[2.4em] text-sm font-extrabold leading-tight text-ink">
          {item.title}
        </h3>
        <p className={`mt-1 text-[11px] font-semibold ${out ? "text-[#8a2545]" : "text-muted"}`}>
          {out
            ? "Stok habis"
            : `Stok ${item.stock}${item.isGroup && item.durationCount > 0 ? ` · ${item.durationCount} durasi` : ""}`}
        </p>
        <p
          className={`mt-1 font-extrabold leading-tight text-accent ${
            item.isGroup && item.minPrice !== item.maxPrice ? "text-sm" : "text-base"
          }`}
        >
          {priceLabel}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-semibold text-muted">
          <span className="inline-flex items-center text-[#e0a100]">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star key={i} size={10} fill="currentColor" strokeWidth={0} />
            ))}
          </span>
          <span className="font-bold text-ink">5.0</span>
          <span>·</span>
          <span>Terjual {sold}x</span>
        </div>
        <div className="mt-2.5 flex items-center gap-1.5">
          <button
            onClick={() => openItem(item)}
            disabled={out}
            className="btn-pink min-w-0 flex-1 py-2 text-xs"
          >
            {out ? "Stok Habis" : item.isGroup ? "Pilih Durasi" : "Beli Sekarang"}
          </button>
          <button
            onClick={() => openItem(item, "cart")}
            disabled={out}
            aria-label={`Tambah ${item.title} ke keranjang`}
            title="Tambah ke keranjang"
            className="btn-soft grid h-9 w-9 shrink-0 place-items-center !p-0 disabled:opacity-50"
          >
            {addedId === item.key ? (
              <Check size={15} className="text-accent" />
            ) : (
              <ShoppingCart size={15} />
            )}
          </button>
        </div>
      </div>
    );
  };

  const storeName = settings.store_name || "Cyyrell Store";
  const maxQty = selectedVariant ? Math.max(1, Math.min(20, selectedVariant.stock)) : 1;
  const paymentMethod = settings.payment_method === "qris" ? "qris" : "dana";
  const danaNumber = settings.dana_number || "085640430654";
  const payLabel = paymentMethod === "dana" ? "Transfer Dana" : "QRIS";

  const trustItems: Array<{ icon: React.ReactNode; text: string }> = [
    { icon: <ShieldCheck size={14} />, text: `Pembayaran resmi via ${payLabel}` },
    ...(paymentMethod === "dana" && danaNumber
      ? [{ icon: <Wallet size={14} />, text: `Transfer DANA ${danaNumber}` }]
      : []),
    { icon: <ReceiptText size={14} />, text: "Invoice & kode tercatat aman" },
    { icon: <BadgeCheck size={14} />, text: "ACC manual oleh admin" },
    { icon: <Lock size={14} />, text: "Data pembeli tidak dibagikan" },
    { icon: <Headphones size={14} />, text: "Bantuan cepat via Live Chat" },
    { icon: <Sparkles size={14} />, text: "Kode original & bisa dilacak" },
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: storeName,
        url: SITE_URL,
        logo: `${SITE_URL}/assets/icon-512.png`,
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: storeName,
        description:
          "Toko kode redeem Jester Project: Role Premium, Reseller, Co Admin, Admin, Super Admin, dan Global Sender.",
        inLanguage: "id-ID",
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "Apa itu kode redeem Jester Project?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Kode redeem Jester Project adalah kode aktivasi untuk membuka Role Premium, Reseller, Co Admin, Admin, Super Admin, atau layanan Global Sender di Jester Project.",
            },
          },
          {
            "@type": "Question",
            name: "Di mana beli kode Jester Project yang aman?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Di Cyyrell Store. Pilih produk, buat invoice, transfer sesuai nominal, unggah bukti, lalu kode tampil setelah admin ACC.",
            },
          },
          {
            "@type": "Question",
            name: "Metode pembayaran apa yang tersedia?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Saat ini pembayaran melalui Transfer Dana. Metode QRIS akan diaktifkan kembali setelah tersedia.",
            },
          },
          {
            "@type": "Question",
            name: "Apakah ada kode Jester Project untuk Global Sender?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Ada. Pilih durasi 1, 3, 5, 7, 10, 14, atau 21 hari sesuai stok yang tersedia.",
            },
          },
        ],
      },
    ],
  };

  return (
    <main className="mx-auto min-h-dvh w-full max-w-6xl px-4 pb-24 pt-5 md:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {/* Header */}
      <header className="reveal flex items-center justify-between gap-2">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-surface-soft">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/icon-192.png" alt="Cyyrell Store" className="h-full w-full object-cover" />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-base font-extrabold tracking-tight text-ink">{storeName}</span>
            <span className="block text-[11px] font-medium text-muted">Kode Aktivasi Jester Project</span>
          </span>
        </Link>
        <nav className="flex shrink-0 items-center gap-2 text-xs font-semibold">
          <InstallAppButton />
          <button
            onClick={() => setCartOpen(true)}
            aria-label="Buka keranjang"
            className="btn-soft relative grid h-9 w-9 place-items-center !p-0"
          >
            <ShoppingCart size={15} />
            {cartCount(cart) > 0 && (
              <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9px] font-bold text-white">
                {cartCount(cart) > 99 ? "99+" : cartCount(cart)}
              </span>
            )}
          </button>
          <Link href="/lacak" className="btn-soft px-3.5 py-2">Lacak</Link>
        </nav>
      </header>

      {/* Hero */}
      <section
        className="reveal mt-5 overflow-hidden rounded-[28px] border border-line bg-surface shadow-pink"
        style={{ animationDelay: "60ms" }}
      >
        <div className="hero-gradient h-1.5 w-full" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/banner.jpg"
          alt="Cyyrell Store — Kode Aktivasi Jester Project"
          className="aspect-[2000/823] h-auto w-full object-cover"
        />
        <div className="p-4 sm:p-6 md:p-7">
          <span className="pulse-glow inline-flex items-center gap-1.5 rounded-full bg-surface-soft px-3 py-1 text-[11px] font-bold text-accent">
            <Sparkles size={12} /> Verifikasi Cepat via {payLabel}
          </span>
          <h1 className="mt-2 max-w-xl text-2xl font-extrabold leading-tight text-ink sm:text-3xl md:text-4xl">
            Upgrade Role & Global Sender <span className="text-accent">Jester Project</span>
          </h1>
          <p className="mt-1.5 max-w-lg text-xs leading-5 text-muted sm:text-sm">
            Pilih produk, bayar via {payLabel}, kirim bukti. Kode aktivasi langsung tampil di invoice setelah admin ACC.
          </p>
        </div>
      </section>

      {/* Trust strip */}
      <div className="reveal mt-4 grid grid-cols-3 gap-2.5 text-center" style={{ animationDelay: "120ms" }}>
        {[
          { icon: <Zap size={15} />, title: "Proses Cepat", sub: "ACC manual oleh admin" },
          { icon: <ShieldCheck size={15} />, title: "Kode Aman", sub: "Terkirim setelah lunas" },
          { icon: <ShoppingBag size={15} />, title: "Tanpa Akun", sub: "Cukup email & invoice" },
        ].map((t) => (
          <div key={t.title} className="card lift px-2 py-3">
            <span className="mx-auto grid h-8 w-8 place-items-center rounded-full bg-surface text-accent">{t.icon}</span>
            <p className="mt-1.5 text-[11px] font-bold text-ink sm:text-xs">{t.title}</p>
            <p className="text-[10px] text-muted">{t.sub}</p>
          </div>
        ))}
      </div>

      {/* Marquee pemberitahuan / trust — looping ke kanan */}
      <div
        className="marquee-wrap reveal mt-4 rounded-3xl border border-line bg-surface-soft/80 py-3 shadow-pink"
        style={{ animationDelay: "150ms" }}
        aria-label="Informasi keamanan toko"
      >
        <div className="marquee-track">
          {[0, 1].map((copy) => (
            <div key={copy} className="marquee-group" aria-hidden={copy === 1}>
              {settings.announcement ? (
                <span className="card flex shrink-0 items-center gap-2 border-accent/50 bg-surface px-3.5 py-2 text-[11px] font-extrabold text-accent">
                  <Sparkles size={13} /> Info: {settings.announcement}
                </span>
              ) : null}
              {trustItems.map((t) => (
                <span
                  key={t.text}
                  className="card flex shrink-0 items-center gap-2 px-3.5 py-2 text-[11px] font-bold text-ink"
                >
                  <span className="text-accent">{t.icon}</span>
                  {t.text}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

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
          <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4">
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
        ) : view === "grid" ? (
          /* Grid 2 kolom berisi 6 kartu (5 Role + 1 Global Sender) */
          <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4">
            {allDisplay.map((item, idx) => renderCard(item, idx, false, soldMap[item.key] ?? 10))}
          </div>
        ) : (
          /* Swipe: satu baris per kategori (Role lalu Global Sender) */
          <div className="mt-5 space-y-8">
            {sections.map((sec) => (
              <div key={sec.id}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-sm font-extrabold text-ink sm:text-base">{sec.name}</h3>
                  <span className="text-[11px] font-semibold text-muted">
                    {sec.display[0]?.isGroup
                      ? `${sec.display[0].variants.length} durasi`
                      : `${sec.display.length} produk`}
                  </span>
                </div>
                <SwipeRow>
                  {sec.display.map((item, idx) => renderCard(item, idx, true, soldMap[item.key] ?? 10))}
                </SwipeRow>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Cara beli */}
      <section className="mt-10" aria-labelledby="cara-beli">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 id="cara-beli" className="text-lg font-extrabold text-ink sm:text-xl">
              Cara Beli
            </h2>
            <p className="text-xs text-muted">
              Cuma 4 langkah, tanpa daftar akun.
            </p>
          </div>
        </div>

        <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Pilih Produk",
              desc: "Ketuk Beli Sekarang, atau tekan ikon keranjang untuk membeli beberapa produk sekaligus.",
              icon: <ShoppingBag size={15} />,
            },
            {
              title: "Isi Email & Buat Invoice",
              desc: "Masukkan email aktif. Invoice beserta nominal unik langsung terbit.",
              icon: <ReceiptText size={15} />,
            },
            {
              title: `Bayar via ${payLabel}`,
              desc: `Transfer tepat sesuai nominal ke ${payLabel}, lalu unggah foto bukti pembayaran.`,
              icon: <Wallet size={15} />,
            },
            {
              title: "Terima Kode",
              desc: "Setelah admin ACC, kode aktivasi tampil di halaman invoice. Selesai!",
              icon: <BadgeCheck size={15} />,
            },
          ].map((step, i) => (
            <li key={step.title} className="card lift p-4">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-accent text-[11px] font-extrabold text-white">
                  {i + 1}
                </span>
                <span className="text-accent">{step.icon}</span>
              </div>
              <p className="mt-2 text-sm font-extrabold text-ink">{step.title}</p>
              <p className="mt-1 text-[11px] leading-5 text-muted">{step.desc}</p>
            </li>
          ))}
        </ol>

        <div className="mt-3 rounded-2xl border border-[#f4b8da] bg-[#fff0f8] px-4 py-3 text-[11px] leading-5 text-ink">
          <span className="font-extrabold text-accent">Catatan: </span>
          Batas pembayaran 30 menit sejak invoice dibuat. Lewat dari itu, pesanan otomatis kedaluwarsa dan kode dilepas untuk pembeli lain.
        </div>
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
        {selectedItem && selectedVariant && (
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
              aria-label={`Beli ${selectedItem.title}`}
            >
              <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-border md:hidden" />
              <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-4">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selectedItem.image}
                    alt={selectedItem.title}
                    className="h-16 w-16 rounded-2xl border border-line bg-surface object-contain p-1"
                  />
                  <div>
                    <h3 className="text-base font-extrabold leading-tight text-ink">{selectedItem.title}</h3>
                    <p className="mt-0.5 text-sm font-extrabold text-accent">
                      {selectedItem.isGroup && selectedVariant.days
                        ? `Global Sender ${selectedVariant.days} Hari · ${rupiah(selectedVariant.price)}`
                        : rupiah(selectedVariant.price)}
                    </p>
                    <p className="text-[11px] text-muted">Stok tersedia: {selectedVariant.stock}</p>
                  </div>
                </div>
                <button onClick={closeModal} aria-label="Tutup" className="text-muted hover:text-ink">
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-3.5 px-5 pb-6 pt-3">
                {selectedItem.isGroup ? (
                  <div>
                    <p className="mb-1.5 text-xs font-bold text-ink">Pilih Durasi</p>
                    <div className="grid grid-cols-3 gap-2">
                      {availableVariants.map((v) => {
                        const active = v.id === selectedVariant.id;
                        return (
                          <button
                            key={v.id}
                            onClick={() => {
                              setSelectedVariantId(v.id);
                              setQty(1);
                              setError("");
                            }}
                            className={`rounded-2xl border px-2 py-2 text-center transition ${
                              active
                                ? "border-accent bg-accent text-white shadow-pink"
                                : "border-line bg-surface-soft text-ink hover:bg-surface"
                            }`}
                          >
                            <span className="block text-xs font-extrabold">
                              {v.days ? `${v.days} Hari` : v.name}
                            </span>
                            <span className={`block text-[10px] font-bold ${active ? "text-white/90" : "text-accent"}`}>
                              {rupiah(v.price)}
                            </span>
                            <span className={`block text-[10px] ${active ? "text-white/75" : "text-muted"}`}>
                              Stok {v.stock}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {(selectedVariant.note || selectedItem.note) ? (
                  <div className="rounded-2xl border border-[#f4b8da] bg-[#fff0f8] px-3.5 py-3 text-xs leading-5 text-ink">
                    <span className="font-extrabold text-accent">Catatan: </span>
                    {selectedVariant.note || selectedItem.note}
                  </div>
                ) : null}

                {sheetMode === "buy" ? (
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
                ) : null}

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
                  <span className="text-lg font-extrabold text-ink">{rupiah(selectedVariant.price * qty)}</span>
                </div>

                {error ? (
                  <p className="rounded-xl border border-[#e68bbe] bg-[#ffe3ef] px-3 py-2 text-xs font-semibold text-[#8a2545]">
                    {error}
                  </p>
                ) : null}

                {sheetMode === "buy" ? (
                  <>
                    <TurnstileWidget key={turnstileKey} onToken={setTurnstileToken} />
                    {TURNSTILE_ENABLED && !turnstileToken ? (
                      <p className="text-center text-[11px] text-muted">
                        Selesaikan verifikasi keamanan di atas dulu.
                      </p>
                    ) : null}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={addSelectedToCart}
                        disabled={selectedVariant.stock <= 0 || submitting}
                        className="btn-soft flex shrink-0 items-center justify-center gap-1.5 px-4 py-3 text-xs disabled:opacity-50"
                        aria-label="Tambah ke keranjang"
                      >
                        <ShoppingCart size={15} /> Keranjang
                      </button>
                      <button
                        onClick={submitOrder}
                        disabled={
                          submitting || selectedVariant.stock <= 0 || (TURNSTILE_ENABLED && !turnstileToken)
                        }
                        className="btn-pink flex min-w-0 flex-1 items-center justify-center gap-2 py-3 text-sm"
                      >
                        {submitting ? "Membuat Invoice..." : "Beli Sekarang"}
                      </button>
                    </div>
                    <p className="text-center text-[11px] text-muted">
                      Beli beberapa produk sekaligus lewat keranjang.
                    </p>
                  </>
                ) : (
                  <>
                    <button
                      onClick={addSelectedToCart}
                      disabled={selectedVariant.stock <= 0 || submitting}
                      className="btn-pink flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-50"
                    >
                      <ShoppingCart size={15} /> {addedId === selectedKey ? "Ditambahkan!" : "Tambah ke Keranjang"}
                    </button>
                    <p className="text-center text-[11px] text-muted">
                      Email & pembayaran diisi di keranjang saat mau bayar.
                    </p>
                  </>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Cart bottom sheet */}
      <AnimatePresence>
        {cartOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !cartBusy && setCartOpen(false)}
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
              aria-label="Keranjang belanja"
            >
              <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-border md:hidden" />
              <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-surface text-accent">
                    <ShoppingCart size={17} />
                  </span>
                  <div>
                    <h3 className="text-base font-extrabold leading-tight text-ink">Keranjang</h3>
                    <p className="text-[11px] text-muted">
                      {cart.length === 0 ? "Belum ada produk" : `${cartCount(cart)} item`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => !cartBusy && setCartOpen(false)}
                  aria-label="Tutup keranjang"
                  className="text-muted hover:text-ink"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="max-h-[52dvh] space-y-2.5 overflow-y-auto px-5 py-2">
                {cart.length === 0 ? (
                  <div className="rounded-2xl border border-line bg-surface-soft px-4 py-6 text-center text-xs text-muted">
                    Keranjang kosong. Ketuk ikon keranjang di kartu produk untuk menambah.
                  </div>
                ) : (
                  cart.map((line) => (
                    <div
                      key={line.product_id}
                      className="flex items-center gap-3 rounded-2xl border border-line bg-surface-soft p-2.5"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={line.image || "/assets/icon-192.png"}
                        alt={line.name}
                        className="h-12 w-12 shrink-0 rounded-xl border border-line bg-surface object-contain p-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-extrabold text-ink">{line.name}</p>
                        <p className="text-[11px] font-bold text-accent">{rupiah(line.price)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          onClick={() => setCartQty(line.product_id, line.qty - 1)}
                          disabled={line.qty <= 1 || cartBusy}
                          aria-label={`Kurangi jumlah ${line.name}`}
                          className="btn-soft grid h-7 w-7 place-items-center !p-0 disabled:opacity-50"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="w-6 text-center text-xs font-extrabold text-ink">{line.qty}</span>
                        <button
                          onClick={() => setCartQty(line.product_id, line.qty + 1)}
                          disabled={line.qty >= 20 || cartBusy}
                          aria-label={`Tambah jumlah ${line.name}`}
                          className="btn-soft grid h-7 w-7 place-items-center !p-0 disabled:opacity-50"
                        >
                          <Plus size={13} />
                        </button>
                        <button
                          onClick={() => removeFromCart(line.product_id)}
                          disabled={cartBusy}
                          aria-label={`Hapus ${line.name} dari keranjang`}
                          className="btn-soft grid h-7 w-7 place-items-center !p-0 text-[#8a2545] disabled:opacity-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-3 px-5 pb-6 pt-2">
                {cart.length > 0 && (
                  <>
                    <div>
                      <label htmlFor="cart-email" className="mb-1.5 block text-xs font-bold text-ink">
                        Email Pembeli
                      </label>
                      <input
                        id="cart-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        placeholder="nama@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="field"
                      />
                      <p className="mt-1 text-[11px] text-muted">Satu invoice untuk semua produk di keranjang.</p>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl bg-surface px-4 py-3">
                      <span className="text-xs font-bold text-ink">Total</span>
                      <span className="text-lg font-extrabold text-ink">{rupiah(cartSubtotal(cart))}</span>
                    </div>

                    {error ? (
                      <p className="rounded-xl border border-[#e68bbe] bg-[#ffe3ef] px-3 py-2 text-xs font-semibold text-[#8a2545]">
                        {error}
                      </p>
                    ) : null}

                    <TurnstileWidget key={`cart-${turnstileKey}`} onToken={setTurnstileToken} />
                    {TURNSTILE_ENABLED && !turnstileToken ? (
                      <p className="text-center text-[11px] text-muted">
                        Selesaikan verifikasi keamanan di atas dulu.
                      </p>
                    ) : null}

                    <button
                      onClick={submitCartOrder}
                      disabled={cartBusy || (TURNSTILE_ENABLED && !turnstileToken)}
                      className="btn-pink flex w-full items-center justify-center gap-2 py-3 text-sm"
                    >
                      {cartBusy ? "Membuat Invoice..." : `Checkout ${payLabel}`}
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </main>
  );
}
