import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_ADMIN, EVENT_CHAT, topicChat, TOPIC_ADMIN } from "@/lib/realtime";
import { clientIp, rateLimit, sniffImageType, tooManyRequests } from "@/lib/security";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/admin";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

const MAX = 3 * 1024 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];

async function isAdmin(): Promise<boolean> {
  try {
    const jar = await cookies();
    return verifySessionToken(jar.get(ADMIN_COOKIE)?.value);
  } catch {
    return false;
  }
}

/**
 * POST /api/cyyrell/chats/image (admin) — kirim foto di room chat.
 * FormData: room_id, file, caption?
 */
export async function POST(req: Request) {
  try {
    if (!(await isAdmin()))
      return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });

    const ip = clientIp(req);
    const limit = await rateLimit(`chat-image:${ip}`, 20, 300);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const form = await req.formData().catch(() => null);
    const roomId = String(form?.get("room_id") ?? "");
    const caption = String(form?.get("caption") ?? "").trim().slice(0, 500);
    const file = form?.get("file");
    if (!roomId)
      return NextResponse.json({ ok: false, error: "ROOM_REQUIRED" }, { status: 400 });
    if (!(file instanceof File))
      return NextResponse.json({ ok: false, error: "FILE_REQUIRED" }, { status: 400 });
    if (!ALLOWED.includes(file.type))
      return NextResponse.json({ ok: false, error: "MIME_NOT_ALLOWED" }, { status: 415 });
    if (file.size <= 0 || file.size > MAX)
      return NextResponse.json({ ok: false, error: "FILE_TOO_LARGE" }, { status: 413 });

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (sniffImageType(bytes) !== file.type)
      return NextResponse.json({ ok: false, error: "MIME_NOT_ALLOWED" }, { status: 415 });

    const db = supabaseAdmin();
    const { data: room, error: rErr } = await db
      .from("chat_rooms")
      .select("id,session_token,unread_buyer_count")
      .eq("id", roomId)
      .maybeSingle();
    if (rErr) throw rErr;
    if (!room) return NextResponse.json({ ok: false, error: "ROOM_NOT_FOUND" }, { status: 404 });

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${room.id}/${Date.now()}.${ext}`;
    const { error: upErr } = await db.storage
      .from("chat-uploads")
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (upErr) throw upErr;

    const { data: msg, error: mErr } = await db
      .from("chat_messages")
      .insert({ room_id: roomId, sender_role: "ADMIN", message: caption, image_path: path })
      .select("id,sender_role,message,is_read,created_at,image_path")
      .single();
    if (mErr) throw mErr;

    await db
      .from("chat_rooms")
      .update({
        unread_buyer_count: (room.unread_buyer_count ?? 0) + 1,
        last_message_at: new Date().toISOString(),
        unread_admin_count: 0,
      })
      .eq("id", roomId);

    const { data: signed } = await db.storage.from("chat-uploads").createSignedUrl(path, 3600);

    await Promise.all([
      broadcast(topicChat(room.session_token), EVENT_CHAT, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "chat_update" }),
    ]);

    return NextResponse.json({
      ok: true,
      message: { ...msg, image_url: signed?.signedUrl ?? null },
    });
  } catch (e) {
    console.error("POST /api/cyyrell/chats/image", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
