export type TradeSide = "BUY" | "SELL";

export interface TradeMathInput {
  side: TradeSide;
  entryPrice: number;
  exitPrice: number;
  qty: number;
  leverage?: number;
  stopLoss?: number | null;
}

export interface TradeMathResult {
  entryVal: number;
  exitVal: number;
  marginUsed: number;
  grossPnl: number;
  brokGst: number;
  statTaxes: number;
  totalCharges: number;
  netPnl: number;
  breakevenMove: number;
  breakevenPrice: number;
  plannedRisk: number;
  actualR: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function brokerage(legValue: number): number {
  return round2(Math.max(Math.min(5, 0.025 * legValue), Math.min(20, 0.001 * legValue)));
}

export function calculateGrowwTrade(input: TradeMathInput): TradeMathResult {
  const { side, entryPrice, exitPrice, qty } = input;
  const leverage = input.leverage ?? 5;
  const entryVal = entryPrice * qty;
  const exitVal = exitPrice * qty;
  const buyValue = side === "BUY" ? entryVal : exitVal;
  const sellValue = side === "BUY" ? exitVal : entryVal;
  const turnover = buyValue + sellValue;
  const grossPnl = (side === "BUY" ? exitPrice - entryPrice : entryPrice - exitPrice) * qty;
  const brokerageTotal = round2(brokerage(entryVal) + brokerage(exitVal));
  // Round STT and Stamp Duty to the nearest whole rupee (Groww contract note rule).
  const stt = Math.round(sellValue * 0.00025);
  const stamp = Math.round(buyValue * 0.00003);
  // Exchange Txn and IGST stay at 2 decimal places.
  const exchange = round2(turnover * 0.0000307);
  const gst = round2((brokerageTotal + exchange) * 0.18);
  const brokGst = round2(brokerageTotal + gst);
  const statTaxes = round2(stt + stamp);
  const totalCharges = round2(brokerageTotal + exchange + gst + stt + stamp);
  const breakevenMove = qty > 0 ? totalCharges / qty : 0;
  const breakevenPrice = entryPrice + (side === "BUY" ? breakevenMove : -breakevenMove);
  const plannedRisk = input.stopLoss == null ? 0 : Math.abs(entryPrice - input.stopLoss) * qty;
  return {
    entryVal: round2(entryVal), exitVal: round2(exitVal), marginUsed: round2(entryVal / leverage),
    grossPnl: round2(grossPnl), brokGst: round2(brokGst), statTaxes: round2(statTaxes),
    totalCharges: round2(totalCharges), netPnl: round2(grossPnl - totalCharges),
    breakevenMove: round2(breakevenMove), breakevenPrice: round2(breakevenPrice),
    plannedRisk: round2(plannedRisk), actualR: plannedRisk > 0 ? round2((grossPnl - totalCharges) / plannedRisk) : 0,
  };
}

export type RiskStatus = "ALLOWED" | "LOCKED";
export interface RiskGuardInput {
  entryPrice: number;
  stopLoss: number | null;
  currentBalance: number;
  todayNetPnl: number;
  side: TradeSide;
  now?: Date;
  maxPerTradePct?: number;
  maxDailyLossPct?: number;
}
export interface RiskGuardResult {
  status: RiskStatus;
  reason: string | null;
  perTradeRiskCap: number;
  dailyLossCap: number;
  maxSafeQty: number;
  estimatedCharges: number;
  breakevenPrice: number | null;
  requiredMargin: number;
}

export function evaluateRiskGuard(input: RiskGuardInput): RiskGuardResult {
  const { entryPrice, stopLoss, currentBalance, todayNetPnl, side } = input;
  const perTradeRiskCap = Math.max(0, currentBalance * (input.maxPerTradePct ?? 1) / 100);
  const dailyLossCap = Math.max(0, currentBalance * (input.maxDailyLossPct ?? 2) / 100);
  const distance = stopLoss == null ? 0 : Math.abs(entryPrice - stopLoss);
  const maxSafeQty = distance > 0 ? Math.floor(perTradeRiskCap / distance) : 0;
  const estimated = maxSafeQty > 0 ? calculateGrowwTrade({ side, entryPrice, exitPrice: entryPrice, qty: maxSafeQty }) : null;
  const now = input.now ?? new Date();
  const istMinutes = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now).slice(0, 2)) * 60
    + Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now).slice(3, 5));
  const inWindow = (istMinutes >= 570 && istMinutes <= 675) || (istMinutes >= 870 && istMinutes <= 910);
  let reason: string | null = null;
  if (stopLoss == null || !Number.isFinite(stopLoss)) reason = "Missing Stop-Loss";
  else if (entryPrice <= 0 || currentBalance <= 0) reason = "Entry price and balance must be positive";
  else if ((side === "BUY" && stopLoss >= entryPrice) || (side === "SELL" && stopLoss <= entryPrice)) reason = "Stop-Loss must be on the loss side of entry";
  else if (todayNetPnl <= -dailyLossCap) reason = "Daily 2% loss cap breached";
  else if (!inWindow) reason = "Outside 9:30-11:15 / 14:30-15:10 IST window";
  else if (maxSafeQty < 1) reason = "Stop distance exceeds the 1% per-trade risk cap";
  return {
    status: reason ? "LOCKED" : "ALLOWED", reason, perTradeRiskCap: round2(perTradeRiskCap),
    dailyLossCap: round2(dailyLossCap), maxSafeQty, estimatedCharges: estimated?.totalCharges ?? 0,
    breakevenPrice: estimated?.breakevenPrice ?? null,
    requiredMargin: estimated ? round2(estimated.entryVal / 5) : 0,
  };
}

export function istMarketWindow(now = new Date()): { label: string; isOpen: boolean } {
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(now);
  const [h, m] = time.split(":").map(Number);
  const mins = h * 60 + m;
  const isOpen = (mins >= 570 && mins <= 675) || (mins >= 870 && mins <= 910);
  return { label: time, isOpen };
}
