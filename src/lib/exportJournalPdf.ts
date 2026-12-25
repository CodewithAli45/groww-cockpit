import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { TradeMathResult, TradeSide } from "./growwMath";

export type ExportTrade = {
  id: string;
  trade_date: string;
  stock: string;
  side: TradeSide;
  leverage: number;
  qty: number;
  entry_time: string | null;
  entry_price: number;
  exit_time: string | null;
  exit_price: number;
  planned_sl: number | null;
  planned_target: number | null;
  mae: number;
  mfe: number;
  session_window: string | null;
  setup_type: string | null;
  mistake_tag: string | null;
  rule_followed: boolean;
  notes: string | null;
};

export type ExportTradeRow = TradeMathResult & { trade: ExportTrade };

export type ExportDailyPlan = {
  nifty_bias: string;
  discipline_score: number;
  eod_lesson: string;
};

export interface JournalPdfPayload {
  rows: ExportTradeRow[];
  filter: "selected" | "all";
  tradeDate: string;
  sandboxCapital: number;
  accountBalance: number;
  dailyPlan?: ExportDailyPlan | null;
}

type RGB = [number, number, number];

const C = {
  navy: [20, 38, 52] as RGB,
  navySoft: [34, 58, 76] as RGB,
  bgTint: [243, 249, 252] as RGB,
  rowAlt: [247, 251, 253] as RGB,
  border: [214, 226, 234] as RGB,
  emerald: [8, 118, 84] as RGB,
  emeraldBg: [232, 245, 240] as RGB,
  emeraldLine: [47, 167, 126] as RGB,
  rose: [180, 35, 70] as RGB,
  roseBg: [251, 236, 239] as RGB,
  roseLine: [200, 68, 96] as RGB,
  amber: [139, 75, 20] as RGB,
  amberBg: [252, 243, 234] as RGB,
  text: [32, 42, 50] as RGB,
  sub: [77, 91, 101] as RGB,
  muted: [115, 130, 142] as RGB,
  white: [255, 255, 255] as RGB,
};

// Standard PDF Helvetica lacks the Unicode rupee symbol; use "Rs." for clean rendering in all viewers.
const rs = (n: number, signed = false) => {
  const abs = Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n < 0) return `-Rs. ${abs}`;
  if (signed && n > 0) return `+Rs. ${abs}`;
  return `Rs. ${abs}`;
};

const rsCompact = (n: number) => {
  const abs = Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? `-${abs}` : abs;
};

const formatDMY = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
};

