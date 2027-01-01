import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/admin";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Domain lama (workers.dev) & www dialihkan permanen ke domain utama.
  const host = (req.headers.get("host") || req.nextUrl.hostname).split(":")[0].toLowerCase();
  if (host.endsWith(".workers.dev") || host === "www.cyyrell.web.id") {
    const url = req.nextUrl.clone();
    url.protocol = "https:";
    url.host = "cyyrell.web.id";
    url.port = "";
    return NextResponse.redirect(url, 308);
  }

  const token = req.cookies.get(ADMIN_COOKIE)?.value;
  const ok = await verifySessionToken(token);

  if (pathname === "/cyyrells" || pathname.startsWith("/cyyrells/") || pathname === "/cyyrells-login") {
    const url = req.nextUrl.clone();
    url.pathname = pathname === "/cyyrells-login" ? "/cyyrell-login" : pathname.replace(/^\/cyyrells/, "/cyyrell");
    return NextResponse.redirect(url, 308);
  }

  const isAdminPage = pathname === "/cyyrell" || pathname.startsWith("/cyyrell/");
  const isAdminApi = pathname.startsWith("/api/cyyrell/") && pathname !== "/api/cyyrell/login";

  if (isAdminPage && !ok) {
    const url = req.nextUrl.clone();
    url.pathname = "/cyyrell-login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (isAdminApi && !ok) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (pathname === "/cyyrell-login" && ok) {
    const url = req.nextUrl.clone();
    url.pathname = "/cyyrell";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|assets/|downloads/|sw.js|manifest\\.webmanifest|manifest-admin\\.webmanifest).*)",
  ],
};
