import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
    if (!q) return NextResponse.json({ ok: true, mode: "none", orders: [] });
    const db = supabaseAdmin();

    if (q.includes("@")) {
      const { data, error } = await db
        .from("orders")
        .select("invoice_code,product_id,qty,total_amount,status,created_at,paid_at")
        .ilike("buyer_email", q)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      const ids = Array.from(new Set((data ?? []).map((o) => o.product_id)));
      const names: Record<string, string> = {};
      if (ids.length) {
        const { data: prods } = await db.from("products").select("id,name").in("id", ids);
        for (const p of prods ?? []) names[p.id] = p.name;
      }
      return NextResponse.json({
        ok: true,
        mode: "email",
        orders: (data ?? []).map((o) => ({ ...o, product_name: names[o.product_id] ?? "Produk" })),
      });
    }

    const { data: order } = await db
      .from("orders")
      .select("invoice_code,product_id,qty,total_amount,status,created_at,paid_at")
      .eq("invoice_code", q.toUpperCase())
      .maybeSingle();
    if (!order) return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
    const { data: p } = await db.from("products").select("name").eq("id", order.product_id).maybeSingle();
    return NextResponse.json({
      ok: true,
      mode: "invoice",
      orders: [{ ...order, product_name: p?.name ?? "Produk" }],
    });
  } catch (e) {
    console.error("GET /api/orders/track", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
