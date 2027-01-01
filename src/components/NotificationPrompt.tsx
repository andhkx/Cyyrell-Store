"use client";
import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import {
  ensureServiceWorker,
  notificationPermission,
  requestNotificationPermission,
} from "@/lib/notify";

export default function NotificationPrompt() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    ensureServiceWorker();
    const t = setTimeout(() => {
      if (sessionStorage.getItem("cyy_notif_dismissed") === "1") return;
      if (notificationPermission() === "default") setShow(true);
    }, 1800);
    return () => clearTimeout(t);
  }, []);

  if (!show) return null;

  const dismiss = () => {
    sessionStorage.setItem("cyy_notif_dismissed", "1");
    setShow(false);
  };

  return (
    <div className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-sm md:left-auto md:right-4 md:mx-0">
      <div className="card flex items-start gap-3 p-4 shadow-pink">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-accent">
          <Bell size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-ink">Nyalakan Notifikasi?</p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Biar kamu langsung tahu saat kode sudah siap diambil atau admin membalas chat.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={async () => {
                const ok = await requestNotificationPermission();
                if (ok) dismiss();
              }}
              className="btn-pink px-4 py-1.5 text-xs"
            >
              Aktifkan Notifikasi
            </button>
            <button onClick={dismiss} className="btn-soft px-4 py-1.5 text-xs">
              Nanti
            </button>
          </div>
        </div>
        <button onClick={dismiss} aria-label="Tutup" className="text-muted hover:text-ink">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
