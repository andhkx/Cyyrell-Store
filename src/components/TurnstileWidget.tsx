"use client";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { TURNSTILE_SITE_KEY } from "@/lib/site";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove?: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** Widget Cloudflare Turnstile dengan tampilan selalu terlihat dan status loading/error yang jelas. */
export default function TurnstileWidget({
  onToken,
  theme = "light",
}: {
  onToken: (token: string) => void;
  theme?: "light" | "dark" | "auto";
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !ref.current) return;
    let widgetId: string | undefined;
    let cancelled = false;
    setStatus("loading");

    const render = () => {
      if (cancelled || !ref.current || !window.turnstile) return;
      try {
        ref.current.innerHTML = "";
        widgetId = window.turnstile.render(ref.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme,
          language: "id",
          appearance: "always",
          size: "flexible",
          retry: "auto",
          callback: (token: string) => {
            setStatus("ready");
            onToken(token);
          },
          "expired-callback": () => {
            setStatus("loading");
            onToken("");
          },
          "error-callback": () => {
            setStatus("error");
            onToken("");
          },
          "timeout-callback": () => {
            setStatus("error");
            onToken("");
          },
        });
        setStatus("ready");
      } catch {
        setStatus("error");
      }
    };

    if (window.turnstile) render();
    else {
      let script = document.querySelector<HTMLScriptElement>("script[data-cyy-turnstile]");
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset.cyyTurnstile = "1";
        script.addEventListener("error", () => setStatus("error"));
        document.head.appendChild(script);
      }
      if (window.turnstile) render();
      else if (script.dataset.loaded === "1") render();
      else
        script.addEventListener("load", () => {
          if (script) script.dataset.loaded = "1";
          render();
        });
    }

    return () => {
      cancelled = true;
      try {
        if (widgetId && window.turnstile?.remove) window.turnstile.remove(widgetId);
      } catch {
        // ignore
      }
    };
  }, [onToken, theme, attempt]);

  if (!TURNSTILE_SITE_KEY) return null;

  return (
    <div className="rounded-2xl border border-line bg-surface-soft p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-extrabold text-ink">
          <ShieldCheck size={13} className="text-accent" /> Verifikasi Keamanan
        </p>
        <span
          className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
            status === "error"
              ? "bg-[#ffe3ea] text-[#8a2545]"
              : status === "loading"
                ? "bg-[#fff0d9] text-[#8a5a00]"
                : "bg-[#dff7e6] text-[#146c37]"
          }`}
        >
          {status === "error" ? "Gagal dimuat" : status === "loading" ? "Memuat..." : "Cloudflare Turnstile"}
        </span>
      </div>
      <div
        ref={ref}
        className="mt-2 flex min-h-[78px] w-full items-center justify-center overflow-hidden rounded-xl bg-white"
      />
      {status === "loading" ? (
        <p className="mt-1.5 text-center text-[10px] text-muted">Memuat widget Cloudflare Turnstile...</p>
      ) : null}
      {status === "error" ? (
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="text-[10px] font-semibold leading-4 text-[#8a2545]">
            Widget gagal dimuat. Cek koneksi lalu coba lagi.
          </p>
          <button
            type="button"
            onClick={() => setAttempt((a) => a + 1)}
            className="btn-soft shrink-0 px-2.5 py-1 text-[10px]"
          >
            Coba Lagi
          </button>
        </div>
      ) : null}
    </div>
  );
}
