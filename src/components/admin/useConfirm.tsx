"use client";
import { useCallback, useState, type ReactNode } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";
import Portal from "./Portal";

export type ConfirmOptions = {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "pink" | "danger";
};

/**
 * Pengganti window.confirm dengan modal bergaya Cyyrell.
 * Pakai: const [confirmEl, ask] = useConfirm();
 *       if (!(await ask({ title: "ACC pesanan?" }))) return;
 */
export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const [resolver, setResolver] = useState<((value: boolean) => void) | null>(null);

  const ask = useCallback(
    (next: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setOpts(next);
        setResolver(() => resolve);
      }),
    [],
  );

  const close = (value: boolean) => {
    resolver?.(value);
    setResolver(null);
    setOpts(null);
  };

  const tone = opts?.tone ?? "pink";
  const element: ReactNode = opts ? (
    <Portal>
    <div
      className="sheet-backdrop z-[70] grid place-items-center p-4"
      onClick={() => close(false)}
      role="presentation"
    >
      <div
        className="card w-full max-w-sm p-5"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={opts.title}
      >
        <div className="flex items-start gap-3">
          <span
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
              tone === "danger" ? "bg-[#ffe3ea] text-[#8a2545]" : "bg-primary text-ink"
            }`}
          >
            {tone === "danger" ? <AlertTriangle size={18} /> : <HelpCircle size={18} />}
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold leading-tight text-ink">{opts.title}</h3>
            {opts.message ? (
              <div className="mt-1 text-[11px] leading-5 text-muted">{opts.message}</div>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button onClick={() => close(false)} className="btn-soft flex-1 py-2.5 text-xs">
            {opts.cancelLabel ?? "Batal"}
          </button>
          <button
            onClick={() => close(true)}
            className={`flex-1 rounded-full py-2.5 text-xs font-bold text-white transition ${
              tone === "danger" ? "bg-[#d6607e] hover:bg-[#bf4f6c]" : "bg-accent hover:bg-accent/90"
            }`}
          >
            {opts.confirmLabel ?? "Lanjut"}
          </button>
        </div>
      </div>
    </div>
    </Portal>
  ) : null;

  return [element, ask] as const;
}
