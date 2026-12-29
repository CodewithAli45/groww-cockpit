"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Activity, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Download, FileDown, Pencil, Plus, RefreshCw, Save, ShieldAlert, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { calculateGrowwTrade, istMarketWindow, type TradeSide } from "@/lib/growwMath";
import PwaControls from "./pwa-controls";
import ThemeToggle from "./theme-toggle";

type Watch = { stock: string; pdh: number | null; pdl: number | null; pdc: number | null; ref_vwap: number | null; plan: string; notes: string };
type Plan = { nifty_bias: string; watchlist: Watch[]; discipline_score: number; eod_lesson: string };
type Trade = { id: string; groww_order_id: string | null; trade_date: string; stock: string; side: TradeSide; leverage: number; qty: number; entry_time: string | null; entry_price: number; exit_time: string | null; exit_price: number; planned_sl: number | null; planned_target: number | null; mae: number; mfe: number; session_window: string | null; setup_type: string | null; mistake_tag: string | null; rule_followed: boolean; notes: string | null };
const blankPlan = (): Plan => ({ nifty_bias: "", watchlist: [], discipline_score: 0, eod_lesson: "" });
const initialForm = { trade_date: "", stock: "", side: "BUY" as TradeSide, qty: "1", entry_price: "", exit_price: "", entry_time: "", exit_time: "", planned_sl: "", planned_target: "", setup_type: "VWAP Pullback", mistake_tag: "Clean Execution", rule_followed: true, mae: "0", mfe: "0", session_window: "Morning", notes: "" };
const setupOptions = ["VWAP Pullback", "PDH/PDL Breakout", "15m ORB", "Unplanned"];
const mistakeOptions = ["Clean Execution", "Against VWAP", "Chased Candle", "Late / No SL", "Oversized", "Early Exit"];
const money = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const formatDateDMY = (value: string | Date) => {
  if (typeof value === "string") {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(value as Date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")}`;
};
const shortTime = (value?: string | null) => !value ? "—" : /^\d{2}:\d{2}$/.test(value) ? value : new Date(value).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
const timeInput = (value?: string | null) => {
  if (!value) return "";
  if (/^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value.slice(11, 16);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(parsed);
};
const blankWatch = (): Watch => ({ stock: "", pdh: null, pdl: null, pdc: null, ref_vwap: null, plan: "", notes: "" });
function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) return String(error.message);
  return fallback;
}

function cardClass(extra = "") { return `panel-card ${extra}`; }
function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`grid gap-1.5 ${className}`}><span className="text-[10px] font-bold uppercase tracking-[.1em] text-slate-500">{label}</span>{children}</label>;
}
const inputClass = "field-input";
const selectClass = "field-input pr-7";

