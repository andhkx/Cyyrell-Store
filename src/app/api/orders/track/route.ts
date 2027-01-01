import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isEmail } from "@/lib/format";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`track:${ip}`, 30, 300);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
    if (!q) return NextResponse.json({ ok: true, mode: "none", orders: [] });
    const db = supabaseAdmin();

    if (q.includes("@")) {
      const email = q.toLowerCase();
      if (!isEmail(email) || email.length > 160)
        return NextResponse.json({ ok: false, error: "QUERY_INVALID" }, { status: 400 });
      const { data, error } = await db
        .from("orders")
        .select("invoice_code,product_id,qty,total_amount,status,created_at,paid_at")
        .eq("buyer_email", email)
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

    const invoice = q.toUpperCase();
    if (!/^CYY-\d{8}-[A-Z0-9]{4,8}$/.test(invoice))
      return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });

    const { data: order } = await db
      .from("orders")
      .select("invoice_code,product_id,qty,total_amount,status,created_at,paid_at")
      .eq("invoice_code", invoice)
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
