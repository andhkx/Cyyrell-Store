import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sniffImageType } from "@/lib/security";

export const dynamic = "force-dynamic";

const MAX = 3 * 1024 * 1024;

/** Upload foto produk dari galeri admin ke storage publik. */
export async function POST(req: Request) {
  try {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File))
      return NextResponse.json({ ok: false, error: "FILE_REQUIRED" }, { status: 400 });
    if (file.size <= 0 || file.size > MAX)
      return NextResponse.json({ ok: false, error: "FILE_TOO_LARGE" }, { status: 413 });

    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = sniffImageType(bytes);
    if (!mime) return NextResponse.json({ ok: false, error: "MIME_NOT_ALLOWED" }, { status: 415 });

    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const db = supabaseAdmin();
    const { error } = await db.storage
      .from("store-public")
      .upload(path, bytes, { contentType: mime, upsert: false });
    if (error) throw error;

    const { data: pub } = db.storage.from("store-public").getPublicUrl(path);
    return NextResponse.json({ ok: true, url: pub.publicUrl });
  } catch (e) {
    console.error("POST /api/cyyrell/products/image", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
