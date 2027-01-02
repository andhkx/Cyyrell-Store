"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ImageUp, Pencil, Plus, Trash2, X } from "lucide-react";
import { rupiah } from "@/lib/format";
import { compressImage } from "@/lib/image";
import type { AdminCategory, AdminProduct } from "./types";
import { BADGE_OPTIONS } from "./types";
import { codePrefix, isGsProduct } from "@/lib/codes";
import Pagination from "./Pagination";
import { useConfirm } from "./useConfirm";
import Portal from "./Portal";

type ProductForm = {
  id?: string;
  name: string;
  category_id: string;
  price: string;
  badge_image: string;
  note: string;
  sort_order: string;
  is_active: boolean;
};

export default function ProductsTab({ refreshKey }: { refreshKey: number }) {
  const [confirmEl, ask] = useConfirm();
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [modal, setModal] = useState<ProductForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [page, setPage] = useState(1);

  // category management
  const [catDrafts, setCatDrafts] = useState<Record<string, { name: string; sort_order: string }>>({});
  const [newCatName, setNewCatName] = useState("");
  const [newCatSort, setNewCatSort] = useState("");

  const load = useCallback(async () => {
    try {
      const [pRes, cRes] = await Promise.all([
        fetch("/api/cyyrell/products", { cache: "no-store" }),
        fetch("/api/cyyrell/categories", { cache: "no-store" }),
      ]);
      const pJson = await pRes.json();
      const cJson = await cRes.json();
      if (pJson.ok) setProducts(pJson.products ?? []);
      if (cJson.ok) {
        const cats = (cJson.categories ?? []) as AdminCategory[];
        setCategories(cats);
        setCatDrafts((prev) => {
          const next: Record<string, { name: string; sort_order: string }> = {};
          for (const c of cats) {
            next[c.id] = prev[c.id] && prev[c.id].name !== undefined ? prev[c.id] : { name: c.name, sort_order: String(c.sort_order) };
          }
          return next;
        });
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const PER_PAGE = 10;
  const pages = Math.max(1, Math.ceil(products.length / PER_PAGE));
  const safePage = Math.min(page, pages);
  const visibleProducts = products.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  const openNew = () => {
    setModalError("");
    setModal({
      name: "",
      category_id: categories[0]?.id ?? "",
      price: "",
      badge_image: BADGE_OPTIONS[0],
      note: "",
      sort_order: String((products[products.length - 1]?.sort_order ?? 0) + 1),
      is_active: true,
    });
  };

  const openEdit = (p: AdminProduct) => {
    setModalError("");
    setModal({
      id: p.id,
      name: p.name,
      category_id: p.category_id,
      price: String(p.price),
      badge_image: p.badge_image ?? BADGE_OPTIONS[0],
      note: p.note ?? "",
      sort_order: String(p.sort_order),
      is_active: p.is_active,
    });
  };

  const uploadImage = async (file: File | null) => {
    if (!file || uploading || !modal) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setModalError("Format foto harus PNG, JPG, atau WEBP.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setModalError("Ukuran foto maksimal 20MB.");
      return;
    }
    setUploading(true);
    setModalError("");
    try {
      const optimized = await compressImage(file, { maxDim: 1000, maxBytes: 800 * 1024 });
      const fd = new FormData();
      fd.append("file", optimized);
      const res = await fetch("/api/cyyrell/products/image", { method: "POST", body: fd });
      const json = await res.json();
      if (!json.ok) {
        setModalError("Upload foto gagal.");
        return;
      }
      setModal((prev) => (prev ? { ...prev, badge_image: json.url } : prev));
    } catch {
      setModalError("Koneksi bermasalah saat upload foto.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const saveProduct = async () => {
    if (!modal || saving) return;
    if (!modal.name.trim()) {
      setModalError("Nama produk wajib diisi.");
      return;
    }
    if (!modal.category_id) {
      setModalError("Pilih kategori.");
      return;
    }
    const price = Number(modal.price);
    if (!Number.isFinite(price) || price < 0) {
      setModalError("Harga tidak valid.");
      return;
    }
    setSaving(true);
    setModalError("");
    try {
      const payload = {
        id: modal.id,
        name: modal.name.trim(),
        category_id: modal.category_id,
        price,
        badge_image: modal.badge_image,
        note: modal.note,
        sort_order: Number(modal.sort_order) || 0,
        is_active: modal.is_active,
      };
      const res = await fetch("/api/cyyrell/products", {
        method: modal.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.ok) {
        setModalError("Gagal menyimpan produk.");
        return;
      }
      setMessage(modal.id ? `Produk ${payload.name} diperbarui.` : `Produk ${payload.name} ditambahkan.`);
      setModal(null);
      await load();
    } catch {
      setModalError("Koneksi bermasalah.");
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (p: AdminProduct) => {
    const ok = await ask({
      title: `Hapus produk ${p.name}?`,
      message: "Kode stok yang belum terjual ikut terhapus dan tidak bisa dikembalikan.",
      confirmLabel: "Hapus Produk",
      tone: "danger",
    });
    if (!ok) return;
    setMessage("");
    try {
      const res = await fetch(`/api/cyyrell/products?id=${encodeURIComponent(p.id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!json.ok) {
        setMessage(json.error === "PRODUCT_HAS_ORDERS" ? `${p.name} punya riwayat pesanan — nonaktifkan saja lewat Edit.` : `Gagal menghapus ${p.name}.`);
        return;
      }
      setMessage(`Produk ${p.name} dihapus.`);
      await load();
    } catch {
      setMessage("Koneksi bermasalah.");
    }
  };

  const addCategory = async () => {
    if (!newCatName.trim()) return;
    try {
      const res = await fetch("/api/cyyrell/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newCatName.trim(), sort_order: Number(newCatSort) || 0 }),
      });
      const json = await res.json();
      if (json.ok) {
        setNewCatName("");
        setNewCatSort("");
        setMessage("Kategori ditambahkan.");
        await load();
      } else setMessage("Gagal menambah kategori.");
    } catch {
      setMessage("Koneksi bermasalah.");
    }
  };

  const saveCategory = async (c: AdminCategory) => {
    const draft = catDrafts[c.id];
    if (!draft) return;
    try {
      const res = await fetch("/api/cyyrell/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: c.id, name: draft.name.trim() || c.name, sort_order: Number(draft.sort_order) || 0 }),
      });
      const json = await res.json();
      setMessage(json.ok ? `Kategori ${draft.name} disimpan.` : "Gagal menyimpan kategori.");
      if (json.ok) await load();
    } catch {
      setMessage("Koneksi bermasalah.");
    }
  };

  const toggleCategoryActive = async (c: AdminCategory) => {
    try {
      const res = await fetch("/api/cyyrell/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: c.id, is_active: !c.is_active }),
      });
      if ((await res.json()).ok) await load();
    } catch {
      // ignore
    }
  };

  const deleteCategory = async (c: AdminCategory) => {
    const ok = await ask({
      title: `Hapus kategori ${c.name}?`,
      message: "Kategori hanya bisa dihapus kalau tidak punya produk aktif.",
      confirmLabel: "Hapus Kategori",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/cyyrell/categories?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
      const json = await res.json();
      setMessage(json.ok ? `Kategori ${c.name} dihapus.` : json.error === "CATEGORY_HAS_PRODUCTS" ? "Kategori masih punya produk — pindahkan/hapus produknya dulu." : "Gagal menghapus kategori.");
      if (json.ok) await load();
    } catch {
      setMessage("Koneksi bermasalah.");
    }
  };

  return (
    <div className="space-y-4">
      {confirmEl}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-ink">Daftar Produk</h2>
          <p className="text-[11px] text-muted">Kelola produk, harga, catatan, dan tampilan badge.</p>
        </div>
        <button onClick={openNew} disabled={categories.length === 0} className="btn-pink flex items-center gap-1.5 px-4 py-2 text-xs">
          <Plus size={15} /> Tambah Produk
        </button>
      </div>

      {message ? (
        <p className="rounded-2xl border border-line bg-surface-soft px-4 py-2.5 text-xs font-semibold text-ink">{message}</p>
      ) : null}

      {loading && products.length === 0 ? (
        <div className="card space-y-2 p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="skeleton h-16 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="card overflow-hidden">
            <div className="hidden grid-cols-[minmax(0,2.4fr)_1fr_0.8fr_0.9fr_1.3fr] items-center gap-3 border-b border-line px-4 py-3 text-[10px] font-bold uppercase tracking-wide text-muted md:grid">
              <span>Produk</span>
              <span>Kategori</span>
              <span>Harga</span>
              <span>Stok</span>
              <span className="text-right">Aksi</span>
            </div>
            <div className="divide-y divide-line">
              {visibleProducts.map((p) => {
                const gs = isGsProduct({ slug: p.slug, category_name: p.category_name });
                return (
                  <div
                    key={p.id}
                    className={`grid gap-3 px-4 py-3.5 transition hover:bg-surface md:grid-cols-[minmax(0,2.4fr)_1fr_0.8fr_0.9fr_1.3fr] md:items-center ${
                      p.is_active ? "" : "opacity-70"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.badge_image || "/assets/icon-192.png"}
                        alt={p.name}
                        className="h-14 w-14 shrink-0 rounded-2xl border border-line bg-surface object-contain p-1"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-extrabold text-ink">{p.name}</p>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            p.is_active ? "bg-[#dff7e6] text-[#146c37]" : "bg-[#eee6ec] text-[#6d5262]"
                          }`}>
                            {p.is_active ? "Aktif" : "Nonaktif"}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-muted">
                          {p.category_name ?? "-"} · urutan {p.sort_order} · prefix{" "}
                          <span className="font-bold text-ink">{gs ? "GLOBAL" : codePrefix({ slug: p.slug })}</span>
                        </p>
                        {p.note ? <p className="mt-1 line-clamp-1 text-[11px] text-muted">{p.note}</p> : null}
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] md:hidden">
                          <span className="font-extrabold text-accent">{rupiah(p.price)}</span>
                          <span className="text-muted">
                            Stok <span className="font-bold text-ink">{p.stock}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <span className="hidden text-[11px] font-semibold text-muted md:block">{p.category_name ?? "-"}</span>
                    <span className="hidden text-sm font-extrabold text-accent md:block">{rupiah(p.price)}</span>
                    <span className="hidden md:block">
                      <span
                        className={`inline-flex min-w-9 justify-center rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                          p.stock === 0
                            ? "bg-[#ffe3ea] text-[#8a2545]"
                            : p.stock <= 2
                              ? "bg-[#fff0d9] text-[#8a5a00]"
                              : "bg-[#dff7e6] text-[#146c37]"
                        }`}
                      >
                        {p.stock}
                      </span>
                    </span>

                    <div className="flex items-center gap-2 md:justify-end">
                      <button onClick={() => openEdit(p)} className="btn-soft flex flex-1 items-center justify-center gap-1.5 py-2 text-[11px] md:flex-none md:px-3.5">
                        <Pencil size={12} /> Edit
                      </button>
                      <button
                        onClick={() => deleteProduct(p)}
                        className="flex items-center justify-center gap-1 rounded-full border border-[#f0a9bd] bg-[#ffe9ef] px-3 py-2 text-[11px] font-bold text-[#8a2545] transition hover:bg-[#ffd6e2]"
                      >
                        <Trash2 size={12} /> Hapus
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="card px-4">
            <Pagination page={safePage} total={products.length} perPage={PER_PAGE} onChange={setPage} label="produk" />
          </div>
        </>
      )}

      {/* Category management */}
      <div className="card p-4">
        <h3 className="text-sm font-extrabold text-ink">Kategori</h3>
        <p className="text-[11px] text-muted">Urutan kecil tampil lebih dulu di halaman toko.</p>
        <div className="mt-3 space-y-2">
          {categories.map((c) => {
            const d = catDrafts[c.id] ?? { name: c.name, sort_order: String(c.sort_order) };
            return (
              <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface-soft p-2.5">
                <input
                  value={d.name}
                  onChange={(e) => setCatDrafts((prev) => ({ ...prev, [c.id]: { ...d, name: e.target.value } }))}
                  className="field min-w-[140px] flex-1 !py-1.5 text-xs"
                  aria-label="Nama kategori"
                />
                <input
                  type="number"
                  value={d.sort_order}
                  onChange={(e) => setCatDrafts((prev) => ({ ...prev, [c.id]: { ...d, sort_order: e.target.value } }))}
                  className="field w-20 !py-1.5 text-xs"
                  aria-label="Urutan kategori"
                />
                <span className="text-[11px] text-muted">{c.product_count ?? 0} produk</span>
                <button onClick={() => saveCategory(c)} className="btn-pink px-3 py-1.5 text-[11px]">Simpan</button>
                <button onClick={() => toggleCategoryActive(c)} className="btn-soft px-3 py-1.5 text-[11px]">
                  {c.is_active ? "Nonaktifkan" : "Aktifkan"}
                </button>
                <button
                  onClick={() => deleteCategory(c)}
                  aria-label={`Hapus kategori ${c.name}`}
                  className="grid h-8 w-8 place-items-center rounded-full border border-[#f0a9bd] bg-[#ffe9ef] text-[#8a2545]"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          <input
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="Nama kategori baru"
            className="field min-w-[160px] flex-1 !py-2 text-xs"
          />
          <input
            type="number"
            value={newCatSort}
            onChange={(e) => setNewCatSort(e.target.value)}
            placeholder="Urutan"
            className="field w-24 !py-2 text-xs"
          />
          <button onClick={addCategory} disabled={!newCatName.trim()} className="btn-pink flex items-center gap-1 px-4 py-2 text-xs">
            <Plus size={14} /> Tambah Kategori
          </button>
        </div>
      </div>

      {/* Product editor modal */}
      {modal && (
        <Portal>
          <div className="sheet-backdrop" onClick={() => !saving && setModal(null)}>
          <div className="card admin-modal p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-ink">{modal.id ? "Edit Produk" : "Tambah Produk"}</h3>
              <button onClick={() => !saving && setModal(null)} aria-label="Tutup" className="text-muted hover:text-ink">
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Nama Produk</label>
                <input value={modal.name} onChange={(e) => setModal({ ...modal, name: e.target.value })} className="field" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">Kategori</label>
                  <select
                    value={modal.category_id}
                    onChange={(e) => setModal({ ...modal, category_id: e.target.value })}
                    className="field"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">Harga (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={modal.price}
                    onChange={(e) => setModal({ ...modal, price: e.target.value })}
                    className="field"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Foto Produk</label>
                <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface-soft p-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={modal.badge_image || "/assets/icon-192.png"}
                    alt="Preview"
                    className="h-16 w-16 shrink-0 rounded-2xl border border-line bg-white object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => uploadImage(e.target.files?.[0] ?? null)}
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      className="btn-pink flex items-center gap-1.5 px-4 py-2 text-xs"
                    >
                      <ImageUp size={14} /> {uploading ? "Mengunggah..." : "Pilih dari Galeri"}
                    </button>
                    <p className="mt-1.5 text-[10px] leading-4 text-muted">
                      PNG/JPG/WEBP, otomatis dikompres. Foto tampil di kartu produk toko.
                    </p>
                  </div>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Catatan Produk (opsional)</label>
                <textarea
                  rows={3}
                  value={modal.note}
                  onChange={(e) => setModal({ ...modal, note: e.target.value })}
                  className="field resize-none"
                  placeholder="Tampil di modal pembelian & halaman invoice."
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">Urutan</label>
                  <input
                    type="number"
                    value={modal.sort_order}
                    onChange={(e) => setModal({ ...modal, sort_order: e.target.value })}
                    className="field"
                  />
                </div>
                <label className="flex items-center gap-2 self-end rounded-2xl border border-line bg-surface-soft px-3.5 py-2.5 text-xs font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={modal.is_active}
                    onChange={(e) => setModal({ ...modal, is_active: e.target.checked })}
                    className="h-4 w-4 accent-[#e68bbe]"
                  />
                  Tampilkan di toko (aktif)
                </label>
              </div>
              {modalError ? (
                <p className="rounded-xl border border-[#e68bbe] bg-[#ffe3ef] px-3 py-2 text-xs font-semibold text-[#8a2545]">{modalError}</p>
              ) : null}
              <div className="flex justify-end gap-2 pt-1">
                <button onClick={() => !saving && setModal(null)} className="btn-soft px-4 py-2 text-xs">Batal</button>
                <button onClick={saveProduct} disabled={saving} className="btn-pink px-5 py-2 text-xs">
                  {saving ? "Menyimpan..." : "Simpan Produk"}
                </button>
              </div>
            </div>
          </div>
        </div>
        </Portal>
      )}
    </div>
  );
}
