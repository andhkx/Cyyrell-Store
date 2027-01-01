import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { slugify } from "@/lib/format";
import { broadcast, EVENT_ADMIN, EVENT_STORE, TOPIC_ADMIN, TOPIC_STORE } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = supabaseAdmin();
    const [cats, prods] = await Promise.all([
      db.from("categories").select("id,name,slug,sort_order,is_active,created_at").order("sort_order"),
      db.from("products").select("category_id"),
    ]);
    if (cats.error) throw cats.error;
    const counts: Record<string, number> = {};
    for (const p of prods.data ?? []) counts[p.category_id] = (counts[p.category_id] ?? 0) + 1;
    return NextResponse.json({
      ok: true,
      categories: (cats.data ?? []).map((c) => ({ ...c, product_count: counts[c.id] ?? 0 })),
    });
  } catch (e) {
    console.error("GET /api/cyyrells/categories", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const name = String(body?.name ?? "").trim();
    const sort_order = Number(body?.sort_order ?? 0);
    if (!name) return NextResponse.json({ ok: false, error: "NAME_REQUIRED" }, { status: 400 });
    const db = supabaseAdmin();
    let slug = slugify(name);
    const { data: existing } = await db.from("categories").select("id").eq("slug", slug).maybeSingle();
    if (existing) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    const { data, error } = await db
      .from("categories")
      .insert({ name, slug, sort_order: Number.isFinite(sort_order) ? Math.round(sort_order) : 0 })
      .select("id,name,slug,sort_order,is_active,created_at")
      .single();
    if (error) throw error;
    await Promise.all([
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "catalog_update" }),
    ]);
    return NextResponse.json({ ok: true, category: data });
  } catch (e) {
    console.error("POST /api/cyyrells/categories", e);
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
    if (body?.sort_order !== undefined) patch.sort_order = Math.round(Number(body.sort_order) || 0);
    if (typeof body?.is_active === "boolean") patch.is_active = body.is_active;
    if (!Object.keys(patch).length) return NextResponse.json({ ok: false, error: "NOTHING_TO_UPDATE" }, { status: 400 });
    const db = supabaseAdmin();
    const { data, error } = await db
      .from("categories")
      .update(patch)
      .eq("id", id)
      .select("id,name,slug,sort_order,is_active,created_at")
      .single();
    if (error) throw error;
    await Promise.all([
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "catalog_update" }),
    ]);
    return NextResponse.json({ ok: true, category: data });
  } catch (e) {
    console.error("PATCH /api/cyyrells/categories", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!id) return NextResponse.json({ ok: false, error: "ID_REQUIRED" }, { status: 400 });
    const db = supabaseAdmin();
    const { count } = await db
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category_id", id);
    if ((count ?? 0) > 0)
      return NextResponse.json({ ok: false, error: "CATEGORY_HAS_PRODUCTS" }, { status: 409 });
    const { error } = await db.from("categories").delete().eq("id", id);
    if (error) throw error;
    await Promise.all([
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "catalog_update" }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/cyyrells/categories", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
