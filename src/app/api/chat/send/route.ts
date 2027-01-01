import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_ADMIN, TOPIC_ADMIN } from "@/lib/realtime";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/security";

export const dynamic = "force-dynamic";

/** POST /api/chat/send { token, message, buyer_name?, buyer_email?, invoice_code? } */
export async function POST(req: Request) {
  try {
    const limit = await rateLimit(`chat-send:${clientIp(req)}`, 20, 60);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const body = await req.json().catch(() => null);
    const token = String(body?.token ?? "").trim();
    const message = String(body?.message ?? "").trim();
    if (token.length < 16) return NextResponse.json({ ok: false, error: "TOKEN_INVALID" }, { status: 400 });
    if (!message || message.length > 2000)
      return NextResponse.json({ ok: false, error: "MESSAGE_INVALID" }, { status: 400 });

    const db = supabaseAdmin();
    let { data: room } = await db
      .from("chat_rooms")
      .select("id,unread_admin_count")
      .eq("session_token", token)
      .maybeSingle();

    const name = String(body?.buyer_name ?? "").trim().slice(0, 60);
    const email = String(body?.buyer_email ?? "").trim().toLowerCase().slice(0, 120);
    const invoice = String(body?.invoice_code ?? "").trim().toUpperCase().slice(0, 40);

    if (!room) {
      const { data, error } = await db
        .from("chat_rooms")
        .insert({
          session_token: token,
          buyer_name: name || null,
          buyer_email: email || null,
          invoice_code: invoice || null,
          unread_admin_count: 1,
          last_message_at: new Date().toISOString(),
        })
        .select("id,unread_admin_count")
        .single();
      if (error) throw error;
      room = data;
    } else {
      const patch: Record<string, unknown> = {
        unread_admin_count: (room.unread_admin_count ?? 0) + 1,
        last_message_at: new Date().toISOString(),
      };
      if (name) patch.buyer_name = name;
      if (email) patch.buyer_email = email;
      if (invoice) patch.invoice_code = invoice;
      await db.from("chat_rooms").update(patch).eq("id", room.id);
    }

    const { data: msg, error: mErr } = await db
      .from("chat_messages")
      .insert({ room_id: room.id, sender_role: "BUYER", message })
      .select("id,sender_role,message,is_read,created_at")
      .single();
    if (mErr) throw mErr;

    await broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "new_chat" });

    return NextResponse.json({ ok: true, message: msg });
  } catch (e) {
    console.error("POST /api/chat/send", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
