import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/security";

export const dynamic = "force-dynamic";

/** Body: { token, buyer_name?, buyer_email?, invoice_code? } — creates or updates the chat room for this browser token. */
export async function POST(req: Request) {
  try {
    const limit = await rateLimit(`chat-session:${clientIp(req)}`, 30, 300);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const body = await req.json().catch(() => null);
    const token = String(body?.token ?? "").trim();
    if (token.length < 16 || token.length > 80)
      return NextResponse.json({ ok: false, error: "TOKEN_INVALID" }, { status: 400 });

    const db = supabaseAdmin();
    const { data: existing } = await db
      .from("chat_rooms")
      .select("id,session_token")
      .eq("session_token", token)
      .maybeSingle();

    const patch: Record<string, unknown> = {};
    const name = String(body?.buyer_name ?? "").trim();
    const email = String(body?.buyer_email ?? "").trim().toLowerCase();
    const invoice = String(body?.invoice_code ?? "").trim().toUpperCase();
    if (name) patch.buyer_name = name.slice(0, 60);
    if (email) patch.buyer_email = email.slice(0, 120);
    if (invoice) patch.invoice_code = invoice.slice(0, 40);

    if (existing) {
      if (Object.keys(patch).length) await db.from("chat_rooms").update(patch).eq("id", existing.id);
      return NextResponse.json({ ok: true, room_id: existing.id });
    }
    const { data, error } = await db
      .from("chat_rooms")
      .insert({ session_token: token, ...patch })
      .select("id")
      .single();
    if (error) throw error;
    return NextResponse.json({ ok: true, room_id: data.id });
  } catch (e) {
    console.error("POST /api/chat/session", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
