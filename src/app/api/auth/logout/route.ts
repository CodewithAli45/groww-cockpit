import { NextResponse, type NextRequest } from "next/server";
import { applySecurityHeaders, clearAuthCookie, isSameOriginRequest, isSecureRequest } from "@/lib/auth";

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return applySecurityHeaders(
      NextResponse.json({ ok: false, message: "Cross-origin request blocked." }, { status: 403 }),
    );
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(clearAuthCookie(isSecureRequest(request)));
  return applySecurityHeaders(res);
}
