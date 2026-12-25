import { createHmac, createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { applySecurityHeaders, requireApiAuth } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { calculateGrowwTrade } from "@/lib/growwMath";

export const runtime = "nodejs";
const API = "https://api.groww.in/v1";

function decodeBase32(value: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of value.toUpperCase().replace(/=|\s/g, "")) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid GROWW_TOTP_SECRET (expected base32).");
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

function totp(secret: string): string {
  const counter = Math.floor(Date.now() / 30_000);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hash = createHmac("sha1", decodeBase32(secret)).update(msg).digest();
  const offset = hash[hash.length - 1] & 0x0f;
  const code = (hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

async function getAccessToken(): Promise<string> {
  if (process.env.GROWW_ACCESS_TOKEN) return process.env.GROWW_ACCESS_TOKEN;
  const key = process.env.GROWW_API_KEY;
  const secret = process.env.GROWW_API_SECRET;
  const configuredTotp = process.env.GROWW_TOTP_SECRET;
  const tokenCandidate = process.env.GROWW_TOTP_TOKEN;
  const totpSecret = configuredTotp || (tokenCandidate && tokenCandidate.length >= 16 && /^[A-Z2-7]+=*$/i.test(tokenCandidate) ? tokenCandidate : undefined);
  if (!key) throw new Error("Missing Groww API credentials. Add GROWW_ACCESS_TOKEN or GROWW_API_KEY.");
  const body: Record<string, string> = {};
  if (totpSecret) {
    body.key_type = "totp";
    body.totp = totp(totpSecret);
  } else if (secret) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    body.key_type = "approval";
    body.timestamp = timestamp;
    body.checksum = createHash("sha256").update(secret + timestamp).digest("hex");
  } else {
    throw new Error("Missing token: provide GROWW_ACCESS_TOKEN, or GROWW_API_SECRET (and optional GROWW_TOTP_SECRET).");
  }
  const response = await fetch(`${API}/token/api/access`, {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body), cache: "no-store",
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json?.error?.message ?? "Groww could not generate an access token.");
  if (json?.status === "FAILURE") throw new Error(json?.error?.message ?? "Groww rejected the token request.");
  // Groww's documented token endpoint returns `token` at the response root.
  const token = json?.token ?? json?.payload?.token ?? json?.access_token ?? json?.payload?.access_token;
  if (!token) throw new Error("Groww token response did not contain an access token.");
  return token as string;
}

async function growwGet(token: string, path: string) {
  const response = await fetch(`${API}${path}`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "X-API-VERSION": "1.0" },
    cache: "no-store",
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json?.error?.message ?? `Groww request failed (${response.status}).`);
  if (json?.status === "FAILURE") throw new Error(json?.error?.message ?? "Groww rejected the request.");
  return json?.payload ?? json;
}

type Order = {
  groww_order_id: string; trading_symbol: string; order_status: string; transaction_type: "BUY" | "SELL";
  product?: string; filled_quantity?: number; average_fill_price?: number; exchange_time?: string; created_at?: string;
  trade_date?: string;
};

function timeOf(order: Order) {
  return order.exchange_time ?? order.created_at ?? order.trade_date ?? new Date().toISOString();
}

function tradeDateOf(order: Order): string | null {
  const value = order.trade_date ?? order.exchange_time ?? order.created_at;
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

  // Groww's timestamps without a timezone are exchange-local; keep their date prefix.
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    const localDate = value.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(localDate) ? localDate : null;
  }

  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(timestamp);
}

type PairedTrade = { row: Record<string, unknown>; legacySuffix: string };

