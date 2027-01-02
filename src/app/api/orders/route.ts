import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isEmail } from "@/lib/format";
import { broadcast, EVENT_ADMIN, TOPIC_ADMIN } from "@/lib/realtime";
import { clientIp, rateLimit, tooManyRequests, verifyTurnstile } from "@/lib/security";

export const dynamic = "force-dynamic";

function randomInvoice(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  // 6 karakter acak (~1 miliar kombinasi/hari) supaya invoice tidak mudah ditebak.
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return `CYY-${ymd}-${code}`;
}

type IncomingItem = { product_id: string; qty: number };

/** Normalisasi input: dukung format lama (product_id + qty) dan baru (items[]). */
function parseItems(body: unknown): IncomingItem[] | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const raw = Array.isArray(b.items) ? b.items : null;
  const list: IncomingItem[] = [];
  if (raw) {
    for (const it of raw) {
      const rec = (it ?? {}) as Record<string, unknown>;
      const product_id = String(rec.product_id ?? "");
      const qty = Number(rec.qty ?? 1);
      if (!product_id) return null;
      if (!Number.isInteger(qty) || qty < 1 || qty > 20) return null;
      list.push({ product_id, qty });
    }
  } else {
    const product_id = String(b.product_id ?? "");
    const qty = Number(b.qty ?? 1);
    if (!product_id) return null;
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) return null;
    list.push({ product_id, qty });
  }
  if (list.length === 0 || list.length > 20) return null;

  // Gabungkan duplikat produk yang sama.
  const merged = new Map<string, number>();
  for (const it of list) {
    const total = (merged.get(it.product_id) ?? 0) + it.qty;
    if (total > 20) return null;
    merged.set(it.product_id, total);
  }
  return Array.from(merged, ([product_id, qty]) => ({ product_id, qty }));
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`order-create:${ip}`, 8, 600);
    if (!limit.ok) return tooManyRequests(limit.retryAfter);

    const body = await req.json().catch(() => null);

    const human = await verifyTurnstile(body?.turnstileToken, ip);
    if (!human) return NextResponse.json({ ok: false, error: "TURNSTILE_FAILED" }, { status: 400 });

    const buyerEmail = String((body as { buyer_email?: unknown } | null)?.buyer_email ?? "")
      .trim()
      .toLowerCase();
    if (!isEmail(buyerEmail) || buyerEmail.length > 160)
      return NextResponse.json({ ok: false, error: "EMAIL_INVALID" }, { status: 400 });

    const items = parseItems(body);
    if (!items) return NextResponse.json({ ok: false, error: "QTY_INVALID" }, { status: 400 });

    const db = supabaseAdmin();
    const pids = items.map((i) => i.product_id);
    const [{ data: products }, { data: paymentRow }] = await Promise.all([
      db.from("products").select("id,price,is_active,name").in("id", pids),
      db.from("settings").select("value").eq("key", "payment_method").maybeSingle(),
    ]);

    const prodMap = new Map<string, { id: string; price: number; is_active: boolean; name: string }>();
    for (const p of products ?? []) prodMap.set(p.id, p);

    const lines: Array<{ product_id: string; product_name: string; price: number; qty: number }> = [];
    for (const it of items) {
      const p = prodMap.get(it.product_id);
      if (!p || !p.is_active)
        return NextResponse.json({ ok: false, error: "PRODUCT_NOT_FOUND" }, { status: 404 });
      lines.push({ product_id: p.id, product_name: p.name, price: p.price, qty: it.qty });
    }

    // Cek stok tiap produk sekaligus (kode AVAILABLE yang belum kedaluwarsa).
    const nowIso = new Date().toISOString();
    const stockChecks = await Promise.all(
      items.map((it) =>
        db
          .from("product_codes")
          .select("id", { count: "exact", head: true })
          .eq("product_id", it.product_id)
          .eq("status", "AVAILABLE")
          .gt("expires_at", nowIso)
          .then(({ count }) => ({ product_id: it.product_id, available: count ?? 0, qty: it.qty })),
      ),
    );
    const short = stockChecks.find((s) => s.available < s.qty);
    if (short)
      return NextResponse.json(
        { ok: false, error: "INSUFFICIENT_STOCK", product_id: short.product_id, stock: short.available },
        { status: 409 },
      );

    const base = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
    const totalQty = lines.reduce((sum, l) => sum + l.qty, 0);
    const payload = {
      // Kolom lama dipertahankan untuk kompatibilitas (produk pertama).
      product_id: lines[0].product_id,
      buyer_email: buyerEmail,
      qty: totalQty,
      base_amount: base,
      unique_code: 0,
      total_amount: base,
      status: "PENDING" as const,
      payment_method: paymentRow?.value === "qris" ? "qris" : "dana",
      // Batas pembayaran 30 menit: cukup untuk transfer + unggah bukti, stok tidak tertahan lama.
      expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    };

    let order: { id: string; invoice_code: string } | null = null;
    for (let attempt = 0; attempt < 5 && !order; attempt++) {
      const { data, error } = await db
        .from("orders")
        .insert({ ...payload, invoice_code: randomInvoice() })
        .select("id,invoice_code")
        .single();
      if (!error) order = data;
      else if (error.code !== "23505") throw error;
    }
    if (!order) return NextResponse.json({ ok: false, error: "INVOICE_GENERATION_FAILED" }, { status: 500 });

    const { error: itemErr } = await db
      .from("order_items")
      .insert(lines.map((l) => ({ ...l, order_id: order!.id })));
    if (itemErr) {
      await db.from("orders").delete().eq("id", order.id);
      throw itemErr;
    }

    // Tahan (RESERVED) kode untuk order ini; lepas otomatis kalau ditolak/kedaluwarsa.
    const { error: reserveErr } = await db.rpc("reserve_order_codes", { p_order_id: order.id });
    if (reserveErr) {
      await db.from("orders").delete().eq("id", order.id);
      if ((reserveErr.message || "").includes("INSUFFICIENT_STOCK"))
        return NextResponse.json({ ok: false, error: "INSUFFICIENT_STOCK" }, { status: 409 });
      throw reserveErr;
    }

    await broadcast(TOPIC_ADMIN, EVENT_ADMIN, { type: "new_order" });

    return NextResponse.json({ ok: true, invoice_code: order.invoice_code });
  } catch (e) {
    console.error("POST /api/orders", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
