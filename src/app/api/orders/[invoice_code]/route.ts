import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ invoice_code: string }> }) {
  try {
    const ip = clientIp(_req);
    const limit = await rateLimit(`order-get:${ip}`, 120, 300);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const { invoice_code } = await ctx.params;
    const code = decodeURIComponent(invoice_code).trim().toUpperCase();
    const db = supabaseAdmin();

    const { data: order } = await db
      .from("orders")
      .select(
        "id,invoice_code,product_id,buyer_email,qty,base_amount,unique_code,total_amount,status,payment_method,proof_url,admin_note,paid_at,expires_at,created_at",
      )
      .eq("invoice_code", code)
      .maybeSingle();
    if (!order) return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });

    const { data: product } = await db
      .from("products")
      .select("name,price,badge_image,note")
      .eq("id", order.product_id)
      .maybeSingle();

    const { data: settingsRows } = await db
      .from("settings")
      .select("key,value")
      .in("key", [
        "qris_image_url",
        "qris_merchant_name",
        "store_name",
        "payment_method",
        "dana_number",
        "dana_holder_name",
      ]);
    const settings: Record<string, string> = {};
    for (const s of settingsRows ?? []) settings[s.key] = s.value;

    // Auto-expire unpaid orders past due (except PAID/REJECTED); done lazily on read.
    let status = order.status as string;
    if ((status === "PENDING" || status === "WAITING_VERIFICATION") && new Date(order.expires_at).getTime() < Date.now()) {
      await db
        .from("product_codes")
        .update({ status: "AVAILABLE", order_id: null })
        .eq("order_id", order.id)
        .eq("status", "RESERVED");
      await db.from("orders").update({ status: "EXPIRED" }).eq("id", order.id).in("status", ["PENDING", "WAITING_VERIFICATION"]);
      status = "EXPIRED";
    }

    let proofPreviewUrl: string | null = null;
    if (order.proof_url) {
      const { data: signed } = await db.storage
        .from("payment-proofs")
        .createSignedUrl(order.proof_url as string, 3600);
      proofPreviewUrl = signed?.signedUrl ?? null;
    }

    let codes: string[] | undefined;
    if (status === "PAID") {
      const { data: rows } = await db
        .from("product_codes")
        .select("code")
        .eq("order_id", order.id)
        .order("sold_at");
      codes = (rows ?? []).map((r) => r.code as string);
    }

    const safeOrder = {
      invoice_code: order.invoice_code,
      buyer_email: order.buyer_email,
      qty: order.qty,
      base_amount: order.base_amount,
      unique_code: order.unique_code,
      total_amount: order.total_amount,
      status,
      payment_method: (order.payment_method as string | null) || "dana",
      admin_note: order.admin_note,
      has_proof: !!order.proof_url,
      proof_preview_url: proofPreviewUrl,
      paid_at: order.paid_at,
      expires_at: order.expires_at,
      created_at: order.created_at,
    };

    return NextResponse.json({
      ok: true,
      order: safeOrder,
      product,
      settings,
      codes,
    });
  } catch (e) {
    console.error("GET /api/orders/[code]", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
