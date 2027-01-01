import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  broadcast,
  EVENT_ADMIN,
  EVENT_CHAT,
  topicChat,
  TOPIC_ADMIN,
} from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const room_id = String(body?.room_id ?? "");
    const message = String(body?.message ?? "").trim();
    if (!room_id) return NextResponse.json({ ok: false, error: "ROOM_REQUIRED" }, { status: 400 });
    if (!message || message.length > 2000)
      return NextResponse.json({ ok: false, error: "MESSAGE_INVALID" }, { status: 400 });

    const db = supabaseAdmin();
    const { data: room, error: rErr } = await db
      .from("chat_rooms")
      .select("id,session_token,unread_buyer_count")
      .eq("id", room_id)
      .maybeSingle();
    if (rErr) throw rErr;
    if (!room) return NextResponse.json({ ok: false, error: "ROOM_NOT_FOUND" }, { status: 404 });

    const { data: msg, error: mErr } = await db
      .from("chat_messages")
      .insert({ room_id, sender_role: "ADMIN", message })
      .select("id,sender_role,message,is_read,created_at")
      .single();
    if (mErr) throw mErr;

    await db
      .from("chat_rooms")
      .update({
        unread_buyer_count: (room.unread_buyer_count ?? 0) + 1,
        last_message_at: new Date().toISOString(),
        unread_admin_count: 0,
      })
      .eq("id", room_id);

    await Promise.all([
      broadcast(topicChat(room.session_token), EVENT_CHAT, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "chat_update" }),
    ]);

    return NextResponse.json({ ok: true, message: msg });
  } catch (e) {
    console.error("POST /api/cyyrells/chats/reply", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
