import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { slugify } from "@/lib/format";
import { broadcast, EVENT_ADMIN, EVENT_STORE, TOPIC_ADMIN, TOPIC_STORE } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = supabaseAdmin();
    const [prods, cats, avail] = await Promise.all([
      db
        .from("products")
        .select("id,category_id,name,slug,price,badge_image,note,is_active,sort_order,created_at")
        .order("sort_order"),
      db.from("categories").select("id,name,sort_order").order("sort_order"),
      db.from("product_codes").select("product_id").eq("status", "AVAILABLE").gt("expires_at", new Date().toISOString()),
    ]);
    if (prods.error) throw prods.error;
    if (cats.error) throw cats.error;
    const stock: Record<string, number> = {};
    for (const c of avail.data ?? []) stock[c.product_id] = (stock[c.product_id] ?? 0) + 1;
    const catName: Record<string, string> = {};
    for (const c of cats.data ?? []) catName[c.id] = c.name;
    return NextResponse.json({
      ok: true,
      products: (prods.data ?? []).map((p) => ({
        ...p,
        stock: stock[p.id] ?? 0,
        category_name: catName[p.category_id] ?? "-",
      })),
      categories: cats.data ?? [],
    });
  } catch (e) {
    console.error("GET /api/cyyrell/products", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const name = String(body?.name ?? "").trim();
    const category_id = String(body?.category_id ?? "");
    const price = Math.round(Number(body?.price));
    if (!name) return NextResponse.json({ ok: false, error: "NAME_REQUIRED" }, { status: 400 });
    if (!category_id) return NextResponse.json({ ok: false, error: "CATEGORY_REQUIRED" }, { status: 400 });
    if (!Number.isFinite(price) || price < 0)
      return NextResponse.json({ ok: false, error: "PRICE_INVALID" }, { status: 400 });

    const db = supabaseAdmin();
    let slug = slugify(name);
    const { data: existing } = await db.from("products").select("id").eq("slug", slug).maybeSingle();
    if (existing) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

    const { data, error } = await db
      .from("products")
      .insert({
        name,
        slug,
        category_id,
        price,
        badge_image: String(body?.badge_image ?? "").trim() || null,
        note: String(body?.note ?? "").trim() || null,
        is_active: body?.is_active !== false,
        sort_order: Math.round(Number(body?.sort_order ?? 0)) || 0,
      })
      .select("id")
      .single();
    if (error) throw error;
    await Promise.all([
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "catalog_update" }),
    ]);
    return NextResponse.json({ ok: true, id: data.id });
  } catch (e) {
    console.error("POST /api/cyyrell/products", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const id = String(body?.id ?? "");
    if (!id) return NextResponse.json({ ok: false, error: "ID_REQUIRED" }, { status: 400 });
    const patch: Record<string, unknown> = {};
    if (typeof body?.name === "string" && body.name.trim()) patch.name = body.name.trim();
    if (typeof body?.category_id === "string" && body.category_id) patch.category_id = body.category_id;
    if (body?.price !== undefined) {
      const price = Math.round(Number(body.price));
      if (!Number.isFinite(price) || price < 0)
        return NextResponse.json({ ok: false, error: "PRICE_INVALID" }, { status: 400 });
      patch.price = price;
    }
    if (body?.badge_image !== undefined)
      patch.badge_image = String(body.badge_image ?? "").trim() || null;
    if (body?.note !== undefined) patch.note = String(body.note ?? "").trim() || null;
    if (typeof body?.is_active === "boolean") patch.is_active = body.is_active;
    if (body?.sort_order !== undefined)
      patch.sort_order = Math.round(Number(body.sort_order) || 0);
    if (!Object.keys(patch).length)
      return NextResponse.json({ ok: false, error: "NOTHING_TO_UPDATE" }, { status: 400 });

    const db = supabaseAdmin();
    const { error } = await db.from("products").update(patch).eq("id", id);
    if (error) throw error;
    await Promise.all([
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "catalog_update" }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("PATCH /api/cyyrell/products", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!id) return NextResponse.json({ ok: false, error: "ID_REQUIRED" }, { status: 400 });
    const db = supabaseAdmin();
    const { count } = await db
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("product_id", id);
    if ((count ?? 0) > 0)
      return NextResponse.json({ ok: false, error: "PRODUCT_HAS_ORDERS" }, { status: 409 });
    const { error } = await db.from("products").delete().eq("id", id);
    if (error) throw error;
    await Promise.all([
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "catalog_update" }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/cyyrell/products", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
