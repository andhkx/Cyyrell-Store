import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_ADMIN, TOPIC_ADMIN } from "@/lib/realtime";
import { clientIp, rateLimit, sniffImageType, tooManyRequests } from "@/lib/security";

export const dynamic = "force-dynamic";

const MAX = 3 * 1024 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];

/**
 * POST /api/chat/image — kirim foto dari sisi pembeli (mis. bukti pembayaran).
 * FormData: token, file, caption?, buyer_name?, buyer_email?, invoice_code?
 */
export async function POST(req: Request) {
  try {
    const limit = await rateLimit(`chat-image:${clientIp(req)}`, 20, 300);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const form = await req.formData().catch(() => null);
    const token = String(form?.get("token") ?? "").trim();
    const caption = String(form?.get("caption") ?? "").trim().slice(0, 500);
    const file = form?.get("file");
    if (token.length < 16)
      return NextResponse.json({ ok: false, error: "TOKEN_INVALID" }, { status: 400 });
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
    let { data: room } = await db
      .from("chat_rooms")
      .select("id,unread_admin_count")
      .eq("session_token", token)
      .maybeSingle();

    const name = String(form?.get("buyer_name") ?? "").trim().slice(0, 60);
    const email = String(form?.get("buyer_email") ?? "").trim().toLowerCase().slice(0, 120);
    const invoice = String(form?.get("invoice_code") ?? "").trim().toUpperCase().slice(0, 40);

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

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${room.id}/${Date.now()}.${ext}`;
    const { error: upErr } = await db.storage
      .from("chat-uploads")
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (upErr) throw upErr;

    const { data: msg, error: mErr } = await db
      .from("chat_messages")
      .insert({
        room_id: room.id,
        sender_role: "BUYER",
        message: caption,
        image_path: path,
      })
      .select("id,sender_role,message,is_read,created_at,image_path")
      .single();
    if (mErr) throw mErr;

    const { data: signed } = await db.storage.from("chat-uploads").createSignedUrl(path, 3600);

    await broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "new_chat" });

    return NextResponse.json({
      ok: true,
      message: { ...msg, image_url: signed?.signedUrl ?? null },
    });
  } catch (e) {
    console.error("POST /api/chat/image", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