const formatTime = (value?: string | null) => {
  if (!value) return "-";
  if (/^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
};

const nowISTStamp = () => {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric" }).format(now);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  return `${date} ${time} IST`;
};

const chronological = (rows: ExportTradeRow[]) =>
  [...rows].sort((a, b) => {
    const dc = a.trade.trade_date.localeCompare(b.trade.trade_date);
    if (dc !== 0) return dc;
    const ta = formatTime(a.trade.entry_time);
    const tb = formatTime(b.trade.entry_time);
    if (ta !== tb) return ta.localeCompare(tb);
    return a.trade.stock.localeCompare(b.trade.stock);
  });

const getLastTableY = (doc: jsPDF, fallback: number) =>
  (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;

function drawHeader(doc: jsPDF, pageW: number, margin: number, payload: JournalPdfPayload, rangeText: string) {
  const headerH = 24;
  doc.setFillColor(...C.navy);
  doc.rect(0, 0, pageW, headerH, "F");

  // Subtle emerald accent bar across the top edge.
  doc.setFillColor(...C.emeraldLine);
  doc.rect(0, 0, pageW, 1.4, "F");

  // Minimal pulse mark inside a crisp square badge.
  doc.setFillColor(...C.navySoft);
  doc.roundedRect(margin, 5.5, 13, 13, 2, 2, "F");
  doc.setDrawColor(110, 231, 183);
  doc.setLineWidth(0.7);
  doc.line(margin + 2.2, 12.2, margin + 4.4, 12.2);
  doc.line(margin + 4.4, 12.2, margin + 5.7, 8.6);
  doc.line(margin + 5.7, 8.6, margin + 7.4, 15.6);
  doc.line(margin + 7.4, 15.6, margin + 8.7, 12.2);
  doc.line(margin + 8.7, 12.2, margin + 10.8, 12.2);

  doc.setTextColor(110, 231, 183);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("GROWW COCKPIT", margin + 16.5, 10.2);

  doc.setTextColor(...C.white);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14.5);
  doc.text("Intraday Trade Journal Report", margin + 16.5, 16.8);

  const scopeLabel = payload.filter === "all"
    ? `Scope: All dates (${rangeText})`
    : `Scope: ${formatDMY(payload.tradeDate)}`;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(210, 224, 234);
  doc.text(scopeLabel, pageW - margin, 10.2, { align: "right" });
  doc.text(`Generated: ${nowISTStamp()}`, pageW - margin, 15.0, { align: "right" });
  doc.text(`${payload.rows.length} round trip${payload.rows.length === 1 ? "" : "s"}  |  NSE Intraday (5x)`, pageW - margin, 19.6, { align: "right" });
}

function drawKpiRow(
  doc: jsPDF,
  y: number,
  margin: number,
  contentW: number,
  stats: {
    netPnl: number;
    grossPnl: number;
    totalCharges: number;
    winRate: number;
    wins: number;
    losses: number;
    count: number;
    expectancy: number;
    avgR: number;
    profitFactor: number | null;
    accountBalance: number;
    sandboxCapital: number;
  },
) {
  const gap = 3;
  const cardW = (contentW - gap * 5) / 6;
  const cardH = 19;

  const cards: Array<{ label: string; value: string; hint: string; color: RGB; bar: RGB }> = [
    {
      label: "NET P&L",
      value: rs(stats.netPnl, true),
      hint: `${stats.count} trades  |  ${stats.wins}W / ${stats.losses}L`,
      color: stats.netPnl >= 0 ? C.emerald : C.rose,
      bar: stats.netPnl >= 0 ? C.emeraldLine : C.roseLine,
    },
    {
      label: "GROSS P&L",
      value: rs(stats.grossPnl, true),
      hint: stats.count ? `Avg ${rs(stats.grossPnl / stats.count, true)} / trade` : "No trades",
      color: stats.grossPnl >= 0 ? C.emerald : C.rose,
      bar: stats.grossPnl >= 0 ? C.emeraldLine : C.roseLine,
    },
    {
      label: "TOTAL CHARGES",
      value: rs(stats.totalCharges),
      hint: stats.count ? `Avg ${rs(stats.totalCharges / stats.count)} / trade` : "Estimated Groww",
      color: C.amber,
      bar: [204, 134, 65],
    },
    {
      label: "WIN RATE",
      value: `${stats.winRate.toFixed(2)}%`,
      hint: stats.profitFactor == null ? "Profit factor: -" : `Profit factor: ${stats.profitFactor === Infinity ? "INF" : stats.profitFactor.toFixed(2)}`,
      color: C.text,
      bar: C.navySoft,
    },
    {
      label: "EXPECTANCY / TRADE",
      value: rs(stats.expectancy, true),
      hint: `Avg R: ${stats.avgR.toFixed(2)}R`,
      color: stats.expectancy >= 0 ? C.emerald : C.rose,
      bar: stats.expectancy >= 0 ? C.emeraldLine : C.roseLine,
    },
    {
      label: "ACCOUNT BALANCE",
      value: rs(stats.accountBalance),
      hint: `Capital ${rs(stats.sandboxCapital)}`,
      color: C.text,
      bar: [64, 128, 168],
    },
  ];

  cards.forEach((card, i) => {
    const x = margin + i * (cardW + gap);
    doc.setFillColor(...C.bgTint);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.25);
    doc.rect(x, y, cardW, cardH, "FD");

    doc.setFillColor(...card.bar);
    doc.rect(x, y, cardW, 1.1, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.2);
    doc.setTextColor(...C.muted);
    doc.text(card.label, x + 2.8, y + 5.6);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...card.color);
    doc.text(card.value, x + 2.8, y + 12.1);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.setTextColor(...C.sub);
    doc.text(card.hint, x + 2.8, y + 16.5);
  });

  return y + cardH;
}

