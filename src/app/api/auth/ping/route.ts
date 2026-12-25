import { NextResponse, type NextRequest } from "next/server";
import { applySecurityHeaders, requireApiAuth } from "@/lib/auth";

/** Lightweight authenticated endpoint used to sync/refresh the idle session timer. */
export async function POST(request: NextRequest) {
  const denied = requireApiAuth(request);
  if (denied) return denied;
  return applySecurityHeaders(NextResponse.json({ ok: true }));
}
