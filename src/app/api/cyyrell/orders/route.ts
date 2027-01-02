import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const STATUSES = ["PENDING", "WAITING_VERIFICATION", "PAID", "REJECTED", "EXPIRED"];

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const status = (url.searchParams.get("status") ?? "").toUpperCase();
    const q = (url.searchParams.get("q") ?? "").trim();

    const db = supabaseAdmin();
    await db.rpc("release_expired_order_codes");
    let query = db
      .from("orders")
      .select(
        "id,invoice_code,product_id,buyer_email,qty,base_amount,unique_code,total_amount,status,proof_url,admin_note,paid_at,expires_at,created_at",
      )
      .order("created_at", { ascending: false })
      .limit(200);

    if (STATUSES.includes(status)) query = query.eq("status", status);
    if (q) {
      const safe = q.replace(/[%,()]/g, " ").trim();
      if (safe) query = query.or(`invoice_code.ilike.%${safe}%,buyer_email.ilike.%${safe}%`);
    }

    const { data: orders, error } = await query;
    if (error) throw error;

    const list = orders ?? [];
    const pids = Array.from(new Set(list.map((o) => o.product_id)));
    const names: Record<string, string> = {};
    if (pids.length) {
      const { data: prods } = await db.from("products").select("id,name").in("id", pids);
      for (const p of prods ?? []) names[p.id] = p.name;
    }

    // Item keranjang per order (multi-produk).
    const orderIds = list.map((o) => o.id);
    const itemsMap: Record<
      string,
      Array<{ product_id: string; product_name: string; price: number; qty: number }>
    > = {};
    if (orderIds.length) {
      const { data: allItems } = await db
        .from("order_items")
        .select("order_id,product_id,product_name,price,qty")
        .in("order_id", orderIds)
        .order("created_at", { ascending: true });
      for (const it of allItems ?? []) {
        (itemsMap[it.order_id] ??= []).push({
          product_id: it.product_id,
          product_name: it.product_name,
          price: it.price,
          qty: it.qty,
        });
      }
    }

    const proofPaths = list.map((o) => o.proof_url).filter((p): p is string => !!p);
    const signedMap: Record<string, string> = {};
    if (proofPaths.length) {
      const { data: signed } = await db.storage
        .from("payment-proofs")
        .createSignedUrls(proofPaths, 3600);
      for (const s of signed ?? []) {
        if (s.path && s.signedUrl) signedMap[s.path] = s.signedUrl;
      }
    }

    return NextResponse.json({
      ok: true,
      orders: list.map((o) => ({
        ...o,
        product_name: names[o.product_id] ?? "Produk",
        items: itemsMap[o.id] ?? [],
        proof_signed_url: o.proof_url ? signedMap[o.proof_url] ?? null : null,
      })),
    });
  } catch (e) {
    console.error("GET /api/cyyrell/orders", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