function drawEquityCurve(doc: jsPDF, x: number, y: number, w: number, h: number, ordered: ExportTradeRow[]) {
  doc.setFillColor(...C.white);
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.25);
  doc.rect(x, y, w, h, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...C.text);
  doc.text("Cumulative Net P&L Curve", x + 4, y + 6.2);

  const series: Array<{ label: string; value: number }> = [{ label: "Start", value: 0 }];
  let running = 0;
  for (const row of ordered) {
    running = Math.round((running + row.netPnl) * 100) / 100;
    series.push({ label: `${row.trade.stock}`, value: running });
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.8);
  doc.setTextColor(...(running >= 0 ? C.emerald : C.rose));
  doc.text(`Ending: ${rs(running, true)}`, x + w - 4, y + 6.2, { align: "right" });

  const padL = 20;
  const padR = 6;
  const padT = 11;
  const padB = 9;
  const px = x + padL;
  const py = y + padT;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  if (ordered.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...C.muted);
    doc.text("No trades in the selected scope to plot.", x + w / 2, y + h / 2 + 2, { align: "center" });
    return;
  }

  const values = series.map((p) => p.value);
  let minV = Math.min(0, ...values);
  let maxV = Math.max(0, ...values);
  if (maxV - minV < 1) {
    maxV += 5;
    minV -= 5;
  }
  const padRange = (maxV - minV) * 0.12;
  minV -= padRange;
  maxV += padRange;

  const toX = (i: number) => px + (series.length === 1 ? pw / 2 : (i / (series.length - 1)) * pw);
  const toY = (v: number) => py + ph - ((v - minV) / (maxV - minV)) * ph;

  // Horizontal grid lines and Y-axis ticks.
  const ticks = 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.8);
  for (let i = 0; i <= ticks; i++) {
    const val = minV + ((maxV - minV) * i) / ticks;
    const gy = toY(val);
    doc.setDrawColor(232, 239, 244);
    doc.setLineWidth(0.2);
    doc.line(px, gy, px + pw, gy);
    doc.setTextColor(...C.muted);
    doc.text(rsCompact(val), px - 2, gy + 1.5, { align: "right" });
  }

  // Zero baseline.
  const zeroY = toY(0);
  doc.setDrawColor(148, 163, 174);
  doc.setLineWidth(0.35);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.line(px, zeroY, px + pw, zeroY);
  doc.setLineDashPattern([], 0);

  // Colored line segments.
  for (let i = 1; i < series.length; i++) {
    const x1 = toX(i - 1);
    const y1 = toY(series[i - 1].value);
    const x2 = toX(i);
    const y2 = toY(series[i].value);
    const color = series[i].value >= series[i - 1].value ? C.emeraldLine : C.roseLine;
    doc.setDrawColor(...color);
    doc.setLineWidth(0.75);
    doc.line(x1, y1, x2, y2);
  }

  // Data point dots (keep clean when there are many trades).
  const showDots = series.length <= 28;
  if (showDots) {
    series.forEach((pt, i) => {
      const cx = toX(i);
      const cy = toY(pt.value);
      const color = i === 0 ? C.navySoft : pt.value >= 0 ? C.emerald : C.rose;
      doc.setFillColor(...color);
      doc.circle(cx, cy, 0.9, "F");
    });
  }

  // Subtle X-axis start/end labels.
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.8);
  doc.setTextColor(...C.muted);
  doc.text("Start", px, y + h - 3.2);
  doc.text(`After ${ordered.length} trade${ordered.length === 1 ? "" : "s"}`, px + pw, y + h - 3.2, { align: "right" });
}

