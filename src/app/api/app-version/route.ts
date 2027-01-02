import { NextResponse } from "next/server";
import { APK_NOTES, APK_URL, APK_VERSION, APK_VERSION_CODE } from "@/lib/apk";

export const dynamic = "force-dynamic";

/** Versi APK admin terbaru; dipakai untuk notifikasi update di APK. */
export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      version: APK_VERSION,
      versionCode: APK_VERSION_CODE,
      url: APK_URL,
      notes: APK_NOTES,
    },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
  );
}
