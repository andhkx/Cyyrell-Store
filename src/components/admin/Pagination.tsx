"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";

export default function Pagination({
  page,
  total,
  perPage = 10,
  onChange,
  label = "data",
}: {
  page: number;
  total: number;
  perPage?: number;
  onChange: (page: number) => void;
  label?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const current = Math.min(Math.max(1, page), pages);
  const from = total === 0 ? 0 : (current - 1) * perPage + 1;
  const to = Math.min(total, current * perPage);

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
      <p className="text-[11px] text-muted">
        {total === 0 ? `Tidak ada ${label}` : `${from}–${to} dari ${total} ${label}`}
      </p>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(current - 1)}
          disabled={current <= 1}
          className="btn-soft flex items-center gap-1 px-3 py-1.5 text-[11px] disabled:opacity-40"
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft size={13} /> Sebelumnya
        </button>
        <span className="text-[11px] font-bold text-ink">
          {current} / {pages}
        </span>
        <button
          onClick={() => onChange(current + 1)}
          disabled={current >= pages}
          className="btn-soft flex items-center gap-1 px-3 py-1.5 text-[11px] disabled:opacity-40"
          aria-label="Halaman berikutnya"
        >
          Berikutnya <ChevronRight size={13} />
        </button>
      </div>
    </div>
  );
}
