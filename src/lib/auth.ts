import { createHmac, timingSafeEqual } from "node:crypto";
import { AUTH_COOKIE, IDLE_TIMEOUT_SECONDS } from "./auth-constants";

export { AUTH_COOKIE, IDLE_TIMEOUT_SECONDS };
const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days max lifetime if continuously active

function getPassword() {
  return process.env.SITE_PASSWORD ?? "";
}

export function isPasswordConfigured() {
  return getPassword().length > 0;
}

function sign(payload: string) {
  return createHmac("sha256", getPassword()).update(`groww-cockpit-site-auth:${payload}`).digest("hex");
}

function safeEqual(a: string, b: string) {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

export function isValidPassword(input: string) {
  const password = getPassword();
  if (!password || !input) return false;
  const aBuf = Buffer.from(input);
  const bBuf = Buffer.from(password);
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

/** Token = "<lastActiveEpochSeconds>.<hmac>" — the timestamp is signed so it cannot be extended by the client. */
export function createAuthToken(now = Date.now()) {
  if (!isPasswordConfigured()) return "";
  const lastActive = Math.floor(now / 1000);
  return `${lastActive}.${sign(String(lastActive))}`;
}

export function checkAuthToken(token: string | undefined | null, now = Date.now()): "valid" | "expired" | "invalid" {
  if (!token || !isPasswordConfigured()) return "invalid";
  const match = token.match(/^(\d{10,12})\.([a-f0-9]{64})$/);
  if (!match) return "invalid";
  const lastActive = Number(match[1]);
  if (!Number.isSafeInteger(lastActive)) return "invalid";
  if (!safeEqual(match[2], sign(match[1]))) return "invalid";

  const nowSec = Math.floor(now / 1000);
  // Allow small clock skew, but reject timestamps in the future.
  if (lastActive > nowSec + 60) return "invalid";
  if (nowSec - lastActive > IDLE_TIMEOUT_SECONDS) return "expired";
  return "valid";
}

export function isSecureRequest(request: { nextUrl: { protocol: string }; headers: Headers }) {
  const forwarded = request.headers.get("x-forwarded-proto");
  return (forwarded ?? request.nextUrl.protocol) === "https:" || forwarded === "https";
}

export function authCookieOptions(secure = false) {
  return {
    name: AUTH_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: AUTH_COOKIE_MAX_AGE,
  };
}

export function clearAuthCookie(secure = false) {
  return {
    name: AUTH_COOKIE,
    value: "",
    path: "/",
    maxAge: 0,
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
  };
}
