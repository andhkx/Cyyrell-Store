"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
import type { AdminTab } from "@/components/admin/types";
import dynamic from "next/dynamic";
import InstallAppButton from "@/components/InstallAppButton";

const tabLoading = () => <div className="skeleton h-48 rounded-3xl" />;
// Tab admin dipisah per-chunk, baru diunduh saat dibuka.
const OverviewTab = dynamic(() => import("@/components/admin/OverviewTab"), { ssr: false, loading: tabLoading });
const OrdersTab = dynamic(() => import("@/components/admin/OrdersTab"), { ssr: false, loading: tabLoading });
const ProductsTab = dynamic(() => import("@/components/admin/ProductsTab"), { ssr: false, loading: tabLoading });
const CodesTab = dynamic(() => import("@/components/admin/CodesTab"), { ssr: false, loading: tabLoading });
const ChatsTab = dynamic(() => import("@/components/admin/ChatsTab"), { ssr: false, loading: tabLoading });
const SettingsTab = dynamic(() => import("@/components/admin/SettingsTab"), { ssr: false, loading: tabLoading });

const TABS: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Ringkasan", icon: <LayoutDashboard size={15} /> },
  { id: "orders", label: "Pesanan", icon: <ClipboardList size={15} /> },
  { id: "products", label: "Produk", icon: <Package size={15} /> },
  { id: "codes", label: "Stok Kode", icon: <KeyRound size={15} /> },
  { id: "chats", label: "Live Chat", icon: <MessageSquare size={15} /> },
  { id: "settings", label: "Pengaturan", icon: <SettingsIcon size={15} /> },
];

export default function AdminPage() {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [refreshKey, setRefreshKey] = useState(0);
  const [muted, setMuted] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>("default");
  const tabRef = useRef<AdminTab>("overview");

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  useEffect(() => {
    setMuted(isChimeMuted());
    setNotifPerm(notificationPermission());
    const onMute = () => setMuted(isChimeMuted());
    window.addEventListener("cyy-chime-muted", onMute);
    return () => window.removeEventListener("cyy-chime-muted", onMute);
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
          fireNotification("Pesanan Baru — Cyyrell Store", "Ada pesanan baru masuk. Cek tab Pesanan.", "/cyyrell", "cyy-admin-order");
        } else if (type === "new_proof") {
          playChime("admin");
          fireNotification("Bukti Pembayaran Baru", "Pembeli mengunggah bukti pembayaran. Segera verifikasi.", "/cyyrell", "cyy-admin-proof");
        } else if (type === "new_chat") {
          playChime("admin");
          fireNotification("Pesan Chat Baru", "Ada pesan baru dari pembeli di Live Chat.", "/cyyrell", "cyy-admin-chat");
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
      fireNotification("Notifikasi Aktif", "Notifikasi Cyyrell Admin sudah menyala.", "/cyyrell", "cyy-test");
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
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
              tab === t.id
                ? "bg-accent text-white shadow-pink"
                : "border border-line bg-surface-soft text-muted hover:text-ink"
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </nav>

      <section className="mt-5">
        {tab === "overview" && <OverviewTab refreshKey={refreshKey} onNavigate={setTab} />}
        {tab === "orders" && <OrdersTab refreshKey={refreshKey} />}
        {tab === "products" && <ProductsTab refreshKey={refreshKey} />}
        {tab === "codes" && <CodesTab refreshKey={refreshKey} />}
        {tab === "chats" && <ChatsTab refreshKey={refreshKey} />}
        {tab === "settings" && <SettingsTab refreshKey={refreshKey} />}
      </section>
    </main>
  );
}
