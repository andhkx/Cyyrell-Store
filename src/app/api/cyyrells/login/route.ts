import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  ADMIN_TTL_MS,
  createSessionToken,
  timingSafeEqualStr,
} from "@/lib/admin";

export const dynamic = "force-dynamic";

// Simple in-memory rate limit per IP (best-effort on serverless instances).
const attempts = new Map<string, { count: number; until: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local";
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const now = Date.now();
    const rec = attempts.get(ip);
    if (rec && rec.until > now && rec.count >= MAX_ATTEMPTS) {
      return NextResponse.json(
        { ok: false, error: "TOO_MANY_ATTEMPTS", retry_in: Math.ceil((rec.until - now) / 1000) },
        { status: 429 },
      );
    }

    const body = await req.json().catch(() => null);
    const username = String(body?.username ?? "").trim();
    const password = String(body?.password ?? "");
    const expectedUser = process.env.ADMIN_USERNAME;
    const expectedPass = process.env.ADMIN_PASSWORD;

    if (!expectedUser || !expectedPass) {
      return NextResponse.json({ ok: false, error: "ADMIN_NOT_CONFIGURED" }, { status: 500 });
    }

    const userOk = username.length > 0 && timingSafeEqualStr(username, expectedUser);
    const passOk = password.length > 0 && timingSafeEqualStr(password, expectedPass);
    const ok = userOk && passOk;
    if (!ok) {
      if (!rec || rec.until <= now) attempts.set(ip, { count: 1, until: now + WINDOW_MS });
      else rec.count += 1;
      return NextResponse.json({ ok: false, error: "INVALID_PASSWORD" }, { status: 401 });
    }

    attempts.delete(ip);
    const token = await createSessionToken();
    const res = NextResponse.json({ ok: true });
    res.cookies.set(ADMIN_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: Math.floor(ADMIN_TTL_MS / 1000),
    });
    return res;
  } catch (e) {
    console.error("POST /api/cyyrells/login", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
