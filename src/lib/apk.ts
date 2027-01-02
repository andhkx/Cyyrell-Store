/**
 * Versi APK admin — satu tempat untuk mengubah versi.
 * File APK ada di public/downloads/CyyrellStore-V<major>.<minor>.apk.
 * Catatan: setelah build APK baru, samakan angka di sini + di AndroidManifest.java
 * dan ganti nama file APK di public/downloads sesuai versinya.
 */
export const APK_VERSION = "1.4.0";
export const APK_VERSION_CODE = 5;

/** Nama file APK mengikuti versi: CyyrellStore-V1.4.apk (versi 1.4.x -> V1.4). */
export function apkFileName(version: string = APK_VERSION): string {
  const parts = version.split(".");
  return `CyyrellStore-V${parts[0]}.${parts[1] ?? 0}.apk`;
}

export const APK_FILE = apkFileName();
export const APK_URL = `/downloads/${APK_FILE}`;
export const APK_NOTES = "Notifikasi native APK admin (pesanan, bukti bayar, chat).";

/** Bandingkan dua versi semver sederhana ("1.2.0" > "1.1.0"). */
export function isNewerVersion(latest: string, current: string | null | undefined): boolean {
  if (!current) return false;
  const a = latest.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const b = current.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}
