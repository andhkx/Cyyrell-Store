"use client";
import { useEffect, useRef, useState } from "react";
import { ExternalLink, ImageUp, Save } from "lucide-react";
import { compressImage } from "@/lib/image";

export default function SettingsTab({ refreshKey: _refreshKey }: { refreshKey: number }) {
  const [storeName, setStoreName] = useState("Cyyrell Store");
  const [merchantName, setMerchantName] = useState("Cyyrell Store");
  const [announcement, setAnnouncement] = useState("");
  const [qrisUrl, setQrisUrl] = useState("/assets/qris.png");
  const [paymentMethod, setPaymentMethod] = useState<"dana" | "qris">("dana");
  const [danaNumber, setDanaNumber] = useState("085640430654");
  const [danaHolder, setDanaHolder] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/cyyrell/settings", { cache: "no-store" });
        const json = await res.json();
        if (json.ok) {
          const s = json.settings ?? {};
          setStoreName(s.store_name ?? "Cyyrell Store");
          setMerchantName(s.qris_merchant_name ?? "Cyyrell Store");
          setAnnouncement(s.announcement ?? "");
          setQrisUrl(s.qris_image_url ?? "/assets/qris.png");
          setPaymentMethod(s.payment_method === "qris" ? "qris" : "dana");
          setDanaNumber(s.dana_number || "085640430654");
          setDanaHolder(s.dana_holder_name ?? "");
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async () => {
    if (saving) return;
    if (!storeName.trim()) {
      setIsError(true);
      setMessage("Nama toko wajib diisi.");
      return;
    }
    if (paymentMethod === "dana" && !danaNumber.trim()) {
      setIsError(true);
      setMessage("Nomor DANA wajib diisi saat metode Transfer Dana aktif.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch("/api/cyyrell/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          store_name: storeName,
          qris_merchant_name: merchantName,
          announcement,
          payment_method: paymentMethod,
          dana_number: danaNumber.trim(),
          dana_holder_name: danaHolder.trim(),
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setIsError(false);
        setMessage("Pengaturan disimpan. Perubahan langsung tampil di toko.");
      } else {
        setIsError(true);
        setMessage("Gagal menyimpan pengaturan.");
      }
    } catch {
      setIsError(true);
      setMessage("Koneksi bermasalah.");
    } finally {
      setSaving(false);
    }
  };

  const uploadQris = async (file: File | null) => {
    if (!file || uploading) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setIsError(true);
      setMessage("Format QRIS harus PNG, JPG, atau WEBP.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setIsError(true);
      setMessage("Ukuran file QRIS maksimal 20MB.");
      return;
    }
    setUploading(true);
    setMessage("");
    try {
      const optimized = await compressImage(file, { maxDim: 2000, maxBytes: 1024 * 1024 });
      const fd = new FormData();
      fd.append("file", optimized);
      const res = await fetch("/api/cyyrell/settings/qris", { method: "POST", body: fd });
      const json = await res.json();
      if (json.ok) {
        setQrisUrl(json.url);
        setIsError(false);
        setMessage("Gambar QRIS berhasil diunggah dan langsung aktif.");
      } else {
        setIsError(true);
        setMessage("Upload QRIS gagal.");
      }
    } catch {
      setIsError(true);
      setMessage("Koneksi bermasalah saat upload QRIS.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="skeleton h-36 rounded-3xl" />
        <div className="skeleton h-52 rounded-3xl" />
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card p-5">
        <h2 className="text-base font-extrabold text-ink">Identitas Toko</h2>
        <p className="mt-0.5 text-xs text-muted">Nama toko & pengumuman di halaman depan.</p>
        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">Nama Toko</label>
            <input value={storeName} onChange={(e) => setStoreName(e.target.value)} className="field" maxLength={80} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">Nama Merchant QRIS</label>
            <input value={merchantName} onChange={(e) => setMerchantName(e.target.value)} className="field" maxLength={80} />
          </div>
          <div className="space-y-2.5 rounded-2xl border border-line bg-surface-soft p-3">
            <p className="text-xs font-bold text-ink">Metode Pembayaran Aktif</p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "dana", label: "Transfer Dana" },
                  { id: "qris", label: "QRIS" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    paymentMethod === m.id
                      ? "border-accent bg-accent text-white shadow-pink"
                      : "border-line bg-surface text-muted hover:text-ink"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {paymentMethod === "dana" ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">Nomor DANA</label>
                  <input
                    value={danaNumber}
                    onChange={(e) => setDanaNumber(e.target.value)}
                    inputMode="tel"
                    className="field font-mono"
                    maxLength={30}
                    placeholder="085640430654"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">Nama Pemilik DANA (opsional)</label>
                  <input
                    value={danaHolder}
                    onChange={(e) => setDanaHolder(e.target.value)}
                    className="field"
                    maxLength={80}
                    placeholder="Kosongkan jika belum diisi"
                  />
                </div>
                <p className="text-[11px] leading-5 text-muted">
                  Semua pembeli diarahkan transfer ke nomor DANA ini sampai metode QRIS diaktifkan kembali.
                </p>
              </>
            ) : (
              <p className="text-[11px] leading-5 text-muted">
                Pembeli akan melihat QRIS yang diunggah di bawah. Hanya aktifkan QRIS jika gambar QRIS sudah siap.
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-ink">Pengumuman (opsional)</label>
            <textarea
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Contoh: Proses ACC dilakukan 08.00–22.00 WIB."
              className="field resize-none"
            />
            <p className="mt-1 text-[11px] text-muted">Kosongkan untuk menyembunyikan banner pengumuman.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button onClick={save} disabled={saving} className="btn-pink flex items-center gap-1.5 px-5 py-2.5 text-sm">
              <Save size={15} /> {saving ? "Menyimpan..." : "Simpan Pengaturan"}
            </button>
            <a href="/" target="_blank" rel="noreferrer" className="btn-soft flex items-center gap-1.5 px-4 py-2.5 text-xs">
              <ExternalLink size={13} /> Lihat Toko
            </a>
          </div>
          {message ? (
            <p className={`rounded-xl px-3 py-2 text-xs font-semibold ${isError ? "bg-[#ffe3ef] text-[#8a2545]" : "bg-[#e9f7ee] text-[#146c37]"}`}>
              {message}
            </p>
          ) : null}
        </div>
      </div>

      <div className="card p-5">
        <h2 className="text-base font-extrabold text-ink">Gambar QRIS</h2>
        <p className="mt-0.5 text-xs text-muted">Gambar QRIS statis yang tampil di invoice pembeli saat metode QRIS aktif.</p>
        <div className="mt-4 flex flex-col items-center gap-3">
          <div className="w-full max-w-[240px] overflow-hidden rounded-2xl border border-line bg-white p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrisUrl} alt="QRIS saat ini" className="aspect-square w-full rounded-xl object-contain" />
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => uploadQris(e.target.files?.[0] ?? null)}
          />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="btn-pink flex items-center gap-1.5 px-5 py-2.5 text-xs"
          >
            <ImageUp size={15} /> {uploading ? "Mengunggah..." : "Upload QRIS Baru"}
          </button>
          <p className="text-center text-[11px] leading-5 text-muted">
            Format PNG/JPG/WEBP, maksimal 3MB. Disarankan gambar QRIS persegi dan jelas.
          </p>
          <code className="max-w-full truncate rounded-lg bg-surface-soft px-2.5 py-1 text-[10px] text-muted">
            {qrisUrl}
          </code>
        </div>
      </div>
    </div>
  );
}
