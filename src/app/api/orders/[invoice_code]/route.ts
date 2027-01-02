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

    const { data: items } = await db
      .from("order_items")
      .select("product_id,product_name,price,qty")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true });

    const itemRows = (items ?? []).length
      ? items!
      : [
          {
            product_id: order.product_id,
            product_name: product?.name ?? "Produk",
            price: Math.round((order.base_amount ?? 0) / Math.max(1, order.qty ?? 1)),
            qty: order.qty ?? 1,
          },
        ];

    const itemPids = Array.from(new Set(itemRows.map((i) => i.product_id)));
    const imageMap: Record<string, string | null> = {};
    if (itemPids.length) {
      const { data: prods } = await db.from("products").select("id,badge_image").in("id", itemPids);
      for (const p of prods ?? []) imageMap[p.id] = (p.badge_image as string | null) ?? null;
    }

    const safeItems = itemRows.map((i) => ({
      product_id: i.product_id,
      name: i.product_name,
      price: i.price,
      qty: i.qty,
      image: imageMap[i.product_id] ?? null,
    }));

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

    // Auto-expire order yang belum upload bukti (PENDING) saja.
    // WAITING_VERIFICATION tetap menunggu verifikasi admin walau lewat batas upload.
    let status = order.status as string;
    if (status === "PENDING" && new Date(order.expires_at).getTime() < Date.now()) {
      await db
        .from("product_codes")
        .update({ status: "AVAILABLE", order_id: null })
        .eq("order_id", order.id)
        .eq("status", "RESERVED");
      await db.from("orders").update({ status: "EXPIRED" }).eq("id", order.id).eq("status", "PENDING");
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
      items: safeItems,
      settings,
      codes,
    });
  } catch (e) {
    console.error("GET /api/orders/[code]", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
