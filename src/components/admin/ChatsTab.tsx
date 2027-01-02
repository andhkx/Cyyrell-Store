"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, MessageSquare, Send, X } from "lucide-react";
import type { AdminMessage, AdminRoom } from "./types";
import Pagination from "./Pagination";
import { compressImage } from "@/lib/image";

function timeShort(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" }) +
        " " +
        d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export default function ChatsTab({ refreshKey }: { refreshKey: number }) {
  const [rooms, setRooms] = useState<AdminRoom[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [page, setPage] = useState(1);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [sendError, setSendError] = useState("");
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const selectedRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  const loadRooms = useCallback(async () => {
    try {
      const res = await fetch("/api/cyyrell/chats", { cache: "no-store" });
      const json = await res.json();
      if (json.ok) setRooms(json.rooms ?? []);
    } catch {
      // ignore
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  const loadMessages = useCallback(async (roomId: string, showLoader = false) => {
    if (showLoader) setLoadingMsgs(true);
    try {
      const res = await fetch(`/api/cyyrell/chats/messages?room_id=${encodeURIComponent(roomId)}`, { cache: "no-store" });
      const json = await res.json();
      if (json.ok && selectedRef.current === roomId) {
        setMessages(json.messages ?? []);
        setRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, unread_admin_count: 0 } : r)));
      }
    } catch {
      // ignore
    } finally {
      if (showLoader) setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
    if (selectedRef.current) loadMessages(selectedRef.current);
  }, [loadRooms, loadMessages, refreshKey]);

  const selectRoom = (id: string) => {
    setSelectedId(id);
    setMessages([]);
    loadMessages(id, true);
    setRooms((prev) => prev.map((r) => (r.id === id ? { ...r, unread_admin_count: 0 } : r)));
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const clearImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
    setImageFile(null);
  };

  const pickImage = async (file: File | null) => {
    setSendError("");
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setSendError("Format harus PNG, JPG, atau WEBP.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setSendError("Ukuran gambar terlalu besar (maksimal 20MB).");
      return;
    }
    setCompressing(true);
    try {
      const optimized = await compressImage(file, { maxDim: 1400, maxBytes: 700 * 1024 });
      if (optimized.size > 3 * 1024 * 1024) {
        setSendError("Gambar masih terlalu besar setelah dikompres.");
        return;
      }
      clearImage();
      setImageFile(optimized);
      setImagePreview(URL.createObjectURL(optimized));
    } catch {
      setSendError("Gagal memproses gambar.");
    } finally {
      setCompressing(false);
    }
  };

  const sendImage = async () => {
    const roomId = selectedId;
    if (!roomId || !imageFile || sending) return;
    setSending(true);
    setSendError("");
    try {
      const fd = new FormData();
      fd.append("room_id", roomId);
      fd.append("file", imageFile);
      fd.append("caption", text.trim());
      const res = await fetch("/api/cyyrell/chats/image", { method: "POST", body: fd });
      const json = await res.json();
      if (!json.ok) {
        const map: Record<string, string> = {
          FILE_REQUIRED: "Pilih gambar dulu.",
          MIME_NOT_ALLOWED: "Format harus PNG, JPG, atau WEBP.",
          FILE_TOO_LARGE: "Ukuran maksimal 3MB.",
          ROOM_NOT_FOUND: "Percakapan tidak ditemukan.",
        };
        setSendError(map[json.error] ?? "Gagal mengirim gambar. Coba lagi.");
        return;
      }
      const sent = json.message as AdminMessage;
      setText("");
      clearImage();
      setMessages((prev) => [...prev, sent]);
      setRooms((prev) =>
        prev.map((r) =>
          r.id === roomId
            ? {
                ...r,
                last_message: {
                  message: sent.message || "[Foto]",
                  sender_role: "ADMIN",
                  created_at: sent.created_at,
                },
                last_message_at: sent.created_at,
              }
            : r,
        ),
      );
    } catch {
      setSendError("Koneksi bermasalah saat mengirim gambar.");
    } finally {
      setSending(false);
    }
  };

  const send = async () => {
    if (imageFile) {
      await sendImage();
      return;
    }
    const roomId = selectedId;
    const msg = text.trim();
    if (!roomId || !msg || sending) return;
    setSending(true);
    setSendError("");
    try {
      const res = await fetch("/api/cyyrell/chats/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room_id: roomId, message: msg }),
      });
      const json = await res.json();
      if (json.ok && json.message) {
        setText("");
        setMessages((prev) => [...prev, json.message as AdminMessage]);
        setRooms((prev) =>
          prev.map((r) =>
            r.id === roomId
              ? {
                  ...r,
                  last_message: { message: msg, sender_role: "ADMIN", created_at: json.message.created_at },
                  last_message_at: json.message.created_at,
                }
              : r,
          ),
        );
      }
    } catch {
      setSendError("Koneksi bermasalah. Coba lagi.");
    } finally {
      setSending(false);
    }
  };

  const PER_PAGE = 10;
  const pages = Math.max(1, Math.ceil(rooms.length / PER_PAGE));
  const safePage = Math.min(page, pages);
  const visibleRooms = rooms.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);
  const selectedRoom = rooms.find((r) => r.id === selectedId) ?? null;

  return (
    <div className="grid gap-4 md:grid-cols-[300px_1fr]">
      {/* Room list */}
      <div className="card flex max-h-[300px] flex-col overflow-hidden md:max-h-[600px]">
        <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
            <MessageSquare size={15} /> Percakapan
          </h3>
          <span className="text-[11px] text-muted">{rooms.length} room</span>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loadingRooms && rooms.length === 0 ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="skeleton h-14 rounded-xl" />
              ))}
            </div>
          ) : rooms.length === 0 ? (
            <p className="p-5 text-center text-xs text-muted">Belum ada percakapan masuk.</p>
          ) : (
            visibleRooms.map((r) => (
              <button
                key={r.id}
                onClick={() => selectRoom(r.id)}
                className={`flex w-full items-start gap-2.5 border-b border-line/60 px-3.5 py-3 text-left transition ${
                  selectedId === r.id ? "bg-surface" : "bg-surface-soft hover:bg-surface/60"
                }`}
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-extrabold text-ink">
                  {(r.buyer_name || r.buyer_email || "B").slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-extrabold text-ink">
                      {r.buyer_name || r.buyer_email || "Pembeli"}
                    </p>
                    <span className="shrink-0 text-[10px] text-muted">{timeShort(r.last_message_at)}</span>
                  </div>
                  {r.invoice_code ? <p className="truncate text-[10px] font-semibold text-accent">{r.invoice_code}</p> : null}
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {r.last_message ? `${r.last_message.sender_role === "ADMIN" ? "Kamu: " : ""}${r.last_message.message}` : "Belum ada pesan"}
                  </p>
                </div>
                {r.unread_admin_count > 0 && (
                  <span className="mt-0.5 grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">
                    {r.unread_admin_count}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
        <div className="border-t border-line bg-surface-soft px-3">
          <Pagination page={safePage} total={rooms.length} perPage={PER_PAGE} onChange={setPage} label="percakapan" />
        </div>
      </div>

      {/* Message panel */}
      <div className="card flex h-[520px] flex-col overflow-hidden md:h-[600px]">
        {!selectedRoom ? (
          <div className="grid flex-1 place-items-center px-6 text-center">
            <div>
              <MessageSquare size={28} className="mx-auto text-accent" />
              <p className="mt-2 text-sm font-extrabold text-ink">Pilih percakapan</p>
              <p className="mt-1 text-xs text-muted">Pesan dari pembeli akan muncul di sini. Balasan dikirim realtime ke Live Chat pembeli.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="border-b border-line bg-surface px-4 py-3">
              <p className="text-sm font-extrabold text-ink">{selectedRoom.buyer_name || selectedRoom.buyer_email || "Pembeli"}</p>
              <p className="text-[11px] text-muted">
                {selectedRoom.buyer_email ? `${selectedRoom.buyer_email} · ` : ""}
                {selectedRoom.invoice_code ? `Invoice ${selectedRoom.invoice_code}` : "Tanpa invoice"}
              </p>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto bg-surface-soft p-4">
              {loadingMsgs && messages.length === 0 ? (
                <div className="space-y-2">
                  <div className="skeleton h-9 w-2/3" />
                  <div className="skeleton ml-auto h-9 w-1/2" />
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`flex ${m.sender_role === "ADMIN" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-[13px] leading-5 ${
                        m.sender_role === "ADMIN"
                          ? "rounded-br-md bg-primary text-ink"
                          : "rounded-bl-md border border-line bg-surface text-ink"
                      }`}
                    >
                      {m.image_url ? (
                        <a href={m.image_url} target="_blank" rel="noreferrer" className="mb-1 block">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={m.image_url}
                            alt="Foto dari chat"
                            className="max-h-52 w-full rounded-xl border border-line object-contain"
                          />
                        </a>
                      ) : null}
                      {m.message ? (
                        <p className="whitespace-pre-wrap break-words">{m.message}</p>
                      ) : null}
                      <p className="mt-1 text-right text-[10px] opacity-60">{timeShort(m.created_at)}</p>
                    </div>
                  </div>
                ))
              )}
              <div ref={bottomRef} />
            </div>
            <div className="border-t border-line bg-surface-soft p-3">
              {sendError ? (
                <p className="mb-2 rounded-xl border border-[#e68bbe] bg-[#ffe3ef] px-3 py-2 text-[11px] font-semibold text-[#8a2545]">
                  {sendError}
                </p>
              ) : null}

              {imagePreview ? (
                <div className="mb-2 flex items-start gap-2 rounded-2xl border border-line bg-surface p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imagePreview} alt="Pratinjau foto" className="h-20 w-20 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-ink">Foto siap dikirim</p>
                    <p className="truncate text-[10px] text-muted">
                      {imageFile?.name} · {Math.max(1, Math.round((imageFile?.size ?? 0) / 1024))} KB
                    </p>
                    <button
                      onClick={clearImage}
                      disabled={sending}
                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#8a2545]"
                    >
                      <X size={11} /> Batalkan
                    </button>
                  </div>
                </div>
              ) : null}

              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  e.currentTarget.value = "";
                  void pickImage(picked);
                }}
              />

              <div className="flex items-end gap-2">
                <button
                  onClick={() => imageInputRef.current?.click()}
                  disabled={compressing || sending}
                  aria-label="Kirim foto"
                  title="Kirim foto (otomatis dikompres)"
                  className="btn-soft grid h-[42px] w-[42px] shrink-0 place-items-center disabled:opacity-50"
                >
                  <ImagePlus size={17} />
                </button>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  rows={1}
                  placeholder={imageFile ? "Tambah keterangan foto (opsional)..." : "Balas pesan pembeli..."}
                  className="field max-h-24 min-h-[42px] flex-1 resize-none rounded-2xl py-2.5"
                />
                <button
                  onClick={send}
                  disabled={sending || compressing || (!text.trim() && !imageFile)}
                  className="btn-pink flex h-[42px] shrink-0 items-center gap-1.5 px-4 text-xs"
                >
                  <Send size={14} /> {sending ? "..." : "Kirim"}
                </button>
              </div>
              <p className="mt-1.5 text-[10px] text-muted">
                Foto otomatis dikompres sebelum dikirim. Riwayat chat dihapus otomatis setelah 7 hari.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
