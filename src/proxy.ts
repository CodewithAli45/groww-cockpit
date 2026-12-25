import { NextResponse, type NextRequest } from "next/server";
import {
  AUTH_COOKIE,
  applySecurityHeaders,
  authCookieOptions,
  checkAuthToken,
  clearAuthCookie,
  isPasswordConfigured,
  isSameOriginRequest,
  isSecureRequest,
  refreshAuthToken,
} from "@/lib/auth";

const EXACT_PUBLIC_PATHS = new Set([
  "/login",
  "/api/auth/login",
  "/api/auth/logout",
  "/offline.html",
  "/sw.js",
  "/manifest.webmanifest",
  "/icon",
  "/apple-icon",
  "/favicon.ico",
]);

const PREFIX_PUBLIC_PATHS = ["/_next/static/", "/_next/image/"];

function isPublicPath(pathname: string) {
  if (pathname.includes("\\") || pathname.includes("\0")) return false;
  if (EXACT_PUBLIC_PATHS.has(pathname)) return true;
  return PREFIX_PUBLIC_PATHS.some((prefix) => pathname.startsWith(prefix));
}

function redirectToLogin(request: NextRequest, reason?: string) {
  const { pathname, search } = request.nextUrl;
  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  if (pathname && pathname !== "/login" && pathname.startsWith("/") && !pathname.startsWith("//") && !pathname.includes("\\")) {
    loginUrl.searchParams.set("next", `${pathname}${search || ""}`);
  }
  if (reason) loginUrl.searchParams.set("reason", reason);
  const res = NextResponse.redirect(loginUrl);
  res.cookies.set(clearAuthCookie(isSecureRequest(request)));
  return applySecurityHeaders(res);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const secure = isSecureRequest(request);
  const isApi = pathname === "/api" || pathname.startsWith("/api/");

  // Reject suspicious backslash/null paths outright.
  if (pathname.includes("\\") || pathname.includes("\0")) {
    return applySecurityHeaders(new NextResponse("Bad Request", { status: 400 }));
  }

  // Fail closed when SITE_PASSWORD is not configured.
  if (!isPasswordConfigured()) {
    if (pathname === "/login") return applySecurityHeaders(NextResponse.next());
    if (PREFIX_PUBLIC_PATHS.some((prefix) => pathname.startsWith(prefix)) || pathname === "/favicon.ico") {
      return NextResponse.next();
    }
    if (isApi) {
      return applySecurityHeaders(
        NextResponse.json(
          { ok: false, message: "Authentication is not configured on this server.", reason: "config" },
          { status: 503 },
        ),
      );
    }
    return redirectToLogin(request, "config");
  }

  // Enforce same-origin on mutating API calls.
  const method = request.method.toUpperCase();
  if (isApi && method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && !isSameOriginRequest(request)) {
    return applySecurityHeaders(
      NextResponse.json({ ok: false, message: "Cross-origin request blocked." }, { status: 403 }),
    );
  }

  const rawToken = request.cookies.get(AUTH_COOKIE)?.value;
  const checked = checkAuthToken(rawToken);

  if (isPublicPath(pathname)) {
    if (pathname === "/login") {
      if (checked.status === "valid" && rawToken) {
        const dest = request.nextUrl.clone();
        dest.pathname = "/";
        dest.search = "";
        const res = NextResponse.redirect(dest);
        const refreshed = refreshAuthToken(rawToken);
        if (refreshed) res.cookies.set({ ...authCookieOptions(secure), value: refreshed });
        return applySecurityHeaders(res);
      }
      const res = applySecurityHeaders(NextResponse.next());
      if (rawToken) res.cookies.set(clearAuthCookie(secure));
      return res;
    }
    return NextResponse.next();
  }

  if (checked.status === "valid" && rawToken) {
    const response = applySecurityHeaders(NextResponse.next());
    // Sliding idle refresh while preserving original issuedAt (hard 12h max lifetime).
    const refreshed = refreshAuthToken(rawToken);
    if (refreshed) response.cookies.set({ ...authCookieOptions(secure), value: refreshed });
    return response;
  }

  const reason = checked.status === "expired" ? checked.reason : undefined;
  if (isApi) {
    const res = NextResponse.json(
      {
        ok: false,
        message:
          reason === "max_age"
            ? "Session expired. Please sign in again."
            : reason === "idle"
              ? "Session expired after inactivity."
              : "Unauthorized.",
        reason,
      },
      { status: 401 },
    );
    res.cookies.set(clearAuthCookie(secure));
    return applySecurityHeaders(res);
  }

  return redirectToLogin(request, reason);
}

export const config = {
  // Run on every route except immutable Next.js static bundles and favicon.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
