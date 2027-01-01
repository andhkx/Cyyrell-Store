import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  ADMIN_TTL_MS,
  createSessionToken,
  timingSafeEqualStr,
} from "@/lib/admin";
import { clientIp, rateLimit, sha256Hex, verifyTurnstile } from "@/lib/security";

export const dynamic = "force-dynamic";

function loginLimited(retryIn: number) {
  const wait = Math.max(1, retryIn);
  return NextResponse.json(
    { ok: false, error: "TOO_MANY_ATTEMPTS", retry_in: wait },
    { status: 429, headers: { "Retry-After": String(wait) } },
  );
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);

    // Rate limit terpusat di DB: tahan brute force lintas IP/isolate.
    const ipLimit = await rateLimit(`admin-login:ip:${ip}`, 20, 600);
    if (!ipLimit.ok) return loginLimited(ipLimit.retryAfter);

    const body = await req.json().catch(() => null);
    const username = String(body?.username ?? "").trim().slice(0, 80);
    const password = String(body?.password ?? "").slice(0, 200);

    if (username) {
      const userLimit = await rateLimit(`admin-login:user:${username.toLowerCase()}`, 12, 600);
      if (!userLimit.ok) return loginLimited(userLimit.retryAfter);
    }

    const human = await verifyTurnstile(body?.turnstileToken, ip);
    if (!human) return NextResponse.json({ ok: false, error: "TURNSTILE_FAILED" }, { status: 400 });

    const expectedUser = process.env.ADMIN_USERNAME;
    const expectedPass = process.env.ADMIN_PASSWORD;
    if (!expectedUser || !expectedPass) {
      return NextResponse.json({ ok: false, error: "ADMIN_NOT_CONFIGURED" }, { status: 500 });
    }

    // Hash dulu supaya perbandingan selalu panjang sama (tidak bocor panjang password).
    const [uHash, euHash, pHash, epHash] = await Promise.all([
      sha256Hex(username),
      sha256Hex(expectedUser),
      sha256Hex(password),
      sha256Hex(expectedPass),
    ]);
    const ok =
      username.length > 0 &&
      password.length > 0 &&
      timingSafeEqualStr(uHash, euHash) &&
      timingSafeEqualStr(pHash, epHash);
    if (!ok) {
      return NextResponse.json({ ok: false, error: "INVALID_PASSWORD" }, { status: 401 });
    }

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
    console.error("POST /api/cyyrell/login", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
