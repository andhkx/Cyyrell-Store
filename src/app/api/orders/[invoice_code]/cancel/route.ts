import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_ADMIN, EVENT_ORDER, topicOrder, TOPIC_ADMIN } from "@/lib/realtime";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/security";

export const dynamic = "force-dynamic";

/** POST /api/orders/[invoice_code]/cancel — pembeli membatalkan pesanan yang belum dibayar. */
export async function POST(req: Request, ctx: { params: Promise<{ invoice_code: string }> }) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`order-cancel:${ip}`, 20, 300);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const { invoice_code } = await ctx.params;
    const code = decodeURIComponent(invoice_code).trim().toUpperCase();
    const db = supabaseAdmin();

    const { data: order } = await db
      .from("orders")
      .select("id,status,expires_at")
      .eq("invoice_code", code)
      .maybeSingle();
    if (!order) return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });

    if (order.status === "CANCELED")
      return NextResponse.json({ ok: true, status: "CANCELED" });
    if (order.status === "PAID")
      return NextResponse.json({ ok: false, error: "ALREADY_PAID" }, { status: 409 });
    if (order.status === "WAITING_VERIFICATION")
      return NextResponse.json({ ok: false, error: "WAITING_VERIFICATION" }, { status: 409 });
    if (order.status === "EXPIRED")
      return NextResponse.json({ ok: false, error: "ORDER_EXPIRED" }, { status: 409 });
    if (order.status !== "PENDING")
      return NextResponse.json({ ok: false, error: "STATUS_LOCKED" }, { status: 409 });

    const { error: updErr } = await db
      .from("orders")
      .update({ status: "CANCELED", admin_note: "Dibatalkan oleh pembeli." })
      .eq("id", order.id)
      .eq("status", "PENDING");
    if (updErr) throw updErr;

    // Lepas kode yang sempat direservasi supaya bisa dibeli orang lain.
    await db
      .from("product_codes")
      .update({ status: "AVAILABLE", order_id: null })
      .eq("order_id", order.id)
      .eq("status", "RESERVED");

    await Promise.all([
      broadcast(topicOrder(code), EVENT_ORDER, { status: "CANCELED" }),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "order_canceled" }),
    ]);

    return NextResponse.json({ ok: true, status: "CANCELED" });
  } catch (e) {
    console.error("POST /api/orders/[code]/cancel", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
