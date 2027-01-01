import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_ADMIN, EVENT_ORDER, topicOrder, TOPIC_ADMIN } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await req.json().catch(() => null);
    const note = String(body?.note ?? "").trim().slice(0, 500) || "Bukti pembayaran tidak valid atau nominal tidak sesuai.";

    const db = supabaseAdmin();
    const { data: order } = await db
      .from("orders")
      .select("id,invoice_code,status")
      .eq("id", id)
      .maybeSingle();
    if (!order) return NextResponse.json({ ok: false, error: "ORDER_NOT_FOUND" }, { status: 404 });
    if (!["PENDING", "WAITING_VERIFICATION"].includes(order.status))
      return NextResponse.json({ ok: false, error: "INVALID_STATUS" }, { status: 409 });

    const { error } = await db
      .from("orders")
      .update({ status: "REJECTED", admin_note: note })
      .eq("id", id)
      .in("status", ["PENDING", "WAITING_VERIFICATION"]);
    if (error) throw error;

    // Kembalikan kode yang sempat direservasi untuk order ini ke stok tersedia.
    await db
      .from("product_codes")
      .update({ status: "AVAILABLE", order_id: null })
      .eq("order_id", id)
      .eq("status", "RESERVED");

    await Promise.all([
      broadcast(topicOrder(order.invoice_code), EVENT_ORDER, { status: "REJECTED" }),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "order_update" }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("POST /api/cyyrell/orders/[id]/reject", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
