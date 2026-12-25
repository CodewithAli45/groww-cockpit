import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ABSOLUTE_TIMEOUT_SECONDS, AUTH_COOKIE, IDLE_TIMEOUT_SECONDS } from "./auth-constants";

export { ABSOLUTE_TIMEOUT_SECONDS, AUTH_COOKIE, IDLE_TIMEOUT_SECONDS };

const MAX_PASSWORD_LENGTH = 512;
const TOKEN_REGEX = /^v1\.(\d{10,12})\.(\d{10,12})\.([a-f0-9]{32})\.([a-f0-9]{64})$/;

function getPassword() {
  return process.env.SITE_PASSWORD ?? "";
}

export function isPasswordConfigured() {
  return getPassword().trim().length > 0;
}

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest();
}

function deriveSigningKey() {
  return createHmac("sha256", getPassword()).update("groww-cockpit-signing-key-v1").digest();
}

function signPayload(payload: string) {
  return createHmac("sha256", deriveSigningKey()).update(payload, "utf8").digest("hex");
}

function safeEqualDigest(a: string, b: string) {
  return timingSafeEqual(sha256(a), sha256(b));
}

export function isValidPassword(input: string) {
  const password = getPassword();
  if (!isPasswordConfigured()) return false;
  if (typeof input !== "string" || input.length === 0 || input.length > MAX_PASSWORD_LENGTH) return false;
  // Hash both sides to fixed 32-byte digests so comparison does not leak password length.
  return timingSafeEqual(sha256(input), sha256(password));
}

/**
 * Token format: "v1.<issuedAtSec>.<lastActiveSec>.<nonceHex>.<hmacHex>"
 * Both timestamps and nonce are HMAC-signed so the client cannot forge or extend them.
 */
export function createAuthToken(now = Date.now(), issuedAtSec?: number, nonceHex?: string) {
  if (!isPasswordConfigured()) return "";
  const nowSec = Math.floor(now / 1000);
  const issued = issuedAtSec ?? nowSec;
  const nonce = nonceHex ?? randomBytes(16).toString("hex");
  const payload = `v1.${issued}.${nowSec}.${nonce}`;
  return `${payload}.${signPayload(payload)}`;
}

export type TokenCheckResult =
  | { status: "valid"; issuedAt: number; lastActive: number; nonce: string }
  | { status: "expired"; reason: "idle" | "max_age" }
  | { status: "invalid" };

export function checkAuthToken(token: string | undefined | null, now = Date.now()): TokenCheckResult {
  if (!token || !isPasswordConfigured()) return { status: "invalid" };
  const match = token.match(TOKEN_REGEX);
  if (!match) return { status: "invalid" };

  const issuedAt = Number(match[1]);
  const lastActive = Number(match[2]);
  const nonce = match[3];
  const signature = match[4];

  if (!Number.isSafeInteger(issuedAt) || !Number.isSafeInteger(lastActive)) return { status: "invalid" };
  const payload = `v1.${match[1]}.${match[2]}.${nonce}`;
  if (!safeEqualDigest(signature, signPayload(payload))) return { status: "invalid" };

  const nowSec = Math.floor(now / 1000);
  // Reject future timestamps (allow minor clock skew) and inverted timestamps.
  if (issuedAt > nowSec + 30 || lastActive > nowSec + 30 || lastActive < issuedAt) return { status: "invalid" };

  if (nowSec - issuedAt > ABSOLUTE_TIMEOUT_SECONDS) return { status: "expired", reason: "max_age" };
  if (nowSec - lastActive > IDLE_TIMEOUT_SECONDS) return { status: "expired", reason: "idle" };
  return { status: "valid", issuedAt, lastActive, nonce };
}

export function refreshAuthToken(token: string, now = Date.now()) {
  const checked = checkAuthToken(token, now);
  if (checked.status !== "valid") return "";
  return createAuthToken(now, checked.issuedAt, checked.nonce);
}

export function isSecureRequest(request: { nextUrl: { protocol: string }; headers: Headers }) {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded) return forwarded === "https";
  return request.nextUrl.protocol === "https:";
}

export function isSameOriginRequest(request: { headers: Headers; nextUrl: { host: string } }) {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients without Origin still require the valid HttpOnly cookie.
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim().toLowerCase();
  const host = (request.headers.get("host") ?? request.nextUrl.host).trim().toLowerCase();
  return originHost === host || (Boolean(forwardedHost) && originHost === forwardedHost);
}

export function authCookieOptions(secure = false) {
  return {
    name: AUTH_COOKIE,
    httpOnly: true,
    sameSite: "strict" as const,
    secure,
    path: "/",
    maxAge: ABSOLUTE_TIMEOUT_SECONDS,
  };
}

export function clearAuthCookie(secure = false) {
  return {
    name: AUTH_COOKIE,
    value: "",
    path: "/",
    maxAge: 0,
    httpOnly: true,
    sameSite: "strict" as const,
    secure,
  };
}

export function applySecurityHeaders<T extends NextResponse>(response: T): T {
  response.headers.set("Cache-Control", "no-store, private, max-age=0");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return response;
}

/**
 * Defense-in-depth guard called directly inside protected API route handlers.
 * Returns a NextResponse error if unauthorized/misconfigured/cross-origin, or null when allowed.
 */
export function requireApiAuth(request: NextRequest): NextResponse | null {
  if (!isPasswordConfigured()) {
    return applySecurityHeaders(
      NextResponse.json(
        { ok: false, message: "Authentication is not configured on this server.", reason: "config" },
        { status: 503 },
      ),
    );
  }

  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && !isSameOriginRequest(request)) {
    return applySecurityHeaders(
      NextResponse.json({ ok: false, message: "Cross-origin request blocked." }, { status: 403 }),
    );
  }

  const checked = checkAuthToken(request.cookies.get(AUTH_COOKIE)?.value);
  if (checked.status !== "valid") {
    const expired = checked.status === "expired";
    const res = NextResponse.json(
      {
        ok: false,
        message: expired
          ? checked.reason === "max_age"
            ? "Session expired. Please sign in again."
            : "Session expired after inactivity."
          : "Unauthorized.",
        reason: expired ? checked.reason : undefined,
      },
      { status: 401 },
    );
    res.cookies.set(clearAuthCookie(isSecureRequest(request)));
    return applySecurityHeaders(res);
  }

  return null;
}
