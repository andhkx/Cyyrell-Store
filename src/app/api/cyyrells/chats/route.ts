import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = supabaseAdmin();
    const { data: rooms, error } = await db
      .from("chat_rooms")
      .select("id,buyer_name,buyer_email,invoice_code,last_message_at,unread_admin_count,created_at")
      .order("last_message_at", { ascending: false })
      .limit(200);
    if (error) throw error;

    const ids = (rooms ?? []).map((r) => r.id);
    const lastMsg: Record<string, { message: string; sender_role: string; created_at: string }> = {};
    if (ids.length) {
      const { data: msgs } = await db
        .from("chat_messages")
        .select("room_id,sender_role,message,created_at")
        .in("room_id", ids)
        .order("created_at", { ascending: false })
        .limit(600);
      for (const m of msgs ?? []) {
        if (!lastMsg[m.room_id]) {
          lastMsg[m.room_id] = {
            message: m.message,
            sender_role: m.sender_role,
            created_at: m.created_at,
          };
        }
      }
    }

    return NextResponse.json({
      ok: true,
      rooms: (rooms ?? []).map((r) => ({ ...r, last_message: lastMsg[r.id] ?? null })),
    });
  } catch (e) {
    console.error("GET /api/cyyrells/chats", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
