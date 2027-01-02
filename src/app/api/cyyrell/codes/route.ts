import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_ADMIN, EVENT_STORE, TOPIC_ADMIN, TOPIC_STORE } from "@/lib/realtime";
import { gsDays, isGsProduct, matchRoleProduct, rawPrefix, type CodeProduct } from "@/lib/codes";

export const dynamic = "force-dynamic";

const MAX_BATCH = 2000;
const PER_PAGE = 10;
const STATUSES = ["AVAILABLE", "RESERVED", "SOLD", "EXPIRED"];
type CodeSummary = { AVAILABLE: number; RESERVED: number; SOLD: number; EXPIRED: number };

type ProductRow = CodeProduct & { price: number; is_active: boolean; sort_order: number };

async function loadCatalog(db: ReturnType<typeof supabaseAdmin>) {
  const [catsRes, prodsRes] = await Promise.all([
    db.from("categories").select("id,name,slug,sort_order").order("sort_order"),
    db.from("products").select("id,name,slug,price,is_active,sort_order,category_id").order("sort_order"),
  ]);
  if (catsRes.error) throw catsRes.error;
  if (prodsRes.error) throw prodsRes.error;
  const catMap = new Map<string, { name: string; slug: string }>();
  for (const c of catsRes.data ?? []) catMap.set(c.id, { name: c.name, slug: c.slug });
  const products: ProductRow[] = (prodsRes.data ?? []).map((p) => {
    const cat = catMap.get(p.category_id);
    return { ...p, category_name: cat?.name ?? "", category_slug: cat?.slug ?? "" };
  });
  return products;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const category = url.searchParams.get("category") === "gs" ? "gs" : "role";
    const productId = url.searchParams.get("product_id") ?? "";
    const status = (url.searchParams.get("status") ?? "").toUpperCase();
    const q = (url.searchParams.get("q") ?? "").replace(/[%_]/g, "").trim().slice(0, 80);
    const sort = url.searchParams.get("sort") === "latest" ? "latest" : "soonest";
    const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);

    const db = supabaseAdmin();
    // Lepas kode RESERVED dari order kedaluwarsa (lazy) supaya status Menunggu akurat.
    await db.rpc("release_expired_order_codes");

    const nowIso = new Date().toISOString();
    const nowMs = Date.parse(nowIso);
    const [products, allRes] = await Promise.all([
      loadCatalog(db),
      db.from("product_codes").select("product_id,status,expires_at"),
    ]);
    if (allRes.error) throw allRes.error;

    const summary: Record<string, CodeSummary> = {};
    for (const row of allRes.data ?? []) {
      if (!summary[row.product_id]) {
        summary[row.product_id] = { AVAILABLE: 0, RESERVED: 0, SOLD: 0, EXPIRED: 0 };
      }
      let st = row.status as keyof CodeSummary;
      if (st === "AVAILABLE" && row.expires_at && Date.parse(row.expires_at) <= nowMs) st = "EXPIRED";
      if (summary[row.product_id][st] !== undefined) summary[row.product_id][st] += 1;
    }

    const catProducts = products.filter((p) => (category === "gs" ? isGsProduct(p) : !isGsProduct(p)));
    const scopeIds = catProducts.map((p) => p.id);
    const targetIds = productId && scopeIds.includes(productId) ? [productId] : scopeIds;

    const scopeSummary: CodeSummary = { AVAILABLE: 0, RESERVED: 0, SOLD: 0, EXPIRED: 0 };
    for (const id of scopeIds) {
      const s = summary[id];
      if (!s) continue;
      scopeSummary.AVAILABLE += s.AVAILABLE;
      scopeSummary.RESERVED += s.RESERVED;
      scopeSummary.SOLD += s.SOLD;
      scopeSummary.EXPIRED += s.EXPIRED;
    }

    let codes: Array<{
      id: string;
      product_id: string;
      product_name: string;
      code: string;
      status: string;
      created_at: string;
      sold_at: string | null;
      expires_at: string;
    }> = [];
    let total = 0;

    if (targetIds.length > 0) {
      let query = db
        .from("product_codes")
        .select("id,product_id,code,status,created_at,sold_at,expires_at", { count: "exact" })
        .in("product_id", targetIds)
        .order("expires_at", { ascending: sort !== "latest" })
        .order("created_at", { ascending: false });
      if (status === "EXPIRED") {
        query = query.eq("status", "AVAILABLE").lte("expires_at", nowIso);
      } else if (status === "AVAILABLE") {
        query = query.eq("status", "AVAILABLE").gt("expires_at", nowIso);
      } else if (STATUSES.includes(status)) {
        query = query.eq("status", status);
      }
      if (q) query = query.ilike("code", `%${q}%`);
      const from = (page - 1) * PER_PAGE;
      const { data, error, count } = await query.range(from, from + PER_PAGE - 1);
      if (error) throw error;
      total = count ?? 0;
      const names = new Map(products.map((p) => [p.id, p.name]));
      codes = (data ?? []).map((c) => ({
        ...c,
        status:
          c.status === "AVAILABLE" && Date.parse(c.expires_at) <= nowMs ? "EXPIRED" : c.status,
        product_name: names.get(c.product_id) ?? "Produk",
      }));
    }

    return NextResponse.json({
      ok: true,
      products,
      summary,
      scope_summary: scopeSummary,
      codes,
      total,
      page,
      per_page: PER_PAGE,
    });
  } catch (e) {
    console.error("GET /api/cyyrell/codes", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const category = body?.category === "gs" ? "gs" : body?.category === "role" ? "role" : "";
    const legacyProductId = String(body?.product_id ?? "");
    const days = Number(body?.days ?? 0);

    if (!category && !legacyProductId)
      return NextResponse.json({ ok: false, error: "CATEGORY_REQUIRED" }, { status: 400 });

    const raw: string[] = Array.isArray(body?.codes)
      ? body.codes.map((c: unknown) => String(c))
      : String(body?.text ?? "").split(/[\r\n,;]+/);

    const list: string[] = [];
    const seen = new Set<string>();
    for (const r of raw) {
      const code = r.trim().toUpperCase();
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
    const products = await loadCatalog(db);

    const rows: Array<{ product_id: string; code: string; status: "AVAILABLE" }> = [];
    const unknown: string[] = [];
    const breakdown: Record<string, number> = {};
    const addRow = (product: CodeProduct, code: string) => {
      rows.push({ product_id: product.id, code, status: "AVAILABLE" });
      breakdown[product.name] = (breakdown[product.name] ?? 0) + 1;
    };

    if (category === "gs") {
      if (!Number.isInteger(days) || days <= 0)
        return NextResponse.json({ ok: false, error: "GS_DURATION_REQUIRED" }, { status: 400 });
      const target = products.find((p) => isGsProduct(p) && gsDays(p) === days);
      if (!target)
        return NextResponse.json({ ok: false, error: "GS_DURATION_NOT_FOUND" }, { status: 404 });
      for (const code of list) {
        if (rawPrefix(code) === "GLOBAL") addRow(target, code);
        else unknown.push(code);
      }
    } else if (category === "role") {
      for (const code of list) {
        const product = matchRoleProduct(code, products);
        if (product) addRow(product, code);
        else unknown.push(code);
      }
    } else {
      // Kompatibilitas lama: product_id dikirim langsung.
      const target = products.find((p) => p.id === legacyProductId);
      if (!target) return NextResponse.json({ ok: false, error: "PRODUCT_NOT_FOUND" }, { status: 404 });
      for (const code of list) addRow(target, code);
    }

    if (rows.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: unknown.length ? "NO_RECOGNIZED_CODES" : "CODES_EMPTY",
          unknownCount: unknown.length,
          unknownSamples: unknown.slice(0, 5),
        },
        { status: 400 },
      );
    }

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

    return NextResponse.json({
      ok: true,
      inserted,
      skipped,
      total: list.length,
      unknownCount: unknown.length,
      unknownSamples: unknown.slice(0, 5),
      breakdown,
    });
  } catch (e) {
    console.error("POST /api/cyyrell/codes", e);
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
      .eq("status", "AVAILABLE")
      .select("id");
    if (error) throw error;
    if (!data || data.length === 0)
      return NextResponse.json({ ok: false, error: "CODE_LOCKED_OR_NOT_FOUND" }, { status: 409 });

    await Promise.all([
      broadcast(TOPIC_STORE, EVENT_STORE, {}),
      broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "codes_update" }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/cyyrell/codes", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
