import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  broadcast,
  EVENT_ADMIN,
  EVENT_ORDER,
  EVENT_STORE,
  topicOrder,
  TOPIC_ADMIN,
  TOPIC_STORE,
} from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!id) return NextResponse.json({ ok: false, error: "ID_REQUIRED" }, { status: 400 });
    const db = supabaseAdmin();

    const { data: existing } = await db
      .from("orders")
      .select("id,invoice_code")
      .eq("id", id)
      .maybeSingle();
    if (!existing) return NextResponse.json({ ok: false, error: "ORDER_NOT_FOUND" }, { status: 404 });

    const { data, error } = await db.rpc("approve_order_and_assign_codes", { p_order_id: id });
    if (error) {
      const msg = error.message || "";
      if (msg.includes("INSUFFICIENT_STOCK"))
        return NextResponse.json({ ok: false, error: "INSUFFICIENT_STOCK" }, { status: 409 });
      if (msg.includes("INVALID_STATUS"))
        return NextResponse.json({ ok: false, error: "INVALID_STATUS" }, { status: 409 });
      if (msg.includes("ORDER_NOT_FOUND"))
        return NextResponse.json({ ok: false, error: "ORDER_NOT_FOUND" }, { status: 404 });
      throw error;
    }

    const codes = Array.isArray(data)
      ? data.map((r: { assigned_code?: string; code?: string } | string) =>
          typeof r === "string" ? r : r.assigned_code ?? r.code ?? "",
        )
      : [];

    await Promise.all([
      broadcast(topicOrder(existing.invoice_code), EVENT_ORDER, { status: "PAID" }),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "order_update" }),
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
    ]);

    return NextResponse.json({ ok: true, codes });
  } catch (e) {
    console.error("POST /api/cyyrells/orders/[id]/approve", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