function drawDisciplineAndCharges(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  stats: {
    ruleBreakLoss: number;
    cleanNet: number;
    brokGst: number;
    statTaxes: number;
    exchange: number;
    totalCharges: number;
    ruleFollowedCount: number;
    count: number;
  },
) {
  doc.setFillColor(...C.white);
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.25);
  doc.rect(x, y, w, h, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...C.text);
  doc.text("Discipline & Charges Summary", x + 4, y + 6.2);

  const adherePct = stats.count ? (stats.ruleFollowedCount / stats.count) * 100 : 0;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.6);
  doc.setTextColor(...C.sub);
  doc.text(`Rules followed: ${stats.ruleFollowedCount}/${stats.count} (${adherePct.toFixed(0)}%)`, x + w - 4, y + 6.2, { align: "right" });

  // Proportion bar: rule break loss vs clean trade net.
  const barX = x + 4;
  const barY = y + 9.5;
  const barW = w - 8;
  const barH = 3.2;
  const lossMag = Math.abs(stats.ruleBreakLoss);
  const cleanMag = Math.max(0, stats.cleanNet);
  const denom = lossMag + cleanMag;
  const lossRatio = denom > 0 ? lossMag / denom : 0;

  doc.setFillColor(235, 241, 245);
  doc.rect(barX, barY, barW, barH, "F");
  if (denom > 0) {
    if (lossRatio > 0) {
      doc.setFillColor(...C.roseLine);
      doc.rect(barX, barY, barW * lossRatio, barH, "F");
    }
    if (lossRatio < 1) {
      doc.setFillColor(...C.emeraldLine);
      doc.rect(barX + barW * lossRatio, barY, barW * (1 - lossRatio), barH, "F");
    }
  }

  // Two mini summary cards.
  const boxGap = 2.5;
  const boxW = (barW - boxGap) / 2;
  const boxY = barY + 5.2;
  const boxH = 11.5;

  doc.setFillColor(...C.roseBg);
  doc.rect(barX, boxY, boxW, boxH, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.8);
  doc.setTextColor(...C.muted);
  doc.text("RULE BREAK LOSS", barX + 2.5, boxY + 4.1);
  doc.setFontSize(8.5);
  doc.setTextColor(...C.rose);
  doc.text(rs(stats.ruleBreakLoss), barX + 2.5, boxY + 9.2);

  doc.setFillColor(...C.emeraldBg);
  doc.rect(barX + boxW + boxGap, boxY, boxW, boxH, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.8);
  doc.setTextColor(...C.muted);
  doc.text("CLEAN TRADE NET", barX + boxW + boxGap + 2.5, boxY + 4.1);
  doc.setFontSize(8.5);
  doc.setTextColor(...C.emerald);
  doc.text(rs(stats.cleanNet, true), barX + boxW + boxGap + 2.5, boxY + 9.2);

  // Charges breakdown rows.
  let ry = boxY + boxH + 4.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.setTextColor(...C.muted);
  doc.text("ESTIMATED GROWW CHARGES BREAKDOWN", barX, ry);
  ry += 2;

  const lines: Array<[string, string, boolean]> = [
    ["Brokerage + IGST (18%)", rs(stats.brokGst), false],
    ["Statutory (STT + Stamp, rounded)", rs(stats.statTaxes), false],
    ["Exchange Txn (NSE 0.00307%)", rs(stats.exchange), false],
    ["Total Estimated Charges", rs(stats.totalCharges), true],
  ];
  lines.forEach(([label, val, bold]) => {
    ry += 4.6;
    if (bold) {
      doc.setDrawColor(...C.border);
      doc.setLineWidth(0.2);
      doc.line(barX, ry - 3.3, barX + barW, ry - 3.3);
    }
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(...(bold ? C.text : C.sub));
    doc.text(label, barX, ry);
    doc.setTextColor(...(bold ? C.amber : C.text));
    doc.text(val, barX + barW, ry, { align: "right" });
  });
}

function drawDailyPlanStrip(doc: jsPDF, x: number, y: number, w: number, plan: ExportDailyPlan) {
  const h = 11.5;
  doc.setFillColor(...C.bgTint);
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.25);
  doc.rect(x, y, w, h, "FD");
  doc.setFillColor(...C.emeraldLine);
  doc.rect(x, y, 1.4, h, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.3);
  doc.setTextColor(...C.muted);
  doc.text("DAILY PLAN", x + 4.2, y + 4.3);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  doc.setTextColor(...C.text);
  const bias = plan.nifty_bias?.trim() || "Not set";
  doc.text(`Nifty bias: ${bias}`, x + 4.2, y + 8.6);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.3);
  doc.setTextColor(...C.muted);
  doc.text("DISCIPLINE SCORE", x + 68, y + 4.3);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.4);
  doc.setTextColor(...C.emerald);
  doc.text(`${Number(plan.discipline_score).toFixed(2)} / 10`, x + 68, y + 8.6);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.3);
  doc.setTextColor(...C.muted);
  doc.text("EOD LESSON", x + 108, y + 4.3);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.1);
  doc.setTextColor(...C.text);
  const lesson = plan.eod_lesson?.trim() || "Not recorded";
  const maxW = w - 112;
  const clipped = doc.splitTextToSize(lesson, maxW)[0] ?? lesson;
  doc.text(clipped, x + 108, y + 8.6);

  return y + h;
}

