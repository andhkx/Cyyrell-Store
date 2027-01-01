import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_ADMIN, EVENT_STORE, TOPIC_ADMIN, TOPIC_STORE } from "@/lib/realtime";

export const dynamic = "force-dynamic";

const MAX_BATCH = 2000;

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const productId = url.searchParams.get("product_id") ?? "";
    const db = supabaseAdmin();

    const [allRes, productsRes] = await Promise.all([
      db.from("product_codes").select("product_id,status"),
      db.from("products").select("id,name,price,is_active,sort_order").order("sort_order"),
    ]);
    if (allRes.error) throw allRes.error;

    const summary: Record<string, { AVAILABLE: number; RESERVED: number; SOLD: number }> = {};
    for (const row of allRes.data ?? []) {
      if (!summary[row.product_id]) summary[row.product_id] = { AVAILABLE: 0, RESERVED: 0, SOLD: 0 };
      const st = row.status as "AVAILABLE" | "RESERVED" | "SOLD";
      if (summary[row.product_id][st] !== undefined) summary[row.product_id][st] += 1;
    }

    let codes: Array<{ id: string; code: string; status: string; created_at: string; sold_at: string | null }> = [];
    if (productId) {
      const { data, error } = await db
        .from("product_codes")
        .select("id,code,status,created_at,sold_at")
        .eq("product_id", productId)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      codes = data ?? [];
    }

    return NextResponse.json({
      ok: true,
      products: productsRes.data ?? [],
      summary,
      codes,
    });
  } catch (e) {
    console.error("GET /api/cyyrells/codes", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const product_id = String(body?.product_id ?? "");
    if (!product_id) return NextResponse.json({ ok: false, error: "PRODUCT_REQUIRED" }, { status: 400 });

    const raw: string[] = Array.isArray(body?.codes)
      ? body.codes.map((c: unknown) => String(c))
      : String(body?.text ?? "").split(/[\r\n,;]+/);

    const list: string[] = [];
    const seen = new Set<string>();
    for (const r of raw) {
      const code = r.trim();
      if (!code || seen.has(code)) continue;
      if (code.length > 500) continue;
      seen.add(code);
      list.push(code);
    }
    if (list.length === 0)
      return NextResponse.json({ ok: false, error: "CODES_EMPTY" }, { status: 400 });
    if (list.length > MAX_BATCH)
      return NextResponse.json({ ok: false, error: "TOO_MANY_CODES", max: MAX_BATCH }, { status: 400 });

    const db = supabaseAdmin();
    const { data: prod } = await db.from("products").select("id").eq("id", product_id).maybeSingle();
    if (!prod) return NextResponse.json({ ok: false, error: "PRODUCT_NOT_FOUND" }, { status: 404 });

    const rows = list.map((code) => ({ product_id, code, status: "AVAILABLE" as const }));
    const { data, error } = await db
      .from("product_codes")
      .upsert(rows, { onConflict: "code", ignoreDuplicates: true })
      .select("id");
    if (error) throw error;

    const inserted = data?.length ?? 0;
    const skipped = list.length - inserted;

    await Promise.all([
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "codes_update" }),
    ]);

    return NextResponse.json({ ok: true, inserted, skipped, total: list.length });
  } catch (e) {
    console.error("POST /api/cyyrells/codes", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!id) return NextResponse.json({ ok: false, error: "ID_REQUIRED" }, { status: 400 });
    const db = supabaseAdmin();
    const { data, error } = await db
      .from("product_codes")
      .delete()
      .eq("id", id)
      .neq("status", "SOLD")
      .select("id");
    if (error) throw error;
    if (!data || data.length === 0)
      return NextResponse.json({ ok: false, error: "CODE_SOLD_OR_NOT_FOUND" }, { status: 409 });

    await Promise.all([
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "codes_update" }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/cyyrells/codes", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
