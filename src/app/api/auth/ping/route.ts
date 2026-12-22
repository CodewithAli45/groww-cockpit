import { NextResponse } from "next/server";

/** Lightweight authenticated endpoint used to sync/refresh the idle session timer. */
export async function POST() {
  return NextResponse.json({ ok: true });
}
