/** URL publik situs. Ganti lewat env NEXT_PUBLIC_SITE_URL saat domain custom sudah aktif. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://cyyrellstore.andhikaputrach273.workers.dev"
).replace(/\/+$/, "");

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
