import { NextResponse, type NextRequest } from "next/server";
import { authCookieOptions, createAuthToken, isPasswordConfigured, isSecureRequest, isValidPassword } from "@/lib/auth";

export async function POST(request: NextRequest) {
  if (!isPasswordConfigured()) {
    return NextResponse.json(
      { ok: false, message: "SITE_PASSWORD is not configured on the server." },
      { status: 500 },
    );
  }

  let body: { password?: string; next?: string } = {};
  try {
    body = (await request.json()) as { password?: string; next?: string };
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request." }, { status: 400 });
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (!isValidPassword(password)) {
    return NextResponse.json({ ok: false, message: "Incorrect password." }, { status: 401 });
  }

  const token = createAuthToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    ...authCookieOptions(isSecureRequest(request)),
    value: token,
  });
  return res;
}
