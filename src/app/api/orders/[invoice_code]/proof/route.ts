import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_ADMIN, EVENT_ORDER, topicOrder, TOPIC_ADMIN } from "@/lib/realtime";
import { clientIp, rateLimit, sniffImageType, tooManyRequests } from "@/lib/security";

export const dynamic = "force-dynamic";

const MAX = 3 * 1024 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];

export async function POST(req: Request, ctx: { params: Promise<{ invoice_code: string }> }) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`proof:${ip}`, 15, 600);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const { invoice_code } = await ctx.params;
    const code = decodeURIComponent(invoice_code).trim().toUpperCase();
    const db = supabaseAdmin();

    const { data: order } = await db
      .from("orders")
      .select("id,status,proof_url,expires_at")
      .eq("invoice_code", code)
      .maybeSingle();
    if (!order) return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
    if (!["PENDING", "WAITING_VERIFICATION", "REJECTED"].includes(order.status))
      return NextResponse.json({ ok: false, error: "STATUS_LOCKED" }, { status: 409 });
    if (order.status === "PENDING" && new Date(order.expires_at).getTime() < Date.now())
      return NextResponse.json({ ok: false, error: "ORDER_EXPIRED" }, { status: 409 });

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return NextResponse.json({ ok: false, error: "FILE_REQUIRED" }, { status: 400 });
    if (!ALLOWED.includes(file.type))
      return NextResponse.json({ ok: false, error: "MIME_NOT_ALLOWED" }, { status: 415 });
    if (file.size <= 0 || file.size > MAX)
      return NextResponse.json({ ok: false, error: "FILE_TOO_LARGE" }, { status: 413 });

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (sniffImageType(bytes) !== file.type)
      return NextResponse.json({ ok: false, error: "MIME_NOT_ALLOWED" }, { status: 415 });

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${order.id}/${Date.now()}.${ext}`;
    const { error: upErr } = await db.storage
      .from("payment-proofs")
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (upErr) throw upErr;

    const { error: updErr } = await db
      .from("orders")
      .update({ proof_url: path, status: "WAITING_VERIFICATION", admin_note: null })
      .eq("id", order.id);
    if (updErr) throw updErr;

    await Promise.all([
      broadcast(topicOrder(code), EVENT_ORDER, { status: "WAITING_VERIFICATION" }),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "new_proof" }),
    ]);

    return NextResponse.json({ ok: true, status: "WAITING_VERIFICATION" });
  } catch (e) {
    console.error("POST /api/orders/[code]/proof", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
