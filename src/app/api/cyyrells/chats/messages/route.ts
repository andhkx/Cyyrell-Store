import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** GET /api/cyyrells/chats/messages?room_id=... — admin opens room; marks buyer messages read. */
export async function GET(req: Request) {
  try {
    const roomId = new URL(req.url).searchParams.get("room_id") ?? "";
    if (!roomId) return NextResponse.json({ ok: false, error: "ROOM_REQUIRED" }, { status: 400 });

    const db = supabaseAdmin();
    const { data: room, error: rErr } = await db
      .from("chat_rooms")
      .select("id,buyer_name,buyer_email,invoice_code,last_message_at,unread_admin_count,created_at")
      .eq("id", roomId)
      .maybeSingle();
    if (rErr) throw rErr;
    if (!room) return NextResponse.json({ ok: false, error: "ROOM_NOT_FOUND" }, { status: 404 });

    const { data: messages, error: mErr } = await db
      .from("chat_messages")
      .select("id,sender_role,message,is_read,created_at")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .limit(500);
    if (mErr) throw mErr;

    if ((room.unread_admin_count ?? 0) > 0) {
      await db.from("chat_rooms").update({ unread_admin_count: 0 }).eq("id", roomId);
    }
    await db
      .from("chat_messages")
      .update({ is_read: true })
      .eq("room_id", roomId)
      .eq("sender_role", "BUYER")
      .eq("is_read", false);

    return NextResponse.json({ ok: true, room: { ...room, unread_admin_count: 0 }, messages: messages ?? [] });
  } catch (e) {
    console.error("GET /api/cyyrells/chats/messages", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
