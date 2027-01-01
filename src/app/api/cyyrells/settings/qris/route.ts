import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_STORE, TOPIC_STORE } from "@/lib/realtime";

export const dynamic = "force-dynamic";

const MAX = 3 * 1024 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];

export async function POST(req: Request) {
  try {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File))
      return NextResponse.json({ ok: false, error: "FILE_REQUIRED" }, { status: 400 });
    if (!ALLOWED.includes(file.type))
      return NextResponse.json({ ok: false, error: "MIME_NOT_ALLOWED" }, { status: 415 });
    if (file.size <= 0 || file.size > MAX)
      return NextResponse.json({ ok: false, error: "FILE_TOO_LARGE" }, { status: 413 });

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `qris/${Date.now()}.${ext}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const db = supabaseAdmin();

    const { error: upErr } = await db.storage
      .from("store-public")
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (upErr) throw upErr;

    const { data: pub } = db.storage.from("store-public").getPublicUrl(path);
    const url = pub.publicUrl;

    const { error: setErr } = await db
      .from("settings")
      .upsert({ key: "qris_image_url", value: url, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (setErr) throw setErr;

    await broadcast(TOPIC_STORE, EVENT_STORE, {});
    return NextResponse.json({ ok: true, url });
  } catch (e) {
    console.error("POST /api/cyyrells/settings/qris", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
