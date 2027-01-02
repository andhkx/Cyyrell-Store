"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ImagePlus, MessageCircle, Send, X } from "lucide-react";
import { compressImage } from "@/lib/image";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { fireNotification, playChime } from "@/lib/notify";
import { EVENT_CHAT, topicChat } from "@/lib/realtime";

type Msg = {
  id: string;
  sender_role: "BUYER" | "ADMIN";
  message: string;
  created_at: string;
  image_url?: string | null;
};

function getToken(): string {
  let t = localStorage.getItem("cyy_chat_token");
  if (!t || t.length < 16) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    t = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    localStorage.setItem("cyy_chat_token", t);
  }
  return t;
}

function timeShort(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export default function LiveChatWrapper() {
  const pathname = usePathname();
  const hidden = pathname?.startsWith("/cyyrell") ?? false;

  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [unread, setUnread] = useState(0);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [sendError, setSendError] = useState("");
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const openRef = useRef(false);
  const seenRef = useRef<Set<string>>(new Set());
  const firstFetchRef = useRef(true);
  const tokenRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    if (hidden) return;
    setToken(getToken());
  }, [hidden]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const fetchMessages = useCallback(async (notify: boolean) => {
    const t = tokenRef.current;
    if (!t) return;
    try {
      const res = await fetch(`/api/chat/messages?token=${encodeURIComponent(t)}`, { cache: "no-store" });
      const json = await res.json();
      if (!json.ok) return;
      const list = (json.messages ?? []) as Msg[];
      const freshAdmin = list.filter((m) => m.sender_role === "ADMIN" && !seenRef.current.has(m.id));
      const wasFirst = firstFetchRef.current;
      for (const m of list) seenRef.current.add(m.id);
      firstFetchRef.current = false;
      setMessages(list);
      setLoaded(true);
      if (notify && !wasFirst && freshAdmin.length > 0) {
        const shouldAlert = !openRef.current || document.visibilityState === "hidden";
        if (shouldAlert) {
          setUnread((u) => u + freshAdmin.length);
          playChime("user");
          const last = freshAdmin[freshAdmin.length - 1];
          fireNotification("Balasan Admin — Cyyrell Store", last.message.slice(0, 120), pathname || "/", "cyy-chat");
        }
      }
    } catch {
      // ignore poll errors
    }
  }, [pathname]);

  // Open chat panel
  const openPanel = useCallback(() => {
    setOpen(true);
    setUnread(0);
  }, []);

  // External trigger: invoice page passes invoice + email
  useEffect(() => {
    if (hidden) return;
    const onOpen = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as { invoice_code?: string; buyer_email?: string } | undefined;
      if (detail?.invoice_code) localStorage.setItem("cyy_invoice", detail.invoice_code);
      if (detail?.buyer_email) localStorage.setItem("cyy_buyer_email", detail.buyer_email);
      openPanel();
      const t = tokenRef.current;
      if (t) {
        fetch("/api/chat/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: t,
            invoice_code: detail?.invoice_code,
            buyer_email: detail?.buyer_email,
          }),
        }).catch(() => {});
      }
    };
    window.addEventListener("cyy-open-chat", onOpen);
    return () => window.removeEventListener("cyy-open-chat", onOpen);
  }, [hidden, openPanel]);

  // Create/refresh chat room on open
  useEffect(() => {
    if (!open || !token) return;
    fetch("/api/chat/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        invoice_code: localStorage.getItem("cyy_invoice") || undefined,
        buyer_email: localStorage.getItem("cyy_buyer_email") || undefined,
      }),
    }).catch(() => {});
    fetchMessages(false);
  }, [open, token, fetchMessages]);

  // Realtime subscription + polling fallback
  useEffect(() => {
    if (!token || hidden) return;
    const sb = supabaseBrowser();
    const ch = sb
      .channel(topicChat(token))
      .on("broadcast", { event: EVENT_CHAT }, () => {
        fetchMessages(true);
      })
      .subscribe();

    const poll = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      fetchMessages(true);
    }, open ? 6000 : 20000);

    return () => {
      clearInterval(poll);
      sb.removeChannel(ch);
    };
  }, [token, hidden, open, fetchMessages]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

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
    const t = tokenRef.current;
    if (!t || !imageFile || sending) return;
    setSending(true);
    setSendError("");
    try {
      const fd = new FormData();
      fd.append("token", t);
      fd.append("file", imageFile);
      fd.append("caption", text.trim());
      const inv = localStorage.getItem("cyy_invoice");
      const mail = localStorage.getItem("cyy_buyer_email");
      if (inv) fd.append("invoice_code", inv);
      if (mail) fd.append("buyer_email", mail);
      const res = await fetch("/api/chat/image", { method: "POST", body: fd });
      const json = await res.json();
      if (!json.ok) {
        const map: Record<string, string> = {
          FILE_REQUIRED: "Pilih gambar dulu.",
          MIME_NOT_ALLOWED: "Format harus PNG, JPG, atau WEBP.",
          FILE_TOO_LARGE: "Ukuran maksimal 3MB.",
          TOO_MANY_REQUESTS: "Terlalu banyak kirim gambar. Tunggu sebentar.",
        };
        setSendError(map[json.error] ?? "Gagal mengirim gambar. Coba lagi.");
        return;
      }
      const sent = json.message as Msg;
      setText("");
      clearImage();
      setMessages((prev) => [...prev, sent]);
      seenRef.current.add(sent.id);
    } catch {
      setSendError("Koneksi bermasalah. Coba lagi.");
    } finally {
      setSending(false);
    }
  };

  const send = async () => {
    if (imageFile) {
      await sendImage();
      return;
    }
    const t = tokenRef.current;
    const msg = text.trim();
    if (!t || !msg || sending) return;
    setSending(true);
    setSendError("");
    try {
      const res = await fetch("/api/chat/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: t,
          message: msg,
          invoice_code: localStorage.getItem("cyy_invoice") || undefined,
          buyer_email: localStorage.getItem("cyy_buyer_email") || undefined,
        }),
      });
      const json = await res.json();
      if (json.ok && json.message) {
        setText("");
        setMessages((prev) => [...prev, json.message as Msg]);
        seenRef.current.add(json.message.id);
      }
    } catch {
      // ignore
    } finally {
      setSending(false);
    }
  };

  if (hidden) return null;

  return (
    <>
      <button
        onClick={() => (open ? setOpen(false) : openPanel())}
        aria-label="Buka Live Chat"
        className="btn-pink fixed bottom-4 right-4 z-50 grid h-14 w-14 place-items-center shadow-pink"
      >
        {open ? <X size={22} /> : <MessageCircle size={24} />}
        {!open && unread > 0 && (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 380, damping: 28 }}
            className="fixed inset-x-3 bottom-20 z-[55] flex h-[min(72dvh,540px)] flex-col overflow-hidden rounded-3xl border border-line bg-surface-soft shadow-pink md:inset-x-auto md:right-5 md:w-[370px]"
          >
            <div className="flex items-center justify-between bg-surface px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-ink">
                  <MessageCircle size={17} />
                </span>
                <div>
                  <p className="text-sm font-extrabold leading-tight text-ink">Live Chat Admin</p>
                  <p className="text-[11px] text-muted">Biasanya balas dalam beberapa menit</p>
                </div>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Tutup chat" className="text-muted hover:text-ink">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3">
              {!loaded && (
                <div className="space-y-2">
                  <div className="skeleton h-9 w-2/3" />
                  <div className="skeleton ml-auto h-9 w-1/2" />
                  <div className="skeleton h-9 w-3/5" />
                </div>
              )}
              {loaded && messages.length === 0 && (
                <div className="grid h-full place-items-center px-6 text-center">
                  <div>
                    <p className="text-sm font-bold text-ink">Ada kendala pesanan?</p>
                    <p className="mt-1 text-xs leading-5 text-muted">
                      Tulis di sini. Sertakan kode invoice kalau chat dibuka dari halaman pesanan.
                    </p>
                  </div>
                </div>
              )}
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.sender_role === "BUYER" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-[13px] leading-5 ${
                      m.sender_role === "BUYER"
                        ? "rounded-br-md bg-primary text-ink"
                        : "rounded-bl-md border border-line bg-surface text-ink"
                    }`}
                  >
                    {m.image_url ? (
                      <a href={m.image_url} target="_blank" rel="noreferrer" className="block">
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
              ))}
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
                  <img src={imagePreview} alt="Pratinjau foto" className="h-16 w-16 rounded-xl object-cover" />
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
                  title="Kirim foto (mis. bukti pembayaran)"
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
                  placeholder={imageFile ? "Tambah keterangan foto (opsional)..." : "Tulis pesan..."}
                  className="field max-h-24 min-h-[42px] flex-1 resize-none rounded-2xl py-2.5"
                />
                <button
                  onClick={send}
                  disabled={sending || compressing || (!text.trim() && !imageFile)}
                  aria-label="Kirim pesan"
                  className="btn-pink grid h-[42px] w-[42px] shrink-0 place-items-center disabled:opacity-50"
                >
                  <Send size={17} />
                </button>
              </div>
              <p className="mt-1.5 text-[10px] text-muted">
                Foto otomatis dikompres. Riwayat chat dihapus otomatis setelah 7 hari.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
