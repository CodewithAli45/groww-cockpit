import { NextRequest, NextResponse } from "next/server";
import { applySecurityHeaders, requireApiAuth } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const DEFAULT_SYMBOLS = ["TATASTEEL", "NTPC", "BHEL", "POWERGRID", "BPCL", "GAIL", "SAIL", "COALINDIA"];

function istDate() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

type MarketLevel = { stock: string; pdh: number; pdl: number; pdc: number };

async function fetchLevels(symbol: string, today: string): Promise<MarketLevel> {
  const endpoint = process.env.NSE_MARKET_DATA_URL;
  const url = endpoint
    ? endpoint.replaceAll("{symbol}", `${symbol}.NS`)
    : `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}.NS?interval=1d&range=5d`;
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 GrowwCockpit/1.0" }, cache: "no-store" });
  if (!response.ok) throw new Error(`${symbol}: market data returned HTTP ${response.status}`);
  const json = await response.json();
  const chart = json?.chart?.result?.[0];
  if (!chart) throw new Error(`${symbol}: no Yahoo chart data returned`);
  const timezone = chart.meta?.exchangeTimezoneName || "Asia/Kolkata";
  const quote = chart.indicators?.quote?.[0];
  const dates = (chart.timestamp ?? []).map((stamp: number) => new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(stamp * 1000)));
  let index = -1;
  for (let i = dates.length - 1; i >= 0; i--) {
    if (dates[i] < today && quote?.high?.[i] != null && quote?.low?.[i] != null && quote?.close?.[i] != null) { index = i; break; }
  }
  if (index < 0) throw new Error(`${symbol}: previous completed daily candle unavailable`);
  return { stock: symbol, pdh: quote.high[index], pdl: quote.low[index], pdc: quote.close[index] };
}

export async function POST(request: NextRequest) {
  const denied = requireApiAuth(request);
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => ({}));
    const rawSymbols: unknown[] = Array.isArray(body.symbols) ? body.symbols : DEFAULT_SYMBOLS;
    const normalizedSymbols = rawSymbols.map((item) => String(item).toUpperCase().replace(/\.NS$/, "").trim());
    const symbols: string[] = [...new Set<string>(normalizedSymbols)]
      .filter((symbol) => /^[A-Z0-9&-]{1,20}$/.test(symbol)).slice(0, 30);
    if (!symbols.length) return NextResponse.json({ ok: false, message: "Provide at least one valid NSE symbol." }, { status: 400 });
    const date = istDate();
    const results = await Promise.allSettled(symbols.map((symbol: string) => fetchLevels(symbol, date)));
    const levels: MarketLevel[] = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    const errors = results.flatMap((result) => result.status === "rejected" ? [String(result.reason)] : []);
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase.from("daily_plans").select("watchlist").eq("trade_date", date).maybeSingle();
    const previous = (existing?.watchlist ?? []) as Record<string, unknown>[];
    const bySymbol = new Map(previous.map((item) => [String(item.stock), item]));
    const merged: Record<string, unknown>[] = levels.map((level) => ({ ...bySymbol.get(level.stock), ...level }));
    for (const item of previous) if (!levels.some((level) => level.stock === item.stock)) merged.push(item);
    const { error } = await supabase.from("daily_plans").upsert({ trade_date: date, watchlist: merged }, { onConflict: "trade_date" });
    if (error) throw new Error(error.message);
    return applySecurityHeaders(NextResponse.json({ ok: true, tradeDate: date, updated: levels.length, errors }));
  } catch (error) {
    return applySecurityHeaders(NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Watchlist fetch failed." }, { status: 502 }));
  }
}
