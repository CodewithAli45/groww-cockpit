import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, authCookieOptions, checkAuthToken, clearAuthCookie, createAuthToken, isPasswordConfigured, isSecureRequest } from "@/lib/auth";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/logout", "/offline.html", "/sw.js", "/manifest.webmanifest", "/icon", "/apple-icon"];
const ASSET_EXTENSION = /\.(?:png|jpg|jpeg|gif|svg|ico|webp|txt|xml|css|js|map|woff2?)$/;

function isPublicPath(pathname: string) {
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) return true;
  if (pathname.startsWith("/_next/")) return true;
  return ASSET_EXTENSION.test(pathname);
}

function withCookie<T extends NextResponse>(response: T, value: "extend" | "clear" | null, request: NextRequest) {
  const secure = isSecureRequest(request);
  if (value === "extend") response.cookies.set({ ...authCookieOptions(secure), value: createAuthToken() });
  else if (value === "clear") response.cookies.set(clearAuthCookie(secure));
  return response;
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // If no password configured, don't lock the site (avoids accidental lockout during setup).
  if (!isPasswordConfigured()) return NextResponse.next();

  const token = request.cookies.get(AUTH_COOKIE)?.value;
  const state = checkAuthToken(token);

  if (isPublicPath(pathname)) {
    if (pathname === "/login") {
      if (state === "valid") {
        const url = request.nextUrl.clone();
        url.pathname = "/";
        url.search = "";
        return withCookie(NextResponse.redirect(url), "extend", request);
      }
      if (state === "expired" || state === "invalid") {
        const url = request.nextUrl.clone();
        if (state === "expired") url.searchParams.set("reason", "idle");
        return withCookie(NextResponse.next(), "clear", request);
      }
    }
    return NextResponse.next();
  }

  if (state === "valid") {
    // Sliding window: extend the idle timer on real page/API activity, not on static assets.
    const response = NextResponse.next();
    if (!ASSET_EXTENSION.test(pathname)) response.cookies.set({ ...authCookieOptions(isSecureRequest(request)), value: createAuthToken() });
    return response;
  }

  const expired = state === "expired";
  if (pathname.startsWith("/api/")) {
    return withCookie(
      NextResponse.json({ ok: false, message: expired ? "Session expired after inactivity" : "Unauthorized", reason: expired ? "idle" : undefined }, { status: 401 }),
      "clear",
      request,
    );
  }

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  const next = pathname + (search || "");
  loginUrl.searchParams.set("next", next || "/");
  if (expired) loginUrl.searchParams.set("reason", "idle");
  return withCookie(NextResponse.redirect(loginUrl), "clear", request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
