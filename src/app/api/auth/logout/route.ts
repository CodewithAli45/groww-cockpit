import { NextResponse, type NextRequest } from "next/server";
import { clearAuthCookie, isSecureRequest } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(clearAuthCookie(isSecureRequest(request)));
  return res;
}
