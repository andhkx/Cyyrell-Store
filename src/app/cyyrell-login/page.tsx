"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import HeartOutlineLoader from "@/components/HeartOutlineLoader";
import TurnstileWidget from "@/components/TurnstileWidget";

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password || loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/cyyrell/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password, turnstileToken }),
      });
      const json = await res.json();
      if (!json.ok) {
        if (json.error === "TOO_MANY_ATTEMPTS") {
          setError(`Terlalu banyak percobaan. Coba lagi dalam ${json.retry_in ?? 60} detik.`);
        } else if (json.error === "INVALID_PASSWORD") {
          setError("Username atau password salah. Coba lagi.");
        } else {
          setError("Login gagal. Coba lagi.");
        }
        setTurnstileToken("");
        setTurnstileKey((k) => k + 1);
        return;
      }
      router.replace("/cyyrell");
      router.refresh();
    } catch {
      setError("Koneksi bermasalah. Coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="card reveal w-full max-w-sm p-6">
        <div className="mx-auto grid h-14 w-14 place-items-center overflow-hidden rounded-2xl border border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/icon-192.png" alt="Cyyrell Store" className="h-full w-full object-cover" />
        </div>
        <h1 className="mt-4 text-center text-xl font-extrabold text-ink">Cyyrell Admin</h1>
        <p className="mt-1 text-center text-xs leading-5 text-muted">
          Masuk dengan username & password admin untuk mengelola pesanan, stok kode, dan Live Chat.
        </p>

        <form onSubmit={submit} className="mt-5 space-y-3">
          <div>
            <label htmlFor="admin-username" className="mb-1.5 block text-xs font-bold text-ink">
              Username Admin
            </label>
            <input
              id="admin-username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username"
              className="field"
            />
          </div>
          <div>
            <label htmlFor="admin-password" className="mb-1.5 block text-xs font-bold text-ink">
              Password Admin
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="field pr-11"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? "Sembunyikan password" : "Tampilkan password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
              >
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <TurnstileWidget key={turnstileKey} onToken={setTurnstileToken} />

          {error ? (
            <p className="rounded-xl border border-[#e68bbe] bg-[#ffe3ef] px-3 py-2 text-xs font-semibold text-[#8a2545]">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={loading || !username.trim() || !password}
            className="btn-pink flex w-full items-center justify-center gap-2 py-3 text-sm"
          >
            {loading ? <HeartOutlineLoader size={20} /> : <ShieldCheck size={16} />}
            {loading ? "Memeriksa..." : "Masuk ke Panel Admin"}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] text-muted">
          Halaman ini khusus admin. Pembeli tidak perlu login.
        </p>
        <Link
          href="/pasang?app=admin"
          className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-bold text-accent hover:underline"
        >
          Pasang aplikasi admin di layar utama
        </Link>
      </div>
    </main>
  );
}
