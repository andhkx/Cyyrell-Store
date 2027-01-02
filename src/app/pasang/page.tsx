"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, Download, Share2, Smartphone } from "lucide-react";
import { SITE_URL } from "@/lib/site";
import { APK_NOTES, APK_URL, APK_VERSION } from "@/lib/apk";

type AppKind = "admin" | "store";
type OsKind = "android" | "ios" | "other";

export default function PasangPage() {
  const [app, setApp] = useState<AppKind>("store");
  const [origin, setOrigin] = useState("");
  const [os, setOs] = useState<OsKind>("other");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("app");
    setApp(q === "admin" ? "admin" : "store");
    setOrigin(window.location.origin);
    const ua = navigator.userAgent.toLowerCase();
    setOs(/iphone|ipad|ipod/.test(ua) ? "ios" : /android/.test(ua) ? "android" : "other");
  }, []);

  const isAdmin = app === "admin";
  const appName = isAdmin ? "Cyyrell Admin" : "Cyyrell Store";
  const targetPath = isAdmin ? "/cyyrell" : "/";
  const shareUrl = `${origin || SITE_URL}/pasang?app=${app}`;
  const apkUrl = APK_URL;

  const copyLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }
    } catch {
      // ignore
    }
  };

  const shareLink = async () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `Pasang ${appName}`,
          text: `Pasang ${appName} di layar utama HP kamu:`,
          url: shareUrl,
        });
        return;
      } catch {
        // dibatalkan
      }
    }
    await copyLink();
  };

  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-4 pb-24 pt-5">
      <header className="flex items-center gap-3">
        <Link href={targetPath} aria-label="Kembali" className="btn-soft grid h-10 w-10 place-items-center !p-0">
          <ArrowLeft size={17} />
        </Link>
        <div>
          <h1 className="text-lg font-extrabold text-ink">Pasang Aplikasi</h1>
          <p className="text-[11px] text-muted">
            {isAdmin ? "Cyyrell Admin (APK Android) & Cyyrell Store (PWA)" : "Cyyrell Store (PWA) & Cyyrell Admin"}
          </p>
        </div>
      </header>

      <section className="card mt-5 p-5">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/icon-192.png"
            alt={appName}
            className="h-16 w-16 rounded-2xl border border-line bg-surface object-cover"
          />
          <div className="min-w-0">
            <p className="text-base font-extrabold text-ink">
              {appName}
              {isAdmin ? (
                <span className="ml-1.5 rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-accent">
                  v{APK_VERSION}
                </span>
              ) : null}
            </p>
            <p className="text-xs leading-5 text-muted">
              {isAdmin
                ? "Aplikasi Android resmi admin (.apk). Langsung terbuka ke panel admin Cyyrell Store."
                : "Aplikasi web resmi (PWA). Bisa dipasang di layar utama, isinya tetap web Cyyrell."}
            </p>
            {isAdmin ? <p className="mt-1 text-[11px] leading-5 text-muted">{APK_NOTES}</p> : null}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {isAdmin ? (
            <a href={apkUrl} download="cyyrell-admin.apk" className="btn-pink flex items-center gap-1.5 px-5 py-2.5 text-sm">
              <Download size={15} /> Download APK Admin v{APK_VERSION}
            </a>
          ) : null}
          <Link
            href={targetPath}
            className={`${isAdmin ? "btn-soft" : "btn-pink"} flex items-center gap-1.5 px-5 py-2.5 text-sm`}
          >
            <Download size={15} /> Buka {appName}
          </Link>
          <button onClick={shareLink} className="btn-soft flex items-center gap-1.5 px-4 py-2.5 text-xs">
            <Share2 size={14} /> Bagikan Link
          </button>
          <button onClick={copyLink} className="btn-soft flex items-center gap-1.5 px-4 py-2.5 text-xs">
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Tersalin" : "Salin Link"}
          </button>
        </div>

        <div className="mt-3 rounded-2xl border border-line bg-surface-soft px-3 py-2">
          <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Link untuk dibagikan</p>
          <code className="mt-0.5 block break-all font-mono text-[11px] text-ink">{shareUrl}</code>
          {isAdmin ? (
            <>
              <p className="mt-2 text-[10px] font-bold uppercase tracking-wide text-muted">Link file APK</p>
              <code className="mt-0.5 block break-all font-mono text-[11px] text-ink">
                {origin || SITE_URL}
                {apkUrl}
              </code>
            </>
          ) : null}
        </div>
      </section>

      <section className="card mt-4 p-5">
        <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
          <Smartphone size={15} /> {isAdmin ? "Cara Pasang APK Admin (Android)" : "Cara Pasang di HP"}
        </h2>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {(
            [
              { id: "android", label: isAdmin ? "Android (APK)" : "Android (Chrome / Edge)" },
              { id: "ios", label: "iPhone / iPad (Safari)" },
            ] as const
          ).map((g) => {
            const active = os === g.id || (os === "other" && g.id === "android");
            const list = g.id === "ios" ? stepsIos : isAdmin ? stepsApk : stepsAndroid;
            return (
              <div
                key={g.id}
                className={`rounded-2xl border p-3.5 ${
                  active ? "border-accent bg-[#fff0f8]" : "border-line bg-surface-soft"
                }`}
              >
                <p className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-ink">
                  {g.label}
                  {os === g.id ? (
                    <span className="rounded-full bg-accent px-2 py-0.5 text-[9px] font-bold text-white">Perangkat kamu</span>
                  ) : null}
                </p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[11px] leading-5 text-muted">
                  {list.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
        <p className="mt-3 rounded-xl bg-surface-soft px-3 py-2 text-[11px] leading-5 text-muted">
          {isAdmin
            ? "APK hanya untuk Android. Kalau muncul peringatan \"instal aplikasi tidak dikenal\", pilih Izinkan dari sumber ini karena APK diunduh langsung dari situs resmi Cyyrell. Untuk iPhone, pakai Safari lalu Tambahkan ke Layar Utama."
            : "Kalau tombol pasang tidak muncul otomatis: pastikan kamu membuka link lewat browser Chrome/Edge (Android) atau Safari (iPhone), bukan browser di dalam aplikasi WhatsApp/Instagram/TikTok, dan jangan pakai mode incognito. Setelah terpasang, buka aplikasi dari ikon di layar utama."}
        </p>
      </section>

      <section className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-xs text-muted">
          {isAdmin ? "Mau pasang aplikasi toko untuk pembeli?" : "Kamu admin? Pasang panel admin juga."}
        </p>
        <Link
          href={isAdmin ? "/pasang?app=store" : "/pasang?app=admin"}
          className="btn-soft px-4 py-2 text-xs"
        >
          {isAdmin ? "Pasang Cyyrell Store" : "Pasang Cyyrell Admin"}
        </Link>
      </section>
    </main>
  );
}

const stepsApk = [
  "Tap tombol \"Download APK Admin\" di atas.",
  "Buka file cyyrell-admin.apk yang sudah terunduh (cek notifikasi atau folder Download).",
  "Kalau diminta, izinkan \"Instal aplikasi tidak dikenal\" untuk browser/file manager.",
  "Tap Instal, lalu buka aplikasi Cyyrell Admin dan login pakai akun admin.",
];

const stepsAndroid = [
  "Buka link ini di Chrome atau Edge (bukan browser dalam aplikasi seperti WhatsApp/Instagram).",
  "Tap menu ⋮ di kanan atas browser.",
  'Pilih "Instal aplikasi" atau "Tambahkan ke layar utama".',
  'Konfirmasi "Instal" — ikon Cyyrell muncul di layar utama.',
];

const stepsIos = [
  "Buka link ini di Safari (bukan browser dalam aplikasi seperti WhatsApp/Instagram).",
  "Tap tombol Bagikan (ikon kotak dengan panah ke atas).",
  'Pilih "Tambahkan ke Layar Utama".',
  'Tap "Tambah" — ikon Cyyrell muncul di layar utama.',
];
