import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = supabaseAdmin();
    const statuses = ["PENDING", "WAITING_VERIFICATION", "PAID", "REJECTED", "EXPIRED"] as const;

    const [countResults, paidRows, productsRes, availRes, roomsRes, recentRes] = await Promise.all([
      Promise.all(
        statuses.map((s) =>
          db.from("orders").select("id", { count: "exact", head: true }).eq("status", s),
        ),
      ),
      db.from("orders").select("total_amount").eq("status", "PAID"),
      db.from("products").select("id,name,is_active,sort_order").order("sort_order"),
      db.from("product_codes").select("product_id").eq("status", "AVAILABLE").gt("expires_at", new Date().toISOString()),
      db.from("chat_rooms").select("unread_admin_count"),
      db
        .from("orders")
        .select("id,invoice_code,product_id,buyer_email,qty,total_amount,status,created_at")
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    const counts: Record<string, number> = {};
    statuses.forEach((s, i) => {
      counts[s] = countResults[i].count ?? 0;
    });
    const revenue = (paidRows.data ?? []).reduce((sum, r) => sum + (r.total_amount ?? 0), 0);

    const stockMap: Record<string, number> = {};
    for (const c of availRes.data ?? []) {
      stockMap[c.product_id] = (stockMap[c.product_id] ?? 0) + 1;
    }
    const products = (productsRes.data ?? []).map((p) => ({ ...p, stock: stockMap[p.id] ?? 0 }));
    const lowStock = products.filter((p) => p.is_active && p.stock <= 2);
    const unreadChats = (roomsRes.data ?? []).reduce((sum, r) => sum + (r.unread_admin_count ?? 0), 0);

    const recent = recentRes.data ?? [];
    const pids = Array.from(new Set(recent.map((o) => o.product_id)));
    const names: Record<string, string> = {};
    if (pids.length) {
      const { data: prods } = await db.from("products").select("id,name").in("id", pids);
      for (const p of prods ?? []) names[p.id] = p.name;
    }

    return NextResponse.json({
      ok: true,
      counts,
      revenue,
      products_count: products.filter((p) => p.is_active).length,
      available_codes: availRes.data?.length ?? 0,
      unread_chats: unreadChats,
      low_stock: lowStock,
      recent_orders: recent.map((o) => ({ ...o, product_name: names[o.product_id] ?? "Produk" })),
    });
  } catch (e) {
    console.error("GET /api/cyyrell/overview", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
