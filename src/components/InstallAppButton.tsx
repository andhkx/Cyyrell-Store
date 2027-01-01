"use client";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { ensureServiceWorker } from "@/lib/notify";

type PromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function InstallAppButton({
  compact = false,
  app = "store",
}: {
  compact?: boolean;
  app?: "store" | "admin";
}) {
  const [promptEvent, setPromptEvent] = useState<PromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    ensureServiceWorker();
    if (window.matchMedia("(display-mode: standalone)").matches) setInstalled(true);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as PromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  const install = async () => {
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice.catch(() => null);
        if (choice?.outcome === "accepted") setInstalled(true);
      } catch {
        // prompt dibatalkan / tidak tersedia
      }
      setPromptEvent(null);
      return;
    }
    // Browser tidak memberi prompt otomatis (mis. iOS / browser dalam aplikasi):
    // arahkan ke halaman panduan + link pasang.
    window.location.assign(`/pasang?app=${app}`);
  };

  return (
    <button
      onClick={install}
      title="Tambahkan ke layar utama"
      aria-label="Tambahkan ke layar utama"
      className={
        compact
          ? "btn-soft grid h-9 w-9 place-items-center !p-0"
          : "btn-soft flex items-center gap-1.5 px-3.5 py-2 text-xs"
      }
    >
      <Download size={15} />
      {!compact && <span className="hidden sm:inline">Pasang App</span>}
    </button>
  );
}