function pairRoundTrips(orders: Order[]): PairedTrade[] {
  const sorted = [...orders].filter((o) => Number(o.filled_quantity) > 0 && Number(o.average_fill_price) > 0
    && ["COMPLETE", "COMPLETED", "EXECUTED", "FILLED"].includes(o.order_status.toUpperCase())
    && ["MIS", "INTRADAY"].includes((o.product ?? "").toUpperCase())
    && tradeDateOf(o) !== null)
    .sort((a, b) => Date.parse(timeOf(a)) - Date.parse(timeOf(b)));
  const inventory = new Map<string, { order: Order; remaining: number }[]>();
  const rows: PairedTrade[] = [];
  for (const order of sorted) {
    const tradeDate = tradeDateOf(order)!;
    const symbol = order.trading_symbol.replace(/-EQ$/, "");
    const opposite: "BUY" | "SELL" = order.transaction_type === "BUY" ? "SELL" : "BUY";
    const key = `${tradeDate}:${symbol}:${opposite}`;
    let remaining = Number(order.filled_quantity);
    const queue = inventory.get(key) ?? [];
    while (remaining > 0 && queue.length > 0) {
      const opening = queue[0];
      const qty = Math.min(remaining, opening.remaining);
      const entryOrder = opening.order;
      const exitOrder = order;
      const side = entryOrder.transaction_type;
      const entryPrice = Number(entryOrder.average_fill_price);
      const exitPrice = Number(exitOrder.average_fill_price);
      const math = calculateGrowwTrade({ side, entryPrice, exitPrice, qty, leverage: 5 });
      const stableId = [tradeDate, symbol, entryOrder.groww_order_id, exitOrder.groww_order_id].join(":");
      rows.push({
        row: {
          groww_order_id: stableId, trade_date: tradeDate, stock: symbol, side, qty,
          entry_time: timeOf(entryOrder), entry_price: entryPrice, exit_time: timeOf(exitOrder), exit_price: exitPrice,
          notes: `Synced read-only from Groww. Estimated net ₹${math.netPnl.toFixed(2)} after charges.`,
        },
        // Older sync versions prefixed every imported trade with the sync date.
        legacySuffix: `:${symbol}:${entryOrder.groww_order_id}:${exitOrder.groww_order_id}`,
      });
      remaining -= qty;
      opening.remaining -= qty;
      if (opening.remaining === 0) queue.shift();
    }
    inventory.set(key, queue);
    if (remaining > 0) {
      const ownKey = `${tradeDate}:${symbol}:${order.transaction_type}`;
      const ownQueue = inventory.get(ownKey) ?? [];
      ownQueue.push({ order, remaining });
      inventory.set(ownKey, ownQueue);
    }
  }
  return rows;
}

export async function POST(request: NextRequest) {
  const denied = requireApiAuth(request);
  if (denied) return denied;
  try {
    const token = await getAccessToken();
    const [orderData, positions, margins] = await Promise.all([
      growwGet(token, "/order/list?segment=CASH&page=0&page_size=100"),
      growwGet(token, "/positions/user?segment=CASH"),
      growwGet(token, "/margins/detail/user"),
    ]);
    const orders = (orderData?.order_list ?? []) as Order[];
    const pairedTrades = pairRoundTrips(orders);
    const rows = pairedTrades.map(({ row }) => row);
    if (rows.length) {
      const supabase = createSupabaseAdminClient();
      const { data: existing, error: readError } = await supabase.from("trades")
        .select("id,groww_order_id")
        .not("groww_order_id", "is", null);
      if (readError) throw new Error(`Could not check prior Groww imports: ${readError.message}`);

      // Correct rows imported by older versions without changing their journal row IDs.
      for (const { row, legacySuffix } of pairedTrades) {
        const existingRow = existing?.find((trade) => trade.groww_order_id
          && /^\d{4}-\d{2}-\d{2}:/.test(trade.groww_order_id)
          && trade.groww_order_id.endsWith(legacySuffix));
        if (existingRow && existingRow.groww_order_id !== row.groww_order_id) {
          const { error } = await supabase.from("trades").update(row).eq("id", existingRow.id);
          if (error) throw new Error(`Could not correct a prior Groww import: ${error.message}`);
        }
      }

      const { error } = await supabase.from("trades").upsert(rows, { onConflict: "groww_order_id" });
      if (error) throw new Error(`Supabase upsert failed: ${error.message}`);
    }
    return applySecurityHeaders(NextResponse.json({ ok: true, synced: rows.length, availableMargin: margins, openPositions: positions }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Groww sync failed.";
    const missing = /missing|token|expired|unauthor/i.test(message);
    return applySecurityHeaders(NextResponse.json({ ok: false, synced: 0, message: missing ? `${message} Manual trade logging remains available.` : message }, { status: missing ? 200 : 502 }));
  }
}
