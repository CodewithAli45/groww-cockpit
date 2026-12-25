import { describe, expect, it } from "vitest";
import { calculateGrowwTrade, evaluateRiskGuard } from "./growwMath";

describe("Groww intraday charge and P&L math", () => {
  it("computes short gross P&L and per-leg charges", () => {
    const result = calculateGrowwTrade({ side: "SELL", entryPrice: 100, exitPrice: 99, qty: 10, stopLoss: 101 });
    expect(result.grossPnl).toBe(10);
    expect(result.entryVal).toBe(1000);
    expect(result.exitVal).toBe(990);
    expect(result.marginUsed).toBe(200);
    expect(result.brokGst).toBe(11.81);
    expect(result.statTaxes).toBe(0);
    expect(result.totalCharges).toBe(11.87);
    expect(result.netPnl).toBe(-1.87);
    expect(result.actualR).toBe(-0.19);
  });

  it("rounds STT and stamp duty to the nearest whole rupee", () => {
    // Sell value 3098.60 -> STT 0.77465 rounds to 1; buy value 3114 -> stamp 0.09342 rounds to 0.
    const result = calculateGrowwTrade({ side: "SELL", entryPrice: 154.93, exitPrice: 155.7, qty: 20 });
    expect(result.statTaxes).toBe(1);
    expect(result.brokGst).toBe(11.83);
    expect(result.totalCharges).toBe(13.02);
  });

  it("applies Groww's minimum brokerage as a lower trade-value floor", () => {
    const result = calculateGrowwTrade({ side: "BUY", entryPrice: 100, exitPrice: 100, qty: 1 });
    expect(result.brokGst).toBeGreaterThan(5);
    expect(result.totalCharges).toBeGreaterThan(result.brokGst);
  });
});

describe("pre-trade guardrail", () => {
  const base = {
    entryPrice: 100,
    stopLoss: 99,
    currentBalance: 1000,
    todayNetPnl: 0,
    side: "BUY" as const,
    now: new Date("2026-12-15T04:00:00.000Z"), // 09:30 IST
  };

  it("allows an in-window trade within the 1% risk cap", () => {
    const result = evaluateRiskGuard(base);
    expect(result.status).toBe("ALLOWED");
    expect(result.maxSafeQty).toBe(10);
    expect(result.perTradeRiskCap).toBe(10);
    expect(result.reason).toBeNull();
  });

  it("locks trades without a stop-loss", () => {
    const result = evaluateRiskGuard({ ...base, stopLoss: null });
    expect(result.status).toBe("LOCKED");
    expect(result.reason).toBe("Missing Stop-Loss");
  });

  it("locks after the daily loss limit and outside the allowed windows", () => {
    const loss = evaluateRiskGuard({ ...base, todayNetPnl: -20 });
    expect(loss.reason).toBe("Daily 2% loss cap breached");
    const outside = evaluateRiskGuard({ ...base, now: new Date("2026-12-15T06:00:00.000Z") });
    expect(outside.reason).toBe("Outside 9:30-11:15 / 14:30-15:10 IST window");
  });
});