function summarizeBy(rows: ExportTradeRow[], keyFn: (row: ExportTradeRow) => string) {
  const map = new Map<string, { label: string; count: number; wins: number; gross: number; charges: number; net: number }>();
  for (const row of rows) {
    const label = keyFn(row) || "Unspecified";
    const cur = map.get(label) ?? { label, count: 0, wins: 0, gross: 0, charges: 0, net: 0 };
    cur.count += 1;
    if (row.netPnl > 0) cur.wins += 1;
    cur.gross += row.grossPnl;
    cur.charges += row.totalCharges;
    cur.net += row.netPnl;
    map.set(label, cur);
  }
  return [...map.values()].sort((a, b) => b.net - a.net);
}

export function exportJournalPdf(payload: JournalPdfPayload) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 10;
  const contentW = pageW - margin * 2;

  const ordered = chronological(payload.rows);
  const rangeText = ordered.length
    ? ordered[0].trade.trade_date === ordered[ordered.length - 1].trade.trade_date
      ? formatDMY(ordered[0].trade.trade_date)
      : `${formatDMY(ordered[0].trade.trade_date)} to ${formatDMY(ordered[ordered.length - 1].trade.trade_date)}`
    : formatDMY(payload.tradeDate);

  const count = ordered.length;
  const grossPnl = ordered.reduce((s, r) => s + r.grossPnl, 0);
  const totalCharges = ordered.reduce((s, r) => s + r.totalCharges, 0);
  const netPnl = ordered.reduce((s, r) => s + r.netPnl, 0);
  const brokGst = ordered.reduce((s, r) => s + r.brokGst, 0);
  const statTaxes = ordered.reduce((s, r) => s + r.statTaxes, 0);
  const exchange = Math.max(0, totalCharges - brokGst - statTaxes);
  const wins = ordered.filter((r) => r.netPnl > 0).length;
  const losses = ordered.filter((r) => r.netPnl < 0).length;
  const winRate = count ? (wins / count) * 100 : 0;
  const expectancy = count ? netPnl / count : 0;
  const avgR = count ? ordered.reduce((s, r) => s + r.actualR, 0) / count : 0;
  const grossWins = ordered.filter((r) => r.netPnl > 0).reduce((s, r) => s + r.netPnl, 0);
  const grossLosses = Math.abs(ordered.filter((r) => r.netPnl < 0).reduce((s, r) => s + r.netPnl, 0));
  const profitFactor = count === 0 ? null : grossLosses > 0 ? grossWins / grossLosses : grossWins > 0 ? Infinity : 0;
  const ruleFollowedCount = ordered.filter((r) => r.trade.rule_followed).length;
  const ruleBreakLoss = ordered
    .filter((r) => !r.trade.rule_followed || r.trade.mistake_tag !== "Clean Execution")
    .reduce((s, r) => s + Math.min(0, r.netPnl), 0);
  const cleanNet = ordered
    .filter((r) => r.trade.rule_followed && r.trade.mistake_tag === "Clean Execution")
    .reduce((s, r) => s + r.netPnl, 0);

  drawHeader(doc, pageW, margin, payload, rangeText);

  let y = drawKpiRow(doc, 29, margin, contentW, {
    netPnl,
    grossPnl,
    totalCharges,
    winRate,
    wins,
    losses,
    count,
    expectancy,
    avgR,
    profitFactor,
    accountBalance: payload.accountBalance,
    sandboxCapital: payload.sandboxCapital,
  });

  y += 4;
  const chartW = contentW * 0.58;
  const panelGap = 3.5;
  const sideW = contentW - chartW - panelGap;
  const visualH = 51;
  drawEquityCurve(doc, margin, y, chartW, visualH, ordered);
  drawDisciplineAndCharges(doc, margin + chartW + panelGap, y, sideW, visualH, {
    ruleBreakLoss,
    cleanNet,
    brokGst,
    statTaxes,
    exchange,
    totalCharges,
    ruleFollowedCount,
    count,
  });
  y += visualH + 4;

  const hasPlanInfo =
    payload.filter === "selected" &&
    payload.dailyPlan &&
    (payload.dailyPlan.nifty_bias?.trim() || payload.dailyPlan.eod_lesson?.trim() || payload.dailyPlan.discipline_score > 0);
  if (hasPlanInfo && payload.dailyPlan) {
    y = drawDailyPlanStrip(doc, margin, y, contentW, payload.dailyPlan) + 4;
  }

  // Trade Journal table header label.
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...C.text);
  doc.text("Trade Log & Contract-Note Charge Estimate", margin, y + 3.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(...C.muted);
  doc.text("All prices & amounts in INR (Rs.)  |  STT & Stamp rounded to nearest rupee", pageW - margin, y + 3.2, { align: "right" });
  y += 5;

  const bodyRows = ordered.map((r, idx) => {
    const exch = Math.max(0, r.totalCharges - r.brokGst - r.statTaxes);
    const slTgt = `${r.trade.planned_sl != null ? Number(r.trade.planned_sl).toFixed(2) : "-"} / ${r.trade.planned_target != null ? Number(r.trade.planned_target).toFixed(2) : "-"}`;
    const timeRange = `${formatTime(r.trade.entry_time)}-${formatTime(r.trade.exit_time)}`;
    return [
      String(idx + 1),
      formatDMY(r.trade.trade_date),
      r.trade.stock,
      r.trade.side,
      Number(r.trade.qty).toFixed(2),
      Number(r.trade.entry_price).toFixed(2),
      Number(r.trade.exit_price).toFixed(2),
      timeRange === "--" ? "-" : timeRange,
      slTgt,
      rsCompact(r.grossPnl),
      rsCompact(r.brokGst),
      rsCompact(r.statTaxes),
      rsCompact(exch),
      rsCompact(r.totalCharges),
      rsCompact(r.netPnl),
      `${r.actualR.toFixed(2)}R`,
      r.trade.setup_type ?? "-",
      r.trade.mistake_tag ?? "-",
      r.trade.rule_followed ? "YES" : "NO",
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 13 },
    head: [["#", "Date", "Stock", "Side", "Qty", "Entry", "Exit", "Time", "SL / Tgt", "Gross", "Brok+GST", "Stat.", "Exch.", "Chg", "Net P&L", "R", "Setup", "Mistake", "Rule"]],
    body: bodyRows.length ? bodyRows : [["-", "-", "No trades recorded in this scope", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""]],
    foot: bodyRows.length
      ? [["", "", "TOTAL", "", "", "", "", "", "", rsCompact(grossPnl), rsCompact(brokGst), rsCompact(statTaxes), rsCompact(exchange), rsCompact(totalCharges), rsCompact(netPnl), `${avgR.toFixed(2)}R`, "", "", `${ruleFollowedCount}/${count}`]]
      : undefined,
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 6.4,
      cellPadding: { top: 2.1, right: 1.5, bottom: 2.1, left: 1.5 },
      lineColor: C.border,
      lineWidth: 0.15,
      textColor: C.text,
      valign: "middle",
    },
    headStyles: {
      fillColor: C.navy,
      textColor: C.white,
      fontStyle: "bold",
      fontSize: 6.1,
      halign: "center",
    },
    footStyles: {
      fillColor: C.bgTint,
      textColor: C.text,
      fontStyle: "bold",
      fontSize: 6.4,
      lineColor: C.border,
      lineWidth: 0.25,
    },
    alternateRowStyles: { fillColor: C.rowAlt },
    columnStyles: {
      0: { halign: "center", cellWidth: 7 },
      1: { halign: "center", cellWidth: 16.5 },
      2: { fontStyle: "bold", cellWidth: 21 },
      3: { halign: "center", fontStyle: "bold", cellWidth: 10 },
      4: { halign: "right", cellWidth: 10.5 },
      5: { halign: "right", cellWidth: 13.5 },
      6: { halign: "right", cellWidth: 13.5 },
      7: { halign: "center", cellWidth: 17 },
      8: { halign: "center", cellWidth: 20 },
      9: { halign: "right", cellWidth: 14 },
      10: { halign: "right", cellWidth: 13 },
      11: { halign: "right", cellWidth: 10 },
      12: { halign: "right", cellWidth: 10 },
      13: { halign: "right", cellWidth: 12 },
      14: { halign: "right", fontStyle: "bold", cellWidth: 15 },
      15: { halign: "right", cellWidth: 11 },
      16: { cellWidth: 24 },
      17: { cellWidth: 26 },
      18: { halign: "center", fontStyle: "bold", cellWidth: 12 },
    },
    didParseCell(hook) {
      if (hook.section === "foot") {
        if (hook.column.index === 9) hook.cell.styles.textColor = grossPnl >= 0 ? C.emerald : C.rose;
        else if (hook.column.index === 14) hook.cell.styles.textColor = netPnl >= 0 ? C.emerald : C.rose;
        else if (hook.column.index === 15) hook.cell.styles.textColor = avgR >= 0 ? C.emerald : C.rose;
        return;
      }
      if (hook.section !== "body" || !ordered[hook.row.index]) return;
      const row = ordered[hook.row.index];
      if (hook.column.index === 3) {
        hook.cell.styles.textColor = row.trade.side === "BUY" ? C.emerald : C.rose;
      } else if (hook.column.index === 9) {
        hook.cell.styles.textColor = row.grossPnl >= 0 ? C.emerald : C.rose;
      } else if (hook.column.index === 14 || hook.column.index === 15) {
        hook.cell.styles.textColor = row.netPnl >= 0 ? C.emerald : C.rose;
      } else if (hook.column.index === 17) {
        if (row.trade.mistake_tag === "Clean Execution") {
          hook.cell.styles.fillColor = C.emeraldBg;
          hook.cell.styles.textColor = C.emerald;
        } else {
          hook.cell.styles.fillColor = C.amberBg;
          hook.cell.styles.textColor = C.amber;
        }
      } else if (hook.column.index === 18) {
        hook.cell.styles.textColor = row.trade.rule_followed ? C.emerald : C.rose;
      }
    },
  });

  y = getLastTableY(doc, y) + 6;

  // Performance breakdowns by Setup & Mistake tag.
  if (ordered.length > 0) {
    if (y + 32 > pageH - 13) {
      doc.addPage();
      y = 14;
    }

    const halfW = (contentW - 4) / 2;
    const setupStats = summarizeBy(ordered, (r) => r.trade.setup_type ?? "Unspecified");
    const mistakeStats = summarizeBy(ordered, (r) => r.trade.mistake_tag ?? "Unspecified");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...C.text);
    doc.text("Performance by Setup", margin, y + 2.8);
    doc.text("Performance by Mistake Tag", margin + halfW + 4, y + 2.8);
    y += 4.2;

    const startBreakY = y;
    autoTable(doc, {
      startY: startBreakY,
      margin: { left: margin, right: pageW - margin - halfW, bottom: 13 },
      head: [["Setup", "Trades", "Win %", "Gross", "Charges", "Net P&L"]],
      body: setupStats.map((s) => [s.label, String(s.count), `${((s.wins / s.count) * 100).toFixed(0)}%`, rsCompact(s.gross), rsCompact(s.charges), rsCompact(s.net)]),
      theme: "grid",
      styles: { fontSize: 6.4, cellPadding: 2, lineColor: C.border, lineWidth: 0.15, textColor: C.text },
      headStyles: { fillColor: C.navySoft, textColor: C.white, fontStyle: "bold", fontSize: 6.2 },
      alternateRowStyles: { fillColor: C.rowAlt },
      columnStyles: {
        1: { halign: "center", cellWidth: 14 },
        2: { halign: "right", cellWidth: 14 },
        3: { halign: "right", cellWidth: 20 },
        4: { halign: "right", cellWidth: 20 },
        5: { halign: "right", fontStyle: "bold", cellWidth: 22 },
      },
      didParseCell(hook) {
        if (hook.section === "body" && hook.column.index === 5) {
          hook.cell.styles.textColor = setupStats[hook.row.index].net >= 0 ? C.emerald : C.rose;
        }
      },
    });
    const leftEndY = getLastTableY(doc, startBreakY);

    autoTable(doc, {
      startY: startBreakY,
      margin: { left: margin + halfW + 4, right: margin, bottom: 13 },
      head: [["Mistake Tag", "Trades", "Win %", "Gross", "Charges", "Net P&L"]],
      body: mistakeStats.map((s) => [s.label, String(s.count), `${((s.wins / s.count) * 100).toFixed(0)}%`, rsCompact(s.gross), rsCompact(s.charges), rsCompact(s.net)]),
      theme: "grid",
      styles: { fontSize: 6.4, cellPadding: 2, lineColor: C.border, lineWidth: 0.15, textColor: C.text },
      headStyles: { fillColor: C.navySoft, textColor: C.white, fontStyle: "bold", fontSize: 6.2 },
      alternateRowStyles: { fillColor: C.rowAlt },
      columnStyles: {
        1: { halign: "center", cellWidth: 14 },
        2: { halign: "right", cellWidth: 14 },
        3: { halign: "right", cellWidth: 20 },
        4: { halign: "right", cellWidth: 20 },
        5: { halign: "right", fontStyle: "bold", cellWidth: 22 },
      },
      didParseCell(hook) {
        if (hook.section === "body" && hook.column.index === 5) {
          hook.cell.styles.textColor = mistakeStats[hook.row.index].net >= 0 ? C.emerald : C.rose;
        }
      },
    });
    const rightEndY = getLastTableY(doc, startBreakY);
    y = Math.max(leftEndY, rightEndY) + 6;
  }

  // Optional Notes / MAE / MFE appendix.
  const noted = ordered.filter((r) => Boolean(r.trade.notes?.trim()) || Number(r.trade.mae) !== 0 || Number(r.trade.mfe) !== 0);
  if (noted.length > 0) {
    if (y + 24 > pageH - 13) {
      doc.addPage();
      y = 14;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...C.text);
    doc.text("Execution Notes & MAE / MFE", margin, y + 2.8);
    y += 4.2;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 13 },
      head: [["Date", "Stock", "Side", "Session", "MAE (Rs.)", "MFE (Rs.)", "Notes"]],
      body: noted.map((r) => [
        formatDMY(r.trade.trade_date),
        r.trade.stock,
        r.trade.side,
        r.trade.session_window ?? "-",
        Number(r.trade.mae).toFixed(2),
        Number(r.trade.mfe).toFixed(2),
        r.trade.notes?.trim() || "-",
      ]),
      theme: "grid",
      styles: { fontSize: 6.4, cellPadding: 2, lineColor: C.border, lineWidth: 0.15, textColor: C.text },
      headStyles: { fillColor: C.navySoft, textColor: C.white, fontStyle: "bold", fontSize: 6.2 },
      alternateRowStyles: { fillColor: C.rowAlt },
      columnStyles: {
        0: { cellWidth: 19, halign: "center" },
        1: { cellWidth: 24, fontStyle: "bold" },
        2: { cellWidth: 12, halign: "center" },
        3: { cellWidth: 20, halign: "center" },
        4: { cellWidth: 18, halign: "right" },
        5: { cellWidth: 18, halign: "right" },
      },
    });
  }

  // Stamp running footer with accurate total page count across all pages.
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 9, pageW - margin, pageH - 9);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.4);
    doc.setTextColor(...C.muted);
    doc.text(
      "Groww Cockpit  |  Intraday Trade Journal  |  Estimated Groww charges; reconcile against official contract note.",
      margin,
      pageH - 4.8,
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 4.8, { align: "right" });
  }

  const fileSuffix = payload.filter === "all" ? "all-dates" : payload.tradeDate;
  doc.save(`groww-cockpit-journal-${fileSuffix}.pdf`);
}
