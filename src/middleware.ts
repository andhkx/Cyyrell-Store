import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, verifySessionToken } from "@/lib/admin";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get(ADMIN_COOKIE)?.value;
  const ok = await verifySessionToken(token);

  const isAdminPage = pathname === "/cyyrells" || pathname.startsWith("/cyyrells/");
  const isAdminApi = pathname.startsWith("/api/cyyrells/") && pathname !== "/api/cyyrells/login";

  if (isAdminPage && !ok) {
    const url = req.nextUrl.clone();
    url.pathname = "/cyyrells-login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (isAdminApi && !ok) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (pathname === "/cyyrells-login" && ok) {
    const url = req.nextUrl.clone();
    url.pathname = "/cyyrells";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/cyyrells", "/cyyrells/:path*", "/cyyrells-login", "/api/cyyrells/:path*"],
};
