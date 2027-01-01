/**
 * Best-effort Supabase Realtime broadcast via HTTP (server side, service role).
 * Clients subscribe to broadcast channels with the anon key — no table RLS needed.
 * Payloads carry only non-sensitive signal data (never codes, emails, or message bodies).
 */
export async function broadcast(
  topic: string,
  event: string,
  payload: Record<string, unknown> = {},
): Promise<void> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return;
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messages: [{ topic, event, payload }] }),
    });
  } catch {
    // realtime is best-effort; polling fallback still works
  }
}

export const TOPIC_ADMIN = "cyy-admin";
export const TOPIC_STORE = "cyy-store";
export const EVENT_ADMIN = "admin-event";
export const EVENT_STORE = "store-update";
export const EVENT_ORDER = "order-update";
export const EVENT_CHAT = "chat-update";
export function topicOrder(invoice: string) {
  return `cyy-order-${invoice.toUpperCase()}`;
}
export function topicChat(token: string) {
  return `cyy-chat-${token}`;
}
