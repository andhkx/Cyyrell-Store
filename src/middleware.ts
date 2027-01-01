import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/admin";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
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
    "/cyyrell",
    "/cyyrell/:path*",
    "/cyyrell-login",
    "/api/cyyrell/:path*",
    "/cyyrells",
    "/cyyrells/:path*",
    "/cyyrells-login",
  ],
};
