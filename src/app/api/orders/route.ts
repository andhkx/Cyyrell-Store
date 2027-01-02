import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isEmail } from "@/lib/format";
import { broadcast, EVENT_ADMIN, TOPIC_ADMIN } from "@/lib/realtime";
import { clientIp, rateLimit, tooManyRequests, verifyTurnstile } from "@/lib/security";

export const dynamic = "force-dynamic";

function randomInvoice(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  // 6 karakter acak (~1 miliar kombinasi/hari) supaya invoice tidak mudah ditebak.
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return `CYY-${ymd}-${code}`;
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`order-create:${ip}`, 8, 600);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const body = await req.json().catch(() => null);

    const human = await verifyTurnstile(body?.turnstileToken, ip);
    if (!human) return NextResponse.json({ ok: false, error: "TURNSTILE_FAILED" }, { status: 400 });

    const productId = String(body?.product_id ?? "");
    const buyerEmail = String(body?.buyer_email ?? "").trim().toLowerCase();
    const qty = Number(body?.qty ?? 1);

    if (!productId) return NextResponse.json({ ok: false, error: "PRODUCT_REQUIRED" }, { status: 400 });
    if (!isEmail(buyerEmail) || buyerEmail.length > 160)
      return NextResponse.json({ ok: false, error: "EMAIL_INVALID" }, { status: 400 });
    if (!Number.isInteger(qty) || qty < 1 || qty > 20)
      return NextResponse.json({ ok: false, error: "QTY_INVALID" }, { status: 400 });

    const db = supabaseAdmin();
    const { data: product } = await db
      .from("products")
      .select("id,price,is_active,name")
      .eq("id", productId)
      .maybeSingle();
    if (!product || !product.is_active)
      return NextResponse.json({ ok: false, error: "PRODUCT_NOT_FOUND" }, { status: 404 });

    const [{ data: paymentRow }, { count }] = await Promise.all([
      db.from("settings").select("value").eq("key", "payment_method").maybeSingle(),
      db
        .from("product_codes")
        .select("id", { count: "exact", head: true })
        .eq("product_id", productId)
        .eq("status", "AVAILABLE")
        .gt("expires_at", new Date().toISOString()),
    ]);
    if ((count ?? 0) < qty)
      return NextResponse.json({ ok: false, error: "INSUFFICIENT_STOCK", stock: count ?? 0 }, { status: 409 });

    const base = product.price * qty;
    const total = base;
    const payload = {
      product_id: productId,
      buyer_email: buyerEmail,
      qty,
      base_amount: base,
      unique_code: 0,
      total_amount: total,
      status: "PENDING" as const,
      payment_method: paymentRow?.value === "qris" ? "qris" : "dana",
      // Batas pembayaran 30 menit: cukup untuk transfer + unggah bukti, stok tidak tertahan lama.
      expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    };

    let order: { id: string; invoice_code: string } | null = null;
    for (let attempt = 0; attempt < 5 && !order; attempt++) {
      const { data, error } = await db
        .from("orders")
        .insert({ ...payload, invoice_code: randomInvoice() })
        .select("id,invoice_code")
        .single();
      if (!error) order = data;
      else if (error.code !== "23505") throw error;
    }
    if (!order) return NextResponse.json({ ok: false, error: "INVOICE_GENERATION_FAILED" }, { status: 500 });

    // Tahan (RESERVED) kode untuk order ini; lepas otomatis kalau ditolak/kedaluwarsa.
    const { error: reserveErr } = await db.rpc("reserve_order_codes", { p_order_id: order.id });
    if (reserveErr) {
      await db.from("orders").delete().eq("id", order.id);
      if ((reserveErr.message || "").includes("INSUFFICIENT_STOCK"))
        return NextResponse.json({ ok: false, error: "INSUFFICIENT_STOCK" }, { status: 409 });
      throw reserveErr;
    }

    await broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "new_order" });

    return NextResponse.json({ ok: true, invoice_code: order.invoice_code });
  } catch (e) {
    console.error("POST /api/orders", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
