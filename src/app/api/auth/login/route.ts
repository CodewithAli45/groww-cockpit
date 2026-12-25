import { NextResponse, type NextRequest } from "next/server";
import {
  applySecurityHeaders,
  authCookieOptions,
  createAuthToken,
  isPasswordConfigured,
  isSameOriginRequest,
  isSecureRequest,
  isValidPassword,
} from "@/lib/auth";

export const runtime = "nodejs";

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const MAX_BODY_BYTES = 2048;
const MAX_TRACKED_IPS = 500;

type AttemptRecord = { count: number; firstAttempt: number; lockedUntil: number };
const attempts = new Map<string, AttemptRecord>();

function clientKey(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  return (forwarded || realIp || "local").slice(0, 128);
}

function pruneAttempts(now: number) {
  for (const [key, rec] of attempts) {
    if (rec.lockedUntil <= now && now - rec.firstAttempt > WINDOW_MS) attempts.delete(key);
  }
  while (attempts.size > MAX_TRACKED_IPS) {
    const oldest = attempts.keys().next().value;
    if (oldest === undefined) break;
    attempts.delete(oldest);
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return applySecurityHeaders(
      NextResponse.json({ ok: false, message: "Cross-origin request blocked." }, { status: 403 }),
    );
  }

  if (!isPasswordConfigured()) {
    return applySecurityHeaders(
      NextResponse.json(
        { ok: false, message: "Authentication is not configured on this server.", reason: "config" },
        { status: 503 },
      ),
    );
  }

  const now = Date.now();
  pruneAttempts(now);
  const key = clientKey(request);
  const existing = attempts.get(key);
  if (existing && existing.lockedUntil > now) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.lockedUntil - now) / 1000));
    const res = NextResponse.json(
      { ok: false, message: `Too many failed attempts. Try again in ${Math.ceil(retryAfterSec / 60)} min.` },
      { status: 429 },
    );
    res.headers.set("Retry-After", String(retryAfterSec));
    return applySecurityHeaders(res);
  }

  const rawBody = await request.text().catch(() => "");
  if (!rawBody || rawBody.length > MAX_BODY_BYTES) {
    return applySecurityHeaders(
      NextResponse.json({ ok: false, message: "Invalid request." }, { status: 400 }),
    );
  }

  let body: { password?: unknown } = {};
  try {
    body = JSON.parse(rawBody) as { password?: unknown };
  } catch {
    return applySecurityHeaders(
      NextResponse.json({ ok: false, message: "Invalid request." }, { status: 400 }),
    );
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (!isValidPassword(password)) {
    const record: AttemptRecord =
      existing && now - existing.firstAttempt <= WINDOW_MS
        ? { count: existing.count + 1, firstAttempt: existing.firstAttempt, lockedUntil: existing.lockedUntil }
        : { count: 1, firstAttempt: now, lockedUntil: 0 };
    if (record.count >= MAX_ATTEMPTS) {
      record.lockedUntil = now + LOCKOUT_MS;
    }
    attempts.set(key, record);
    await delay(250);

    if (record.lockedUntil > now) {
      const retryAfterSec = Math.ceil(LOCKOUT_MS / 1000);
      const res = NextResponse.json(
        { ok: false, message: "Too many failed attempts. Access locked for 15 minutes." },
        { status: 429 },
      );
      res.headers.set("Retry-After", String(retryAfterSec));
      return applySecurityHeaders(res);
    }

    return applySecurityHeaders(
      NextResponse.json({ ok: false, message: "Incorrect password." }, { status: 401 }),
    );
  }

  attempts.delete(key);
  const token = createAuthToken(now);
  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    ...authCookieOptions(isSecureRequest(request)),
    value: token,
  });
  return applySecurityHeaders(res);
}
