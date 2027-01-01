/** URL publik situs. Ganti lewat env NEXT_PUBLIC_SITE_URL saat domain custom sudah aktif. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://cyyrell.web.id"
).replace(/\/+$/, "");

/** Site key Turnstile bersifat publik; fallback ini menjaga widget tetap tampil walau env build belum diset. */
export const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "0x4AAAAAAHM0q6CTdK89Y-KH";

export const SITE_KEYWORDS = [
  "Jester",
  "Jester Project",
  "kode Jester",
  "kode redeem Jester",
  "kode redeem Jester Project",
  "APK Bug",
  "APK Bug WA",
  "Role Jester Project",
  "Global Sender Jester",
  "Cyyrell Store",
];
