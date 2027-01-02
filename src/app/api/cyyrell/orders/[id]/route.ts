import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_ADMIN, EVENT_ORDER, EVENT_STORE, topicOrder, TOPIC_ADMIN, TOPIC_STORE } from "@/lib/realtime";

export const dynamic = "force-dynamic";

/** Hapus riwayat pesanan (khusus admin). Kode yang terkait dikembalikan ke stok tersedia. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!id) return NextResponse.json({ ok: false, error: "ID_REQUIRED" }, { status: 400 });

    const db = supabaseAdmin();
    const { data: order } = await db
      .from("orders")
      .select("id,invoice_code,proof_url")
      .eq("id", id)
      .maybeSingle();
    if (!order) return NextResponse.json({ ok: false, error: "ORDER_NOT_FOUND" }, { status: 404 });

    // Lepas semua kode yang tertaut ke order ini (RESERVED maupun SOLD) agar bisa dipakai lagi.
    const { error: codeErr } = await db
      .from("product_codes")
      .update({ status: "AVAILABLE", order_id: null, sold_at: null })
      .eq("order_id", id);
    if (codeErr) throw codeErr;

    if (order.proof_url) {
      await db.storage.from("payment-proofs").remove([order.proof_url]).catch(() => null);
    }

    const { error } = await db.from("orders").delete().eq("id", id);
    if (error) throw error;

    await Promise.allSettled([
      broadcast(topicOrder(order.invoice_code), EVENT_ORDER, { status: "DELETED" }),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "order_update" }),
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
    ]);

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/cyyrell/orders/[id]", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
