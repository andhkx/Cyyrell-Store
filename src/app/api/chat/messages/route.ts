import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/security";

export const dynamic = "force-dynamic";

/** GET /api/chat/messages?token=... — buyer polls room messages; marks admin messages read. */
export async function GET(req: Request) {
  try {
    const limit = await rateLimit(`chat-read:${clientIp(req)}`, 240, 300);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const token = (new URL(req.url).searchParams.get("token") ?? "").trim();
    if (!token) return NextResponse.json({ ok: true, messages: [], unread: 0 });

    const db = supabaseAdmin();
    const { data: room } = await db
      .from("chat_rooms")
      .select("id,unread_buyer_count")
      .eq("session_token", token)
      .maybeSingle();
    if (!room) return NextResponse.json({ ok: true, messages: [], unread: 0 });

    const { data: messages, error } = await db
      .from("chat_messages")
      .select("id,sender_role,message,is_read,created_at,image_path")
      .eq("room_id", room.id)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) throw error;

    const imagePaths = (messages ?? [])
      .map((m) => m.image_path)
      .filter((p): p is string => typeof p === "string" && p.length > 0);
    const signedMap: Record<string, string> = {};
    if (imagePaths.length) {
      const { data: signed } = await db.storage.from("chat-uploads").createSignedUrls(imagePaths, 3600);
      for (const s of signed ?? []) {
        if (s.path && s.signedUrl) signedMap[s.path] = s.signedUrl;
      }
    }
    const withImages = (messages ?? []).map((m) => ({
      ...m,
      image_url: m.image_path ? signedMap[m.image_path] ?? null : null,
    }));

    if ((room.unread_buyer_count ?? 0) > 0) {
      await db.from("chat_rooms").update({ unread_buyer_count: 0 }).eq("id", room.id);
      await db
        .from("chat_messages")
        .update({ is_read: true })
        .eq("room_id", room.id)
        .eq("sender_role", "ADMIN")
        .eq("is_read", false);
    }

    return NextResponse.json({ ok: true, messages: withImages, unread: 0 });
  } catch (e) {
    console.error("GET /api/chat/messages", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
