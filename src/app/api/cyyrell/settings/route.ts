import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { broadcast, EVENT_STORE, TOPIC_STORE } from "@/lib/realtime";

export const dynamic = "force-dynamic";

const EDITABLE = [
  "store_name",
  "qris_merchant_name",
  "announcement",
  "qris_image_url",
  "payment_method",
  "dana_number",
  "dana_holder_name",
];

export async function GET() {
  try {
    const db = supabaseAdmin();
    const { data, error } = await db.from("settings").select("key,value");
    if (error) throw error;
    const settings: Record<string, string> = {};
    for (const s of data ?? []) settings[s.key] = s.value;
    return NextResponse.json({ ok: true, settings });
  } catch (e) {
    console.error("GET /api/cyyrell/settings", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object")
      return NextResponse.json({ ok: false, error: "BODY_INVALID" }, { status: 400 });

    const rows: Array<{ key: string; value: string; updated_at: string }> = [];
    const now = new Date().toISOString();
    for (const key of EDITABLE) {
      if (body[key] === undefined) continue;
      const value = String(body[key] ?? "").trim().slice(0, key === "announcement" ? 500 : 200);
      rows.push({ key, value, updated_at: now });
    }
    if (!rows.length) return NextResponse.json({ ok: false, error: "NOTHING_TO_UPDATE" }, { status: 400 });
    if (rows.some((r) => r.key === "store_name" && !r.value))
      return NextResponse.json({ ok: false, error: "STORE_NAME_REQUIRED" }, { status: 400 });
    if (rows.some((r) => r.key === "payment_method" && !["dana", "qris"].includes(r.value)))
      return NextResponse.json({ ok: false, error: "INVALID_PAYMENT_METHOD" }, { status: 400 });

    const db = supabaseAdmin();
    const { error } = await db.from("settings").upsert(rows, { onConflict: "key" });
    if (error) throw error;

    await broadcast(TOPIC_STORE, EVENT_STORE, {});
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("PUT /api/cyyrell/settings", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
