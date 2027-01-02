import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type EdgeCaches = { default?: Cache };

export async function GET(req: Request) {
  const edgeCache = (globalThis as unknown as { caches?: EdgeCaches }).caches?.default;
  const cacheKey = new Request(new URL("/api/products", req.url).toString(), { method: "GET" });
  if (edgeCache) {
    try {
      const hit = await edgeCache.match(cacheKey);
      if (hit) return hit;
    } catch {
      // lanjut ke database
    }
  }

  try {
    const db = supabaseAdmin();
    await db.rpc("release_expired_order_codes");
    const [cats, prods, codes, settings] = await Promise.all([
      db.from("categories").select("id,name,slug,sort_order").eq("is_active", true).order("sort_order"),
      db
        .from("products")
        .select("id,category_id,name,slug,price,badge_image,note,sort_order")
        .eq("is_active", true)
        .order("sort_order"),
      db.from("product_codes").select("product_id").eq("status", "AVAILABLE").gt("expires_at", new Date().toISOString()),
      db
        .from("settings")
        .select("key,value")
        .in("key", ["store_name", "announcement", "qris_merchant_name", "payment_method", "dana_number", "dana_holder_name"]),
    ]);
    if (cats.error) throw cats.error;
    if (prods.error) throw prods.error;
    if (codes.error) throw codes.error;

    const stock: Record<string, number> = {};
    for (const c of codes.data ?? []) {
      stock[c.product_id] = (stock[c.product_id] ?? 0) + 1;
    }
    const settingsMap: Record<string, string> = {};
    for (const s of settings.data ?? []) settingsMap[s.key] = s.value;

    const res = NextResponse.json(
      {
        ok: true,
        categories: cats.data ?? [],
        products: (prods.data ?? []).map((p) => ({ ...p, stock: stock[p.id] ?? 0 })),
        settings: settingsMap,
      },
      { headers: { "Cache-Control": "public, max-age=10, stale-while-revalidate=60" } },
    );

    if (edgeCache) {
      try {
        await edgeCache.put(cacheKey, res.clone());
      } catch {
        // cache best-effort
      }
    }
    return res;
  } catch (e) {
    console.error("GET /api/products", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