export default function Home() {
  const [tradeDate, setTradeDate] = useState(todayIST);
  const [now, setNow] = useState(() => new Date());
  // Deterministic initial value avoids an SSR/client hydration mismatch on the live IST clock.
  const [clock, setClock] = useState(() => ({ label: "--:--:--", isOpen: false }));
  const [plan, setPlan] = useState<Plan>(blankPlan);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState("Saved");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [liveMargin, setLiveMargin] = useState<string | null>(null);
  const [filter, setFilter] = useState("selected");
  const [form, setForm] = useState(initialForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [confirmEditOpen, setConfirmEditOpen] = useState(false);
  const [modalError, setModalError] = useState("");
  const [savingTrade, setSavingTrade] = useState(false);
  const [riskStock, setRiskStock] = useState("TATASTEEL");
  const [riskSide, setRiskSide] = useState<TradeSide>("BUY");
  const [riskEntry, setRiskEntry] = useState("");
  const [riskQty, setRiskQty] = useState("");
  const [riskStop, setRiskStop] = useState("");
  const [riskTarget, setRiskTarget] = useState("");
  const [riskRR, setRiskRR] = useState("2");
  const [clientReady, setClientReady] = useState(false);
  const [sandboxCapital, setSandboxCapital] = useState(0);
  const [capitalLoaded, setCapitalLoaded] = useState(false);
  const [capitalOpen, setCapitalOpen] = useState(false);
  const [capitalAmount, setCapitalAmount] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const [y, m] = todayIST().split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1));
  });
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipSave = useRef(true);

  const load = useCallback(async () => {
    skipSave.current = true;
    setLoading(true);
    try {
      const db = createSupabaseBrowserClient();
      const [{ data: planData, error: planError }, { data: tradeData, error: tradeError }] = await Promise.all([
        db.from("daily_plans").select("nifty_bias,watchlist,discipline_score,eod_lesson").eq("trade_date", tradeDate).maybeSingle(),
        db.from("trades").select("*").order("trade_date", { ascending: false }).order("created_at", { ascending: false }),
      ]);
      if (planError) throw planError;
      if (tradeError) throw tradeError;
      skipSave.current = true;
      const normalizeLevel = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v))) ? null : Math.round(Number(v) * 100) / 100;
      const watchlist = ((planData?.watchlist ?? []) as Watch[]).map((w) => ({
        ...blankWatch(),
        ...w,
        pdh: normalizeLevel(w.pdh),
        pdl: normalizeLevel(w.pdl),
        pdc: normalizeLevel(w.pdc),
        ref_vwap: normalizeLevel(w.ref_vwap),
      }));
      setPlan(planData ? { ...blankPlan(), ...planData, watchlist } : blankPlan());
      setTrades((tradeData ?? []) as Trade[]);
      setClientReady(true);
      setMessage("");
    } catch (error) {
      setMessage(errorMessage(error, "Could not load Supabase data. Check the project URL, browser key, table grants, and Data API settings."));
      setClientReady(false);
    } finally { setLoading(false); }
  }, [tradeDate]);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    let cancelled = false;
    const loadCapital = async () => {
      const local = window.localStorage.getItem("groww-cockpit-capital");
      const localValue = local !== null && Number.isFinite(Number(local)) && Number(local) >= 0 ? Number(local) : 0;
      try {
        const db = createSupabaseBrowserClient();
        const { data, error } = await db.from("app_settings").select("sandbox_capital").eq("id", "default").maybeSingle();
        if (error) throw error;
        if (cancelled) return;
        if (data && data.sandbox_capital !== null && data.sandbox_capital !== undefined && Number.isFinite(Number(data.sandbox_capital))) {
          setSandboxCapital(Number(data.sandbox_capital));
        } else {
          setSandboxCapital(localValue);
          if (localValue > 0) {
            await db.from("app_settings").upsert({ id: "default", sandbox_capital: localValue, updated_at: new Date().toISOString() }, { onConflict: "id" });
          }
        }
      } catch {
        if (!cancelled) setSandboxCapital(localValue);
      } finally {
        if (!cancelled) setCapitalLoaded(true);
      }
    };
    void loadCapital();
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!capitalLoaded) return;
    window.localStorage.setItem("groww-cockpit-capital", String(sandboxCapital));
    const saveCapital = async () => {
      try {
        const db = createSupabaseBrowserClient();
        await db.from("app_settings").upsert({ id: "default", sandbox_capital: sandboxCapital, updated_at: new Date().toISOString() }, { onConflict: "id" });
      } catch {
        // localStorage keeps the latest value on this device if Supabase is unavailable.
      }
    };
    void saveCapital();
  }, [sandboxCapital, capitalLoaded]);
  useEffect(() => {
    const tick = () => { const value = new Date(); setNow(value); setClock(istMarketWindow(value)); };
    tick();
    const timer = setInterval(tick, 1_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!calendarOpen && !capitalOpen && !tradeModalOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (confirmEditOpen && !savingTrade) { setConfirmEditOpen(false); return; }
      if (tradeModalOpen && !savingTrade) {
        setTradeModalOpen(false); setConfirmEditOpen(false); setEditingId(null); setEditingTrade(null); setModalError(""); setForm(initialForm);
        return;
      }
      setCalendarOpen(false); setCapitalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [calendarOpen, capitalOpen, tradeModalOpen, confirmEditOpen, savingTrade]);
  useEffect(() => {
    if (skipSave.current) { skipSave.current = false; return; }
    if (!clientReady) return;
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(async () => {
      setSaveState("Saving");
      try {
        const db = createSupabaseBrowserClient();
        const { error } = await db.from("daily_plans").upsert({ trade_date: tradeDate, ...plan }, { onConflict: "trade_date" });
        if (error) throw error;
        setSaveState("Saved");
      } catch { setSaveState("Save failed"); }
    }, 700);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [plan, tradeDate, clientReady]);

  const metrics = useMemo(() => trades.map((trade) => ({ trade, ...calculateGrowwTrade({ side: trade.side, entryPrice: Number(trade.entry_price), exitPrice: Number(trade.exit_price), qty: Number(trade.qty), leverage: Number(trade.leverage), stopLoss: trade.planned_sl == null ? null : Number(trade.planned_sl) }) })), [trades]);
  const todayMetrics = metrics.filter(({ trade }) => trade.trade_date === todayIST());
  const netToday = todayMetrics.reduce((sum, item) => sum + item.netPnl, 0);
  const totalNet = metrics.reduce((sum, item) => sum + item.netPnl, 0);
  const wins = metrics.filter((item) => item.netPnl > 0).length;
  const winRate = metrics.length ? wins / metrics.length * 100 : 0;
  const expectancy = metrics.length ? totalNet / metrics.length : 0;
  const totalNetPct = sandboxCapital > 0 ? (totalNet / sandboxCapital) * 100 : null;
  const balance = sandboxCapital + totalNet;
  const dailyLocked = netToday <= -balance * 0.02;
  const draft = useMemo(() => {
    const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
    const perTradeRiskCap = Math.max(0, r2(balance * 0.01));
    const dailyLossCap = Math.max(0, r2(balance * 0.02));
    const entry = Number(riskEntry);
    const rr = Math.max(0.5, Number(riskRR) || 2);
    const hasEntry = riskEntry.trim() !== "" && Number.isFinite(entry) && entry > 0;
    const hasManualQty = riskQty.trim() !== "" && Number.isFinite(Number(riskQty)) && Number(riskQty) > 0;
    const hasManualSl = riskStop.trim() !== "" && Number.isFinite(Number(riskStop)) && Number(riskStop) > 0;
    const hasManualTarget = riskTarget.trim() !== "" && Number.isFinite(Number(riskTarget)) && Number(riskTarget) > 0;

    if (!hasEntry) {
      return {
        hasEntry: false, perTradeRiskCap, dailyLossCap, qty: 0, sl: null as number | null, target: null as number | null,
        slAuto: false, targetAuto: false, qtyAuto: false, slDist: 0, targetDist: 0,
        slPct: 0, targetPct: 0, requiredMargin: 0, charges: 0, breakevenPrice: null as number | null,
        netAtStop: 0, grossAtStop: 0, netAtTarget: 0, grossAtTarget: 0,
        plannedRisk: 0, netR: 0, stopWrongSide: false, targetWrongSide: false,
        overRiskCap: false, overMargin: false,
      };
    }

    const manualSl = hasManualSl ? Number(riskStop) : null;
    const manualTarget = hasManualTarget ? Number(riskTarget) : null;
    const stopWrongSide = manualSl != null && ((riskSide === "BUY" && manualSl >= entry) || (riskSide === "SELL" && manualSl <= entry));
    const targetWrongSide = manualTarget != null && ((riskSide === "BUY" && manualTarget <= entry) || (riskSide === "SELL" && manualTarget >= entry));

    let qty = hasManualQty ? Number(riskQty) : 0;
    let qtyAuto = false;
    let sl: number | null = manualSl;
    let slAuto = false;

    if (hasManualQty && hasManualSl) {
      qty = Number(riskQty);
      sl = Number(riskStop);
    } else if (hasManualQty && !hasManualSl) {
      // Auto-suggest SL so price-move risk stays within the 1% balance cap for the chosen qty.
      const fallbackDist = entry * 0.005;
      const dist = perTradeRiskCap > 0 ? Math.min(perTradeRiskCap / qty, entry * 0.95) : fallbackDist;
      sl = r2(riskSide === "BUY" ? Math.max(0.05, entry - dist) : entry + dist);
      slAuto = true;
    } else if (!hasManualQty && hasManualSl && !stopWrongSide) {
      const dist = Math.abs(entry - Number(riskStop));
      qty = dist > 0 ? Math.floor(perTradeRiskCap / dist) : 0;
      qtyAuto = true;
    } else if (!hasManualQty && !hasManualSl) {
      // Quick one-number preview using a 0.5% default stop distance.
      const dist = entry * 0.005;
      sl = r2(riskSide === "BUY" ? Math.max(0.05, entry - dist) : entry + dist);
      slAuto = true;
      qty = dist > 0 ? Math.max(0, Math.floor(perTradeRiskCap / dist)) : 0;
      qtyAuto = true;
    }

    const slDist = sl != null && !stopWrongSide ? Math.abs(entry - sl) : 0;
    let target: number | null = manualTarget;
    let targetAuto = false;
    if (!hasManualTarget && slDist > 0) {
      const move = slDist * rr;
      target = r2(riskSide === "BUY" ? entry + move : Math.max(0.05, entry - move));
      targetAuto = true;
    }
    const targetDist = target != null && !targetWrongSide ? Math.abs(target - entry) : 0;

    const atEntry = qty > 0 ? calculateGrowwTrade({ side: riskSide, entryPrice: entry, exitPrice: entry, qty, stopLoss: sl }) : null;
    const atStop = qty > 0 && sl != null && !stopWrongSide
      ? calculateGrowwTrade({ side: riskSide, entryPrice: entry, exitPrice: sl, qty, stopLoss: sl })
      : null;
    const atTarget = qty > 0 && target != null && !targetWrongSide
      ? calculateGrowwTrade({ side: riskSide, entryPrice: entry, exitPrice: target, qty, stopLoss: sl })
      : null;

    const requiredMargin = atEntry?.marginUsed ?? 0;
    const plannedRisk = atStop ? Math.abs(Math.min(0, atStop.grossPnl)) : 0;
    const overRiskCap = perTradeRiskCap > 0 && plannedRisk > perTradeRiskCap + 0.01;
    const overMargin = balance > 0 && requiredMargin > balance + 0.01;

    return {
      hasEntry: true,
      perTradeRiskCap,
      dailyLossCap,
      qty,
      sl,
      target,
      slAuto,
      targetAuto,
      qtyAuto,
      slDist: r2(slDist),
      targetDist: r2(targetDist),
      slPct: entry > 0 ? (slDist / entry) * 100 : 0,
      targetPct: entry > 0 ? (targetDist / entry) * 100 : 0,
      requiredMargin,
      charges: atTarget?.totalCharges ?? atEntry?.totalCharges ?? 0,
      breakevenPrice: atEntry?.breakevenPrice ?? null,
      netAtStop: atStop?.netPnl ?? 0,
      grossAtStop: atStop?.grossPnl ?? 0,
      netAtTarget: atTarget?.netPnl ?? 0,
      grossAtTarget: atTarget?.grossPnl ?? 0,
      plannedRisk: r2(plannedRisk),
      netR: atTarget?.actualR ?? 0,
      stopWrongSide,
      targetWrongSide,
      overRiskCap,
      overMargin,
    };
  }, [riskEntry, riskQty, riskStop, riskTarget, riskRR, riskSide, balance]);

  const guardrail = useMemo(() => {
    if (dailyLocked) return { label: "DAILY LOSS LOCKED", tone: "bad" as const };
    if (draft.stopWrongSide || draft.targetWrongSide) return { label: "INVALID SL / TGT", tone: "bad" as const };
    if (draft.overRiskCap) return { label: "OVER 1% RISK CAP", tone: "warn" as const };
    if (draft.overMargin) return { label: "OVER 5× MARGIN", tone: "warn" as const };
    if (!clock.isOpen) return { label: "OUTSIDE WINDOW", tone: "warn" as const };
    return { label: "READY TO DRAFT", tone: "good" as const };
  }, [dailyLocked, draft.stopWrongSide, draft.targetWrongSide, draft.overRiskCap, draft.overMargin, clock.isOpen]);
  const shown = metrics.filter(({ trade }) => filter === "all" || trade.trade_date === tradeDate);
  const ruleBreakLoss = metrics.filter(({ trade }) => !trade.rule_followed || trade.mistake_tag !== "Clean Execution").reduce((sum, item) => sum + Math.min(0, item.netPnl), 0);
  const cleanNet = metrics.filter(({ trade }) => trade.rule_followed && trade.mistake_tag === "Clean Execution").reduce((sum, item) => sum + item.netPnl, 0);

  const setPlanValue = (key: keyof Plan, value: unknown) => setPlan((current) => ({ ...current, [key]: value }));
  const editWatch = (index: number, key: keyof Watch, value: string) => setPlan((current) => {
    const watchlist = [...current.watchlist];
    const row = watchlist[index] ?? blankWatch();
    const parsed = ["pdh", "pdl", "pdc", "ref_vwap"].includes(key)
      ? (value === "" ? null : Math.round(Number(value) * 100) / 100)
      : value;
    watchlist[index] = { ...row, [key]: parsed } as Watch;
    return { ...current, watchlist };
  });
  const updateTradeForm = (key: keyof typeof initialForm, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }));

  const buildTradePayload = () => {
    const payload = {
      trade_date: form.trade_date || tradeDate,
      stock: form.stock.trim().toUpperCase(),
      side: form.side,
      leverage: 5,
      qty: Number(form.qty),
      entry_time: form.entry_time || null,
      entry_price: Number(form.entry_price),
      exit_time: form.exit_time || null,
      exit_price: Number(form.exit_price),
      planned_sl: form.planned_sl !== "" ? Number(form.planned_sl) : null,
      planned_target: form.planned_target !== "" ? Number(form.planned_target) : null,
      setup_type: form.setup_type,
      mistake_tag: form.mistake_tag,
      rule_followed: form.rule_followed,
      mae: Number(form.mae) || 0,
      mfe: Number(form.mfe) || 0,
      session_window: form.session_window,
      notes: form.notes.trim() || null,
    };
    if (!payload.stock || !payload.qty || !payload.entry_price || !payload.exit_price) {
      return { payload: null, error: "Stock, quantity, entry, and exit prices are required." };
    }
    if (!Number.isFinite(payload.qty) || payload.qty <= 0 || !Number.isFinite(payload.entry_price) || !Number.isFinite(payload.exit_price)) {
      return { payload: null, error: "Enter valid positive numbers for quantity, entry, and exit prices." };
    }
    return { payload, error: "" };
  };

  const getEditChanges = () => {
    if (!editingTrade) return [] as Array<{ label: string; from: string; to: string }>;
    const norm = (v: unknown) => (v == null || v === "" ? "—" : String(v));
    const normNum = (v: number | string | null | undefined) => (v == null || v === "" ? "—" : Number(v).toFixed(2));
    const checks: Array<[string, string, string]> = [
      ["Date", formatDateDMY(editingTrade.trade_date), formatDateDMY(form.trade_date || editingTrade.trade_date)],
      ["Stock", editingTrade.stock, form.stock.trim().toUpperCase()],
      ["Side", editingTrade.side, form.side],
      ["Qty", normNum(editingTrade.qty), normNum(form.qty)],
      ["Entry ₹", normNum(editingTrade.entry_price), normNum(form.entry_price)],
      ["Exit ₹", normNum(editingTrade.exit_price), normNum(form.exit_price)],
      ["Entry time", norm(timeInput(editingTrade.entry_time)), norm(form.entry_time)],
      ["Exit time", norm(timeInput(editingTrade.exit_time)), norm(form.exit_time)],
      ["Stop ₹", normNum(editingTrade.planned_sl), normNum(form.planned_sl)],
      ["Target ₹", normNum(editingTrade.planned_target), normNum(form.planned_target)],
      ["MAE ₹", normNum(editingTrade.mae), normNum(form.mae || "0")],
      ["MFE ₹", normNum(editingTrade.mfe), normNum(form.mfe || "0")],
      ["Setup", norm(editingTrade.setup_type ?? "VWAP Pullback"), norm(form.setup_type)],
      ["Mistake tag", norm(editingTrade.mistake_tag ?? "Clean Execution"), norm(form.mistake_tag)],
      ["Session", norm(editingTrade.session_window ?? "Morning"), norm(form.session_window)],
      ["Rule followed", editingTrade.rule_followed ? "Yes" : "No", form.rule_followed ? "Yes" : "No"],
      ["Notes", norm(editingTrade.notes?.trim() || ""), norm(form.notes.trim())],
    ];
    return checks.filter(([, from, to]) => from !== to).map(([label, from, to]) => ({ label, from, to }));
  };

  const closeTradeModal = () => {
    if (savingTrade) return;
    setTradeModalOpen(false);
    setConfirmEditOpen(false);
    setEditingId(null);
    setEditingTrade(null);
    setModalError("");
    setForm(initialForm);
  };

  const openNewTradeModal = () => {
    setEditingId(null);
    setEditingTrade(null);
    setForm({ ...initialForm, trade_date: tradeDate });
    setModalError("");
    setConfirmEditOpen(false);
    setTradeModalOpen(true);
  };

  const commitSaveTrade = async () => {
    if (!clientReady) { setModalError("Add Supabase environment values, run the schema, then reload."); return; }
    const { payload, error } = buildTradePayload();
    if (!payload) { setModalError(error); return; }
    setSavingTrade(true);
    setModalError("");
    try {
      const db = createSupabaseBrowserClient();
      const query = editingId ? db.from("trades").update(payload).eq("id", editingId) : db.from("trades").insert(payload);
      const { error: dbError } = await query;
      if (dbError) throw dbError;
      const wasEdit = Boolean(editingId);
      setTradeModalOpen(false);
      setConfirmEditOpen(false);
      setForm(initialForm);
      setEditingId(null);
      setEditingTrade(null);
      setMessage(wasEdit ? `Updated ${payload.stock} trade.` : `Saved ${payload.stock} trade.`);
      await load();
    } catch (err) {
      setModalError(errorMessage(err, "Could not save trade."));
    } finally {
      setSavingTrade(false);
    }
  };

  const saveTrade = async (event: FormEvent) => {
    event.preventDefault();
    if (!clientReady) { setModalError("Add Supabase environment values, run the schema, then reload."); return; }
    const { payload, error } = buildTradePayload();
    if (!payload) { setModalError(error); return; }
    setModalError("");
    if (editingId) {
      setConfirmEditOpen(true);
      return;
    }
    await commitSaveTrade();
  };

  const editTrade = (trade: Trade) => {
    setEditingId(trade.id);
    setEditingTrade(trade);
    setForm({ ...initialForm, trade_date: trade.trade_date, stock: trade.stock, side: trade.side, qty: String(trade.qty), entry_price: String(trade.entry_price), exit_price: String(trade.exit_price), entry_time: timeInput(trade.entry_time), exit_time: timeInput(trade.exit_time), planned_sl: trade.planned_sl == null ? "" : String(trade.planned_sl), planned_target: trade.planned_target == null ? "" : String(trade.planned_target), setup_type: trade.setup_type ?? "VWAP Pullback", mistake_tag: trade.mistake_tag ?? "Clean Execution", rule_followed: trade.rule_followed, mae: String(trade.mae), mfe: String(trade.mfe), session_window: trade.session_window ?? "Morning", notes: trade.notes ?? "" });
    setModalError("");
    setConfirmEditOpen(false);
    setTradeModalOpen(true);
  };

  const sync = async (endpoint: string, label: string, body?: unknown) => {
    setBusy(label); setMessage("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.message ?? `${label} failed`);
      if (label === "groww") {
        const available = result.availableMargin?.available_margin ?? result.availableMargin?.availableMargin ?? result.availableMargin?.net_available_margin;
        if (typeof available === "number") setLiveMargin(money(available));
      }
      setMessage(label === "groww" ? `Synced ${result.synced} completed round trips.` : `Updated ${result.updated} NSE levels.${result.errors?.length ? ` ${result.errors.join("; ")}` : ""}`);
      await load();
    } catch (error) { setMessage(errorMessage(error, `${label} failed.`)); }
    finally { setBusy(""); }
  };

  const exportPdf = async () => {
    setBusy("pdf");
    try {
      const { exportJournalPdf } = await import("@/lib/exportJournalPdf");
      exportJournalPdf({
        rows: shown,
        filter: filter === "all" ? "all" : "selected",
        tradeDate,
        sandboxCapital,
        accountBalance: balance,
        dailyPlan: filter === "selected" ? { nifty_bias: plan.nifty_bias, discipline_score: plan.discipline_score, eod_lesson: plan.eod_lesson } : null,
      });
      setMessage(`Exported ${shown.length} trade${shown.length === 1 ? "" : "s"} to PDF.`);
    } catch (error) {
      setMessage(errorMessage(error, "Could not export PDF."));
    } finally {
      setBusy("");
    }
  };

  return <main className="cockpit min-h-screen px-4 py-5 text-slate-900 sm:px-6 sm:py-6 lg:px-9 lg:py-7">
    <div className="mx-auto max-w-[1600px] space-y-5 sm:space-y-6">
      <header className="topbar-card flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-[0_6px_14px_-6px_rgba(5,150,105,0.65)]"><Activity size={18}/></div>
          <span className="whitespace-nowrap text-[15px] font-bold tracking-tight text-slate-900">Groww Cockpit</span>
        </div>
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <PwaControls />
          <div
            className={`flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-[9px] border px-3 text-xs font-semibold tabular-nums transition-colors ${
              clock.isOpen
                ? "border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 text-emerald-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]"
                : "border-slate-200 bg-slate-50 text-slate-700"
            }`}
            title={clock.isOpen ? "Allowed intraday trading window is open (09:30–11:15 / 14:30–15:10 IST)" : "Outside allowed intraday trading window"}
          >
            <span className={`size-2 shrink-0 rounded-full ${clock.isOpen ? "live-dot bg-emerald-500 ring-4 ring-emerald-500/15" : "bg-slate-400"}`} />
            <Clock3 size={13} className={clock.isOpen ? "text-emerald-600" : "text-slate-500"}/>
            <span className="font-mono text-[12px] font-bold tracking-tight">{clock.label}</span>
            <span className="text-[10px] font-semibold uppercase tracking-wider opacity-60">IST</span>
            <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${clock.isOpen ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-600"}`}>
              {clock.isOpen ? "Live" : "Closed"}
            </span>
          </div>
          <button type="button" onClick={() => { const [y, m] = tradeDate.split("-").map(Number); setCalendarMonth(new Date(Date.UTC(y, m - 1, 1))); setCalendarOpen(true); }} className="btn-secondary">
            <CalendarDays size={13} className="text-emerald-600"/>
            <span className="tabular-nums">{formatDateDMY(now)}</span>
          </button>
          {liveMargin && <span className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-sky-200 bg-sky-50 px-3 text-xs text-sky-800">Margin <b className="tabular-nums font-bold">{liveMargin}</b></span>}
          {dailyLocked && <span className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700"><ShieldAlert size={13}/>LOCKED</span>}
          <button disabled={!!busy} onClick={() => void sync("/api/groww/sync", "groww")} className="btn-primary"><RefreshCw size={13} className={busy === "groww" ? "animate-spin" : ""}/>Sync Groww</button>
          <button disabled={!!busy} onClick={() => void sync("/api/watchlist", "watchlist")} className="btn-secondary"><Download size={13}/>Refresh Levels</button>
          <ThemeToggle />
          <button type="button" onClick={async () => { try { await fetch('/api/auth/logout', { method: 'POST' }); } finally { window.location.href = '/login'; } }} className="btn-secondary text-slate-500" title="Lock site">Logout</button>
        </div>
      </header>

      {message && <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-xs font-medium text-amber-900 shadow-sm"><span>{message}</span><button onClick={() => setMessage("")} className="rounded px-2 py-0.5 text-amber-700 hover:bg-amber-100" aria-label="Dismiss">×</button></div>}

      <section className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-5">
        <div className="kpi-card px-5 py-4" data-tone="sky">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-[.13em] text-slate-500">Current balance</p>
            <button type="button" onClick={() => { setCapitalAmount(""); setCapitalOpen(true); }} className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700">Manage</button>
          </div>
          <p className="mt-2 truncate text-[22px] font-bold tracking-tight text-slate-900 tabular-nums">{money(balance)}</p>
          <p className="mt-1.5 truncate text-[11px] text-slate-500 tabular-nums">Capital {money(sandboxCapital)} {totalNet >= 0 ? "+" : "−"} {money(Math.abs(totalNet))}</p>
        </div>
        <div className="kpi-card px-5 py-4" data-tone={netToday >= 0 ? "emerald" : "rose"}>
          <p className="text-[10px] font-bold uppercase tracking-[.13em] text-slate-500">NET P&amp;L</p>
          <div className="mt-2 grid gap-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Today</span>
              <p className={`truncate text-[22px] font-bold tracking-tight tabular-nums ${netToday >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{money(netToday)}</p>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Total</span>
              <p className={`truncate text-[22px] font-bold tracking-tight tabular-nums ${totalNet >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{money(totalNet)}</p>
            </div>
          </div>
          <p className={`mt-1.5 truncate text-right tabular-nums ${totalNetPct === null ? "text-[11px] font-medium text-slate-500" : `text-xs font-bold ${totalNet >= 0 ? "text-emerald-700" : "text-rose-700"}`}`}>
            {totalNetPct === null ? "Set capital to see return %" : `${totalNetPct >= 0 ? "+" : ""}${totalNetPct.toFixed(2)}% on capital`}
          </p>
        </div>
        <Kpi label="Win rate" value={`${winRate.toFixed(2)}%`} hint={`${wins} wins · ${metrics.length} total`}/>
        <Kpi label="Expectancy / trade" value={money(expectancy)} positive={expectancy >= 0} hint="Average net result"/>
        <div className="kpi-card col-span-2 flex items-center justify-between gap-3 px-5 py-4 lg:col-span-1" data-tone={guardrail.tone === "good" ? "emerald" : guardrail.tone === "warn" ? "amber" : "rose"}>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.13em] text-slate-500">Guardrail</p>
            <p className={`mt-2 text-[15px] font-bold tracking-tight ${guardrail.tone === "good" ? "text-emerald-700" : guardrail.tone === "warn" ? "text-amber-700" : "text-rose-700"}`}>{guardrail.label}</p>
            <p className="mt-1.5 text-[11px] text-slate-500">{clock.isOpen ? "Inside IST window" : "Outside IST window"}</p>
          </div>
          <div className={`grid size-10 shrink-0 place-items-center rounded-xl ${guardrail.tone === "good" ? "bg-emerald-50 text-emerald-700" : guardrail.tone === "warn" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"}`}>
            <ShieldAlert size={20}/>
          </div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[.84fr_1.16fr]">
        <div className={cardClass("p-5 sm:p-6")}>
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <SectionTitle icon={<ShieldAlert size={16}/>} title="Draft trade simulator" subtitle="Preview SL, target, charges & net P&L before entering Groww"/>
            <select aria-label="Risk to reward ratio" value={riskRR} onChange={(e) => setRiskRR(e.target.value)} className="field-input h-9 w-[96px] text-xs font-bold">
              <option value="1.5">1 : 1.5</option>
              <option value="2">1 : 2</option>
              <option value="2.5">1 : 2.5</option>
              <option value="3">1 : 3</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Field label="NSE symbol"><input value={riskStock} onChange={(e) => setRiskStock(e.target.value.toUpperCase())} className={`${inputClass} font-bold`}/></Field>
            <Field label="Side"><select value={riskSide} onChange={(e) => setRiskSide(e.target.value as TradeSide)} className={`${selectClass} font-bold ${riskSide === "BUY" ? "text-emerald-700" : "text-rose-700"}`}><option>BUY</option><option>SELL</option></select></Field>
            <Field label="Entry price ₹"><input type="number" step="0.01" value={riskEntry} onChange={(e) => setRiskEntry(e.target.value)} placeholder="0.00" className={`${inputClass} tabular-nums`}/></Field>
            <Field label="Qty (auto if blank)"><input type="number" min="1" step="1" value={riskQty} onChange={(e) => setRiskQty(e.target.value)} placeholder={draft.qtyAuto && draft.qty ? String(draft.qty) : "Auto"} className={`${inputClass} tabular-nums`}/></Field>
            <Field label={draft.slAuto ? "Stop-loss ₹ (auto)" : "Stop-loss ₹"}><input type="number" step="0.01" value={riskStop} onChange={(e) => setRiskStop(e.target.value)} placeholder={draft.sl != null ? draft.sl.toFixed(2) : "Auto"} className={`${inputClass} tabular-nums`}/></Field>
            <Field label={draft.targetAuto ? "Target ₹ (auto)" : "Target ₹"}><input type="number" step="0.01" value={riskTarget} onChange={(e) => setRiskTarget(e.target.value)} placeholder={draft.target != null ? draft.target.toFixed(2) : "Auto"} className={`${inputClass} tabular-nums`}/></Field>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MiniMetric label={draft.qtyAuto ? "Suggested qty" : "Draft qty"} value={draft.qty > 0 ? `${draft.qty} sh` : "—"} strong/>
            <MiniMetric label={draft.slAuto ? "Set SL (auto)" : "Stop-loss"} value={draft.sl != null ? `${money(draft.sl)}${draft.slPct > 0 ? ` (${draft.slPct.toFixed(2)}%)` : ""}` : "—"}/>
            <MiniMetric label={draft.targetAuto ? `Set target (1:${riskRR})` : "Target"} value={draft.target != null ? `${money(draft.target)}${draft.targetPct > 0 ? ` (${draft.targetPct.toFixed(2)}%)` : ""}` : "—"}/>
            <MiniMetric label="Breakeven" value={draft.breakevenPrice != null ? money(draft.breakevenPrice) : "—"}/>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MiniMetric label="5× margin" value={draft.requiredMargin ? money(draft.requiredMargin) : "—"}/>
            <MiniMetric label="Round-trip chg" value={draft.charges ? money(draft.charges) : "—"}/>
            <div className="metric-tile" data-tone={draft.qty > 0 && draft.sl != null && !draft.stopWrongSide ? "rose" : undefined}>
              <p className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-500">Net at SL</p>
              <p className="mt-1.5 truncate text-xs font-bold text-rose-700 tabular-nums">{draft.qty > 0 && draft.sl != null && !draft.stopWrongSide ? money(draft.netAtStop) : "—"}</p>
            </div>
            <div className="metric-tile" data-tone={draft.qty > 0 && draft.target != null && !draft.targetWrongSide ? (draft.netAtTarget >= 0 ? "emerald" : "rose") : undefined}>
              <p className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-500">Net at target</p>
              <p className={`mt-1.5 truncate text-xs font-bold tabular-nums ${draft.netAtTarget >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                {draft.qty > 0 && draft.target != null && !draft.targetWrongSide ? `${money(draft.netAtTarget)} (${draft.netR.toFixed(2)}R)` : "—"}
              </p>
            </div>
          </div>

          <div className={`mt-4 flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold ${
            !draft.hasEntry
              ? "border-slate-200 bg-slate-50 text-slate-500"
              : dailyLocked || draft.stopWrongSide || draft.targetWrongSide
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : draft.overRiskCap || draft.overMargin || !clock.isOpen || (draft.netAtTarget <= 0 && draft.qty > 0)
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}>
            {!draft.hasEntry ? (
              <>Enter entry price (plus optional qty/SL/target) to preview outcome</>
            ) : dailyLocked ? (
              <><ShieldAlert size={15}/>Daily 2% loss cap breached</>
            ) : draft.stopWrongSide ? (
              <><ShieldAlert size={15}/>Stop-loss must be {riskSide === "BUY" ? "below" : "above"} entry price</>
            ) : draft.targetWrongSide ? (
              <><ShieldAlert size={15}/>Target must be {riskSide === "BUY" ? "above" : "below"} entry price</>
            ) : draft.qty < 1 ? (
              <><ShieldAlert size={15}/>1% risk cap ({money(draft.perTradeRiskCap)}) is smaller than stop distance — enter qty manually or tighten SL</>
            ) : draft.overRiskCap ? (
              <><ShieldAlert size={15}/>Price risk {money(draft.plannedRisk)} exceeds 1% cap ({money(draft.perTradeRiskCap)}) · tighten SL or reduce qty</>
            ) : draft.overMargin ? (
              <><ShieldAlert size={15}/>5× margin {money(draft.requiredMargin)} exceeds balance ({money(balance)})</>
            ) : draft.netAtTarget <= 0 ? (
              <><ShieldAlert size={15}/>Target won&apos;t cover {money(draft.charges)} charges · widen target or increase qty</>
            ) : (
              <><Check size={15}/>{draft.slAuto ? "Suggested SL" : "SL"} {money(draft.sl!)} · {draft.targetAuto ? "Target" : "Tgt"} {money(draft.target!)} · Net {money(draft.netAtTarget)} ({draft.netR.toFixed(2)}R){!clock.isOpen ? " · outside IST window" : ""}</>
            )}
          </div>
          <p className="mt-3 text-[11px] text-slate-500 tabular-nums">
            1% risk cap <b className="text-slate-700">{money(draft.perTradeRiskCap)}</b> · 2% daily cap <b className="text-slate-700">{money(draft.dailyLossCap)}</b> · Groww contract-note estimate
          </p>
        </div>

        <div className={cardClass("p-5 sm:p-6")}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <SectionTitle icon={<CalendarDays size={16}/>} title="Daily plan & levels" subtitle="Saved per date · autosaves as you edit"/>
            <div className="flex items-center gap-2.5">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider ${saveState === "Saved" ? "bg-emerald-50 text-emerald-700" : saveState === "Saving" ? "bg-sky-50 text-sky-700" : "bg-rose-50 text-rose-700"}`}>
                <span className={`size-1.5 rounded-full ${saveState === "Saved" ? "bg-emerald-500" : saveState === "Saving" ? "bg-sky-500" : "bg-rose-500"}`}/>{saveState}
              </span>
              <input aria-label="Plan date" type="date" value={tradeDate} onChange={(e) => setTradeDate(e.target.value)} className="field-input h-9 w-[150px] text-xs"/>
            </div>
          </div>
          <div className="mb-4 grid gap-4 sm:grid-cols-[.75fr_1.25fr]">
            <Field label="Nifty bias"><input value={plan.nifty_bias} onChange={(e) => setPlanValue("nifty_bias", e.target.value)} placeholder="Bullish / Bearish / Range" className={inputClass}/></Field>
            <Field label="EOD lesson"><input value={plan.eod_lesson} onChange={(e) => setPlanValue("eod_lesson", e.target.value)} placeholder="One thing to remember tomorrow…" className={inputClass}/></Field>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[960px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>{["Stock", "PDH", "PDL", "PDC", "Ref VWAP", "If–then plan", "Notes", ""].map((v) => <th key={v} className="px-3.5 py-3 font-bold">{v}</th>)}</tr>
              </thead>
              <tbody>
                {(plan.watchlist.length ? plan.watchlist : [blankWatch()]).map((row, i) => <tr key={i} className="border-t border-slate-100 transition hover:bg-slate-50/70">
                  <td className="px-2.5 py-2.5"><input value={row.stock} onChange={(e) => editWatch(i, "stock", e.target.value.toUpperCase())} placeholder="SYMBOL" className="w-[100px] rounded-md bg-transparent px-2.5 py-2 font-bold text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500/20"/></td>
                  {(["pdh", "pdl", "pdc", "ref_vwap"] as const).map((key) => <td key={key} className="px-2 py-2.5"><input type="text" inputMode="decimal" key={`${i}-${key}-${row[key] ?? "empty"}`} defaultValue={row[key] == null ? "" : Number(row[key]).toFixed(2)} onBlur={(e) => editWatch(i, key, e.target.value.trim())} placeholder="—" className="w-[84px] rounded-md bg-transparent px-2.5 py-2 tabular-nums font-semibold text-slate-700 outline-none placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"/></td>)}
                  <td className="px-2 py-2.5"><input value={row.plan} onChange={(e) => editWatch(i, "plan", e.target.value)} placeholder="Above PDH + VWAP…" className="w-full min-w-[220px] rounded-md bg-transparent px-2.5 py-2 text-slate-700 outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500/20"/></td>
                  <td className="px-2 py-2.5"><input value={row.notes} onChange={(e) => editWatch(i, "notes", e.target.value)} placeholder="Context" className="w-[128px] rounded-md bg-transparent px-2.5 py-2 text-slate-500 outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500/20"/></td>
                  <td className="px-2.5 py-2.5 text-center"><button type="button" onClick={() => setPlanValue("watchlist", [...plan.watchlist, blankWatch()])} className="inline-grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700" aria-label="Add watchlist row">+</button></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center gap-3.5 rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3">
            <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">Discipline <b className="ml-1.5 text-xs text-emerald-700 tabular-nums">{Number(plan.discipline_score).toFixed(2)} / 10</b></span>
            <input type="range" min="0" max="10" step="0.01" value={plan.discipline_score} onChange={(e) => setPlanValue("discipline_score", Number(e.target.value))} className="h-1.5 w-full cursor-pointer accent-emerald-600"/>
          </div>
        </div>
      </section>

      <section>
        <div className={cardClass("p-5 sm:p-6")}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <SectionTitle icon={<Activity size={16}/>} title="Trade journal" subtitle={`${shown.length} round trip${shown.length === 1 ? "" : "s"} · Groww contract-note charge estimate`}/>
            <div className="flex flex-wrap items-center gap-2.5">
              <select value={filter} onChange={(e) => setFilter(e.target.value)} className="field-input h-9.5 w-[154px] text-xs font-semibold"><option value="selected">Selected date</option><option value="all">All dates</option></select>
              <button type="button" onClick={openNewTradeModal} className="btn-secondary" title="Add a manual trade"><Plus size={14}/>Manual</button>
              <button type="button" disabled={!!busy} onClick={() => void exportPdf()} className="btn-secondary" title="Export current journal view as a rich PDF report"><FileDown size={14}/>{busy === "pdf" ? "Exporting…" : "Export PDF"}</button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>{["Date / Stock", "Side · Qty", "Entry → Exit", "Gross", "Charges", "Net · R", "Mistake", ""].map((x) => <th key={x} className="px-4 py-3 font-bold">{x}</th>)}</tr>
              </thead>
              <tbody>
                {shown.map(({ trade, ...item }) => <tr key={trade.id} className="border-t border-slate-100 transition hover:bg-emerald-50/40">
                  <td className="px-4 py-3.5"><div className="font-bold text-slate-900">{trade.stock}</div><div className="mt-1 text-[11px] text-slate-500 tabular-nums">{formatDateDMY(trade.trade_date)}</div></td>
                  <td className="px-4 py-3.5"><span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold ${trade.side === "BUY" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>{trade.side}</span><span className="ml-2 font-medium text-slate-600 tabular-nums">{Number(trade.qty).toFixed(2)}</span></td>
                  <td className="px-4 py-3.5 font-medium text-slate-700 tabular-nums">{money(Number(trade.entry_price))}<span className="px-1.5 text-slate-400">→</span>{money(Number(trade.exit_price))}<div className="mt-1 text-[10px] font-normal text-slate-500">{shortTime(trade.entry_time)} – {shortTime(trade.exit_time)}</div></td>
                  <td className={`px-4 py-3.5 font-semibold tabular-nums ${item.grossPnl >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{money(item.grossPnl)}</td>
                  <td className="px-4 py-3.5 font-medium text-slate-600 tabular-nums">{money(item.totalCharges)}</td>
                  <td className={`px-4 py-3.5 font-bold tabular-nums ${item.netPnl >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{money(item.netPnl)}<div className="mt-1 text-[10px] font-medium text-slate-500">{item.actualR.toFixed(2)}R</div></td>
                  <td className="px-4 py-3.5"><span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${trade.mistake_tag === "Clean Execution" ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200" : "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200"}`}>{trade.mistake_tag}</span></td>
                  <td className="px-4 py-3.5 text-right"><button type="button" onClick={() => editTrade(trade)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"><Pencil size={11}/>Edit</button></td>
                </tr>)}
                {shown.length === 0 && <tr><td colSpan={8} className="px-6 py-12 text-center text-xs text-slate-500">{loading ? "Loading journal…" : "No trades for this date. Sync Groww or add a manual trade."}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div className="flex h-full">
              <span className="h-full bg-rose-500 transition-all" style={{ width: `${Math.abs(ruleBreakLoss) + Math.max(0, cleanNet) ? Math.abs(ruleBreakLoss) / (Math.abs(ruleBreakLoss) + Math.max(0, cleanNet)) * 100 : 0}%` }}/>
              <span className="h-full flex-1 bg-emerald-500 transition-all"/>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700/80">Rule break loss</p>
              <p className="mt-1.5 text-lg font-bold text-rose-700 tabular-nums">{money(ruleBreakLoss)}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700/80">Clean trade net</p>
              <p className="mt-1.5 text-lg font-bold text-emerald-700 tabular-nums">{money(cleanNet)}</p>
            </div>
          </div>
        </div>
      </section>

      <footer className="rounded-xl border border-slate-200/90 bg-white/85 px-5 py-4 text-[11px] text-slate-500">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold text-slate-800">Groww Cockpit</span>
            <span className="text-slate-300">•</span>
            <span>© 2026. All rights reserved.</span>
            <span className="hidden text-slate-300 sm:inline">•</span>
            <span>Built for personal intraday trading discipline.</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Read-only Groww sync</span>
            <span className="text-slate-300">•</span>
            <span className={`inline-flex items-center gap-1.5 font-semibold ${loading ? "text-slate-500" : clientReady ? "text-emerald-700" : "text-amber-700"}`}>
              <span className={`size-1.5 rounded-full ${loading ? "bg-slate-400" : clientReady ? "bg-emerald-500" : "bg-amber-500"}`}/>
              {loading ? "Connecting…" : clientReady ? "Supabase connected" : "Supabase setup required"}
            </span>
          </div>
        </div>
      </footer>
    </div>

    {tradeModalOpen && (() => {
      const changes = getEditChanges();
      return <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={editingId ? "Edit trade" : "Add manual trade"}>
        <button aria-label="Close trade modal" className="absolute inset-0 bg-[#05080d]/70 backdrop-blur-sm" onClick={closeTradeModal} />
        <div className="modal-card relative max-h-[90vh] w-full max-w-[680px] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-emerald-300">Trade journal</p>
              <h3 className="mt-1 text-lg font-semibold tracking-tight text-slate-100">
                {confirmEditOpen ? "Confirm trade edit" : editingId ? `Edit trade · ${editingTrade?.stock ?? ""}` : "Add manual trade"}
              </h3>
            </div>
            <button type="button" disabled={savingTrade} onClick={closeTradeModal} className="grid size-8 place-items-center text-slate-500 hover:bg-white/[.06] hover:text-slate-200 disabled:opacity-50" aria-label="Close"><X size={16}/></button>
          </div>

          {!confirmEditOpen ? (
            <form onSubmit={saveTrade} className="grid grid-cols-2 gap-4 px-6 py-5 sm:grid-cols-4">
              <Field label="Date"><input type="date" required value={form.trade_date} onChange={(e) => updateTradeForm("trade_date", e.target.value)} className={inputClass}/></Field>
              <Field label="Stock"><input required value={form.stock} onChange={(e) => updateTradeForm("stock", e.target.value.toUpperCase())} placeholder="SAIL" className={inputClass}/></Field>
              <Field label="Side"><select value={form.side} onChange={(e) => updateTradeForm("side", e.target.value)} className={selectClass}><option>BUY</option><option>SELL</option></select></Field>
              <Field label="Qty"><input type="number" min="0.01" step="0.01" required value={form.qty} onChange={(e) => updateTradeForm("qty", e.target.value)} className={inputClass}/></Field>
              <Field label="Entry ₹"><input type="number" step=".01" required value={form.entry_price} onChange={(e) => updateTradeForm("entry_price", e.target.value)} className={inputClass}/></Field>
              <Field label="Exit ₹"><input type="number" step=".01" required value={form.exit_price} onChange={(e) => updateTradeForm("exit_price", e.target.value)} className={inputClass}/></Field>
              <Field label="Entry time"><input type="time" value={form.entry_time} onChange={(e) => updateTradeForm("entry_time", e.target.value)} className={inputClass}/></Field>
              <Field label="Exit time"><input type="time" value={form.exit_time} onChange={(e) => updateTradeForm("exit_time", e.target.value)} className={inputClass}/></Field>
              <Field label="Stop ₹"><input type="number" step=".01" value={form.planned_sl} onChange={(e) => updateTradeForm("planned_sl", e.target.value)} placeholder="For R multiple" className={inputClass}/></Field>
              <Field label="Target ₹"><input type="number" step=".01" value={form.planned_target} onChange={(e) => updateTradeForm("planned_target", e.target.value)} className={inputClass}/></Field>
              <Field label="MAE ₹"><input type="number" step=".01" value={form.mae} onChange={(e) => updateTradeForm("mae", e.target.value)} className={inputClass}/></Field>
              <Field label="MFE ₹"><input type="number" step=".01" value={form.mfe} onChange={(e) => updateTradeForm("mfe", e.target.value)} className={inputClass}/></Field>
              <Field label="Setup" className="col-span-2"><select value={form.setup_type} onChange={(e) => updateTradeForm("setup_type", e.target.value)} className={selectClass}>{setupOptions.map((x) => <option key={x}>{x}</option>)}</select></Field>
              <Field label="Mistake tag" className="col-span-2"><select value={form.mistake_tag} onChange={(e) => updateTradeForm("mistake_tag", e.target.value)} className={selectClass}>{mistakeOptions.map((x) => <option key={x}>{x}</option>)}</select></Field>
              <Field label="Session" className="col-span-1 sm:col-span-2"><select value={form.session_window} onChange={(e) => updateTradeForm("session_window", e.target.value)} className={selectClass}><option>Morning</option><option>Afternoon</option><option>Outside</option></select></Field>
              <label className="col-span-1 flex h-9 items-center gap-2 self-end border border-white/[.12] bg-[#0b1017] px-3 text-xs text-slate-300 sm:col-span-2"><input type="checkbox" checked={form.rule_followed} onChange={(e) => updateTradeForm("rule_followed", e.target.checked)} className="accent-emerald-400"/>Rule followed</label>
              <Field label="Notes" className="col-span-2 sm:col-span-4"><input value={form.notes} onChange={(e) => updateTradeForm("notes", e.target.value)} placeholder="Context, execution notes…" className={inputClass}/></Field>

              {modalError && <div className="col-span-2 border border-rose-400/30 bg-rose-400/[.08] px-3 py-2 text-xs text-rose-300 sm:col-span-4">{modalError}</div>}

              <div className="col-span-2 flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 sm:col-span-4">
                <button type="button" disabled={savingTrade} onClick={closeTradeModal} className="btn-secondary px-4">Cancel</button>
                <button type="submit" disabled={savingTrade} className="btn-primary px-4"><Save size={14}/>{editingId ? "Review & update" : savingTrade ? "Saving…" : "Save trade"}</button>
              </div>
            </form>
          ) : (
            <div className="space-y-4 px-6 py-5">
              <div className="flex items-start gap-2.5 border border-amber-400/30 bg-amber-400/[.08] px-3 py-2.5 text-xs text-amber-100">
                <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-200"/>
                <div>
                  <p className="font-semibold">Please confirm your changes before saving.</p>
                  <p className="mt-0.5 text-[11px] opacity-90">{form.stock.trim().toUpperCase()} · {form.side} · {Number(form.qty).toFixed(2)} sh · {formatDateDMY(form.trade_date || editingTrade?.trade_date || tradeDate)}</p>
                </div>
              </div>

              {changes.length > 0 ? (
                <div className="overflow-x-auto border border-white/[.12]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-white/[.025] text-[9px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-2.5 py-1.5 font-semibold">Field</th>
                        <th className="px-2.5 py-1.5 font-semibold">Before</th>
                        <th className="px-2.5 py-1.5 font-semibold">After</th>
                      </tr>
                    </thead>
                    <tbody>
                      {changes.map((c) => (
                        <tr key={c.label} className="border-t border-white/[.08]">
                          <td className="px-2.5 py-1.5 font-semibold text-slate-300">{c.label}</td>
                          <td className="px-2.5 py-1.5 text-slate-500">{c.from}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-emerald-300">{c.to}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="border border-white/[.08] bg-white/[.03] px-3 py-2.5 text-xs text-slate-400">No field values changed. You can still confirm to save or go back to continue editing.</p>
              )}

              {modalError && <div className="border border-rose-400/30 bg-rose-400/[.08] px-3 py-2 text-xs text-rose-300">{modalError}</div>}

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button type="button" disabled={savingTrade} onClick={() => { setConfirmEditOpen(false); setModalError(""); }} className="btn-secondary px-4">Go back</button>
                <button type="button" disabled={savingTrade} onClick={() => void commitSaveTrade()} className="btn-primary px-4"><Check size={14}/>{savingTrade ? "Saving…" : "Confirm & save"}</button>
              </div>
            </div>
          )}
        </div>
      </div>;
    })()}

    {capitalOpen && <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Manage capital">
      <button aria-label="Close capital manager" className="absolute inset-0 bg-[#05080d]/70 backdrop-blur-sm" onClick={() => setCapitalOpen(false)} />
      <div className="modal-card relative w-full max-w-[440px] overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-emerald-700">Capital management</p>
            <h3 className="mt-1 text-lg font-bold tracking-tight text-slate-900">Trading capital</h3>
          </div>
          <button type="button" onClick={() => setCapitalOpen(false)} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label="Close"><X size={16}/></button>
        </div>
        <div className="space-y-5 px-6 py-5">
          <div className="grid grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Capital</p>
              <p className="mt-1.5 text-lg font-bold text-slate-900 tabular-nums">{money(sandboxCapital)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Current balance</p>
              <p className={`mt-1.5 text-lg font-bold tabular-nums ${balance >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{money(balance)}</p>
              <p className="mt-1 text-[10px] text-slate-500 tabular-nums">Capital {totalNet >= 0 ? "+" : "−"} {money(Math.abs(totalNet))}</p>
            </div>
          </div>
          <label className="grid gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-[.1em] text-slate-500">Amount ₹</span>
            <input type="number" min="0" step="0.01" value={capitalAmount} onChange={(e) => setCapitalAmount(e.target.value)} placeholder="Enter amount" className={inputClass} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => { const amount = Number(capitalAmount); if (!Number.isFinite(amount) || amount <= 0) return; setSandboxCapital((c) => Math.round((c + amount) * 100) / 100); setCapitalAmount(""); }} className="btn-primary h-10">Add funds</button>
            <button type="button" onClick={() => { const amount = Number(capitalAmount); if (!Number.isFinite(amount) || amount <= 0) return; setSandboxCapital((c) => Math.max(0, Math.round((c - amount) * 100) / 100)); setCapitalAmount(""); }} className="flex h-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-bold text-rose-700 transition hover:bg-rose-100">Withdraw</button>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-[11px] text-slate-500">
            <span>Synced across devices (Supabase).</span>
            <button type="button" onClick={() => { setSandboxCapital(0); setCapitalAmount(""); }} className="font-semibold text-slate-600 hover:text-slate-900">Reset to ₹0</button>
          </div>
        </div>
      </div>
    </div>}

    {calendarOpen && (() => {
      const monthStart = new Date(Date.UTC(calendarMonth.getUTCFullYear(), calendarMonth.getUTCMonth(), 1));
      const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(monthStart);
      const firstDay = monthStart.getUTCDay();
      const daysInMonth = new Date(Date.UTC(calendarMonth.getUTCFullYear(), calendarMonth.getUTCMonth() + 1, 0)).getUTCDate();
      const cells: Array<{ date: string; day: number; inMonth: boolean }> = [];
      const prevMonthDays = new Date(Date.UTC(calendarMonth.getUTCFullYear(), calendarMonth.getUTCMonth(), 0)).getUTCDate();
      for (let i = 0; i < 42; i++) {
        const dayOffset = i - firstDay + 1;
        let y = calendarMonth.getUTCFullYear();
        let m = calendarMonth.getUTCMonth();
        let day = dayOffset;
        let inMonth = true;
        if (dayOffset < 1) { inMonth = false; day = prevMonthDays + dayOffset; m -= 1; }
        else if (dayOffset > daysInMonth) { inMonth = false; day = dayOffset - daysInMonth; m += 1; }
        const d = new Date(Date.UTC(y, m, day));
        const date = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
        cells.push({ date, day: d.getUTCDate(), inMonth });
      }
      const today = todayIST();
      const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const shiftMonth = (delta: number) => setCalendarMonth((c) => new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + delta, 1)));
      return <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Calendar">
        <button aria-label="Close calendar" className="absolute inset-0 bg-[#05080d]/70 backdrop-blur-sm" onClick={() => setCalendarOpen(false)} />
        <div className="modal-card relative w-full max-w-[440px] overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-emerald-700">Trading calendar</p>
              <h3 className="mt-1 text-lg font-bold tracking-tight text-slate-900">{monthLabel}</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => shiftMonth(-1)} className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" aria-label="Previous month"><ChevronLeft size={16}/></button>
              <button type="button" onClick={() => { const [y, m] = today.split("-").map(Number); setCalendarMonth(new Date(Date.UTC(y, m - 1, 1))); }} className="h-8 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-[10px] font-bold uppercase tracking-wider text-emerald-700 hover:bg-emerald-100">Today</button>
              <button type="button" onClick={() => shiftMonth(1)} className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" aria-label="Next month"><ChevronRight size={16}/></button>
              <button type="button" onClick={() => setCalendarOpen(false)} className="ml-1 grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label="Close"><X size={16}/></button>
            </div>
          </div>
          <div className="px-6 py-5">
            <div className="grid grid-cols-7 gap-1 text-center">
              {weekDays.map((day) => <div key={day} className="py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{day}</div>)}
              {cells.map((cell) => {
                const isToday = cell.date === today;
                const isSelected = cell.date === tradeDate;
                return <button key={cell.date} type="button" onClick={() => { setTradeDate(cell.date); setCalendarOpen(false); }} className={`relative h-10 rounded-lg text-sm transition ${isSelected ? "bg-emerald-400 text-[#06241b] font-bold shadow-[0_0_0_1px_rgba(52,211,153,.5),0_8px_24px_rgba(52,211,153,.2)]" : isToday ? "bg-emerald-400/10 text-emerald-300 font-semibold ring-1 ring-inset ring-emerald-400/30" : cell.inMonth ? "text-slate-200 hover:bg-white/[.06]" : "text-slate-600 hover:bg-white/[.04] hover:text-slate-400"}`}>
                  {cell.day}
                  {isToday && !isSelected && <span className="absolute bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-emerald-400" />}
                </button>;
              })}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-white/[.08] pt-3 text-[10px]">
              <div className="flex items-center gap-3 text-slate-500"><span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-400"/>Today</span><span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-emerald-400/70"/>Plan date</span></div>
              <div className="font-mono text-slate-400 tabular-nums">{formatDateDMY(tradeDate)} · {clock.label} IST</div>
            </div>
          </div>
        </div>
      </div>;
    })()}
  </main>;
}

function Kpi({ label, value, hint, positive }: { label: string; value: string; hint: string; positive?: boolean }) {
  const tone = positive === undefined ? "slate" : positive ? "emerald" : "rose";
  const color = positive === undefined ? "text-slate-900" : positive ? "text-emerald-700" : "text-rose-700";
  return (
    <div className="kpi-card px-5 py-4" data-tone={tone}>
      <p className="text-[10px] font-bold uppercase tracking-[.13em] text-slate-500">{label}</p>
      <p className={`mt-2 truncate text-[22px] font-bold tracking-tight tabular-nums ${color}`}>{value}</p>
      <p className="mt-1.5 truncate text-[11px] text-slate-500">{hint}</p>
    </div>
  );
}
function SectionTitle({ icon, title, subtitle }: { icon: ReactNode; title: string; subtitle: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/70">{icon}</div>
      <div>
        <h2 className="text-sm font-bold tracking-tight text-slate-900">{title}</h2>
        <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>
      </div>
    </div>
  );
}
function MiniMetric({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="metric-tile">
      <p className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-xs tabular-nums ${strong ? "font-bold text-emerald-700" : "font-semibold text-slate-800"}`}>{value}</p>
    </div>
  );
}
