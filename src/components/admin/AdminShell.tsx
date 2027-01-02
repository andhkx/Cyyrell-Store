"use client";
import { createContext, useContext, useEffect, useState, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Package,
  Settings as SettingsIcon,
  Volume2,
  RefreshCw,
  VolumeX,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { EVENT_ADMIN, TOPIC_ADMIN } from "@/lib/realtime";
import {
  fireNotification,
  isChimeMuted,
  notificationPermission,
  playChime,
  requestNotificationPermission,
  setChimeMuted,
} from "@/lib/notify";
import InstallAppButton from "@/components/InstallAppButton";
import { APK_FILE, APK_URL, APK_VERSION, isNewerVersion } from "@/lib/apk";

const AdminRefreshContext = createContext(0);

/** Refresh key dari realtime & polling admin; dipakai tiap halaman admin. */
export function useAdminRefresh() {
  return useContext(AdminRefreshContext);
}

const NAV: Array<{ href: string; label: string; icon: React.ReactNode }> = [
  { href: "/cyyrell/ringkasan", label: "Ringkasan", icon: <LayoutDashboard size={15} /> },
  { href: "/cyyrell/pesanan", label: "Pesanan", icon: <ClipboardList size={15} /> },
  { href: "/cyyrell/produk", label: "Produk", icon: <Package size={15} /> },
  { href: "/cyyrell/stok", label: "Stok Kode", icon: <KeyRound size={15} /> },
  { href: "/cyyrell/chat", label: "Live Chat", icon: <MessageSquare size={15} /> },
  { href: "/cyyrell/pengaturan", label: "Pengaturan", icon: <SettingsIcon size={15} /> },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [refreshKey, setRefreshKey] = useState(0);
  const [muted, setMuted] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>("default");
  const [apkInstalled, setApkInstalled] = useState<string | null>(null);
  const apkModeRef = useRef(false);

  useEffect(() => {
    // Di APK, NotifyService (native) sudah mengabari notifikasi semua event.
    // Jadi jalur web tidak perlu memicu notifikasi kedua (anti-dobel).
    apkModeRef.current = typeof navigator !== "undefined" && /CyyrellAdminApp\//.test(navigator.userAgent);
    setMuted(isChimeMuted());
    setNotifPerm(notificationPermission());
    const onMute = () => setMuted(isChimeMuted());
    window.addEventListener("cyy-chime-muted", onMute);
    return () => window.removeEventListener("cyy-chime-muted", onMute);
  }, []);

  // Cek versi APK yang terpasang (lewat UA WebView) vs versi terbaru.
  useEffect(() => {
    try {
      const m = navigator.userAgent.match(/CyyrellAdminApp\/([0-9.]+)/);
      if (m && isNewerVersion(APK_VERSION, m[1])) setApkInstalled(m[1]);
    } catch {
      // abaikan
    }
  }, []);

  // Realtime admin events + polling fallback
  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb
      .channel(TOPIC_ADMIN)
      .on("broadcast", { event: EVENT_ADMIN }, (msg) => {
        const type = (msg.payload as { type?: string } | undefined)?.type;
        setRefreshKey((k) => k + 1);
        if (type === "new_order") {
          playChime("admin");
          if (!apkModeRef.current) fireNotification(
            "Pesanan Baru — Cyyrell Store",
            "Ada pesanan baru masuk. Cek halaman Pesanan.",
            "/cyyrell/pesanan",
            "cyy-admin-order",
          );
        } else if (type === "new_proof") {
          playChime("admin");
          if (!apkModeRef.current) fireNotification(
            "Bukti Pembayaran Baru",
            "Pembeli mengunggah bukti pembayaran. Segera verifikasi.",
            "/cyyrell/pesanan",
            "cyy-admin-proof",
          );
        } else if (type === "new_chat") {
          playChime("admin");
          if (!apkModeRef.current) fireNotification(
            "Pesan Chat Baru",
            "Ada pesan baru dari pembeli di Live Chat.",
            "/cyyrell/chat",
            "cyy-admin-chat",
          );
        }
      })
      .subscribe();

    const poll = setInterval(() => {
      if (document.visibilityState === "visible") setRefreshKey((k) => k + 1);
    }, 25000);

    return () => {
      clearInterval(poll);
      sb.removeChannel(ch);
    };
  }, []);

  const toggleNotif = async () => {
    if (notifPerm === "granted") {
      fireNotification(
        "Notifikasi Aktif",
        "Notifikasi Cyyrell Admin sudah menyala.",
        "/cyyrell/ringkasan",
        "cyy-test",
      );
      return;
    }
    await requestNotificationPermission();
    setNotifPerm(notificationPermission());
  };

  const logout = async () => {
    await fetch("/api/cyyrell/logout", { method: "POST" });
    router.replace("/cyyrell-login");
    router.refresh();
  };

  return (
    <AdminRefreshContext.Provider value={refreshKey}>
      <main className="mx-auto min-h-dvh w-full max-w-6xl px-4 pb-20 pt-5 md:px-8">
        <header className="reveal flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-2xl border border-line bg-surface-soft">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/icon-192.png" alt="Cyyrell Store" className="h-full w-full object-cover" />
            </span>
            <div className="leading-tight">
              <h1 className="text-base font-extrabold text-ink">Panel Admin</h1>
              <p className="text-[11px] text-muted">Cyyrell Store</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {apkInstalled ? (
              <a
                href={APK_URL}
                download={APK_FILE}
                title={`Update APK v${APK_VERSION} tersedia`}
                className="flex items-center gap-1.5 rounded-full border border-[#f4d29a] bg-[#fff0d9] px-3 py-1.5 text-[11px] font-bold text-[#8a5a00]"
              >
                <RefreshCw size={13} /> Update APK
              </a>
            ) : null}
            <InstallAppButton compact app="admin" />
            <button
              onClick={toggleNotif}
              title={notifPerm === "granted" ? "Notifikasi aktif" : "Aktifkan notifikasi"}
              aria-label="Notifikasi"
              className="btn-soft grid h-9 w-9 place-items-center !p-0"
            >
              {notifPerm === "granted" ? <Bell size={15} /> : <BellOff size={15} />}
            </button>
            <button
              onClick={() => setChimeMuted(!muted)}
              title={muted ? "Nyalakan suara notifikasi" : "Matikan suara notifikasi"}
              aria-label="Suara notifikasi"
              className="btn-soft grid h-9 w-9 place-items-center !p-0"
            >
              {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
            <button onClick={logout} className="btn-soft flex items-center gap-1.5 px-3.5 py-2 text-xs">
              <LogOut size={14} /> Keluar
            </button>
          </div>
        </header>

        <nav className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
          {NAV.map((t) => {
            const active = pathname === t.href;
            return (
              <Link
                key={t.href}
                href={t.href}
                prefetch
                aria-current={active ? "page" : undefined}
                className={`press flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-accent text-white shadow-pink"
                    : "border border-line bg-surface-soft text-muted hover:-translate-y-0.5 hover:text-ink"
                }`}
              >
                {t.icon}
                {t.label}
              </Link>
            );
          })}
        </nav>

        <section key={pathname} className="admin-page mt-5">
          {children}
        </section>
      </main>
    </AdminRefreshContext.Provider>
  );
}
