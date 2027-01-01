import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** IP klien dari Cloudflare; fallback ke header proxy standar. */
export function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local";
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Rate limit atomik di Postgres (lintas isolate). Fail-open kalau DB error agar toko tetap jalan. */
export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ ok: boolean; retryAfter: number }> {
  try {
    const db = supabaseAdmin();
    const hashed = await sha256Hex(key);
    const { data, error } = await db.rpc("check_rate_limit", {
      p_key: hashed,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("rateLimit", error.message);
      return { ok: true, retryAfter: 0 };
    }
    const row = (Array.isArray(data) ? data[0] : data) as
      | { allowed?: boolean; retry_after?: number }
      | null;
    return { ok: !!row?.allowed, retryAfter: Number(row?.retry_after ?? 0) };
  } catch (e) {
    console.error("rateLimit", e);
    return { ok: true, retryAfter: 0 };
  }
}

export function tooManyRequests(retryAfter: number) {
  const wait = Math.max(1, retryAfter);
  return NextResponse.json(
    { ok: false, error: "TOO_MANY_REQUESTS", retry_in: wait },
    { status: 429, headers: { "Retry-After": String(wait) } },
  );
}

/** Verifikasi Cloudflare Turnstile kalau TURNSTILE_SECRET_KEY diset; kalau belum diset = lolos. */
export async function verifyTurnstile(token: unknown, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  const t = typeof token === "string" ? token.trim() : "";
  if (!t || t.length > 4096) return false;
  try {
    const form = new URLSearchParams({ secret, response: t, remoteip: ip });
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(6000),
    });
    const json = (await res.json()) as { success?: boolean };
    return !!json.success;
  } catch (e) {
    console.error("verifyTurnstile", e);
    return false;
  }
}

/** Cocokkan magic bytes gambar (PNG/JPEG/WEBP) supaya file palsu tidak lolos. */
export function sniffImageType(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
    return "image/webp";
  return null;
}
