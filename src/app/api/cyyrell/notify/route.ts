import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { APK_VERSION } from "@/lib/apk";

export const dynamic = "force-dynamic";

/** Ringkasan event terbaru untuk notifikasi native APK admin (dipoll service Android). */
export async function GET() {
  try {
    const db = supabaseAdmin();
    // Bersihkan chat yang lebih tua dari 7 hari (best-effort, ringan).
    await db.rpc("purge_expired_chats").then(() => null, () => null);
    const [ordersRes, proofsRes, msgsRes, roomsRes] = await Promise.all([
      db
        .from("orders")
        .select("id,invoice_code,buyer_email,product_id,total_amount,created_at")
        .order("created_at", { ascending: false })
        .limit(8),
      db
        .from("orders")
        .select("id,invoice_code,buyer_email,updated_at,proof_url")
        .eq("status", "WAITING_VERIFICATION")
        .not("proof_url", "is", null)
        .order("updated_at", { ascending: false })
        .limit(8),
      db
        .from("chat_messages")
        .select("id,room_id,message,created_at")
        .eq("sender_role", "BUYER")
        .order("created_at", { ascending: false })
        .limit(8),
      db.from("chat_rooms").select("id,buyer_name,buyer_email,invoice_code,unread_admin_count"),
    ]);

    if (ordersRes.error) throw ordersRes.error;

    const orders = ordersRes.data ?? [];
    const pids = Array.from(new Set(orders.map((o) => o.product_id)));
    const names: Record<string, string> = {};
    if (pids.length) {
      const { data: prods } = await db.from("products").select("id,name").in("id", pids);
      for (const p of prods ?? []) names[p.id] = p.name;
    }

    const rooms = roomsRes.data ?? [];
    const roomMap: Record<string, { buyer_name: string | null; buyer_email: string | null; invoice_code: string | null }> = {};
    let unreadChats = 0;
    for (const r of rooms) {
      roomMap[r.id] = {
        buyer_name: r.buyer_name,
        buyer_email: r.buyer_email,
        invoice_code: r.invoice_code,
      };
      unreadChats += r.unread_admin_count ?? 0;
    }

    return NextResponse.json(
      {
        ok: true,
        apk_version: APK_VERSION,
        orders: orders.map((o) => ({
          id: o.id,
          invoice_code: o.invoice_code,
          buyer_email: o.buyer_email,
          total_amount: o.total_amount,
          product_name: names[o.product_id] ?? "Produk",
        })),
        proofs: (proofsRes.data ?? []).map((p) => ({
          id: p.id,
          invoice_code: p.invoice_code,
          buyer_email: p.buyer_email,
          updated_at: p.updated_at,
          proof_url: p.proof_url,
        })),
        chats: (msgsRes.data ?? []).map((m) => ({
          id: m.id,
          room_id: m.room_id,
          message: m.message,
          created_at: m.created_at,
          buyer_name: roomMap[m.room_id]?.buyer_name ?? null,
          buyer_email: roomMap[m.room_id]?.buyer_email ?? null,
          invoice_code: roomMap[m.room_id]?.invoice_code ?? null,
        })),
        unread_chats: unreadChats,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    console.error("GET /api/cyyrell/notify", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
