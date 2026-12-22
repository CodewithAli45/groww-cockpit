"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Activity, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Download, RefreshCw, Save, ShieldAlert, Sparkles, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { calculateGrowwTrade, evaluateRiskGuard, istMarketWindow, type TradeSide } from "@/lib/growwMath";
import PwaControls from "./pwa-controls";

type Watch = { stock: string; pdh: number | null; pdl: number | null; pdc: number | null; ref_vwap: number | null; plan: string; notes: string };
type Plan = { nifty_bias: string; watchlist: Watch[]; discipline_score: number; eod_lesson: string };
type Trade = { id: string; groww_order_id: string | null; trade_date: string; stock: string; side: TradeSide; leverage: number; qty: number; entry_time: string | null; entry_price: number; exit_time: string | null; exit_price: number; planned_sl: number | null; planned_target: number | null; mae: number; mfe: number; session_window: string | null; setup_type: string | null; mistake_tag: string | null; rule_followed: boolean; notes: string | null };
const blankPlan = (): Plan => ({ nifty_bias: "", watchlist: [], discipline_score: 0, eod_lesson: "" });
const initialForm = { stock: "", side: "BUY" as TradeSide, qty: "1", entry_price: "", exit_price: "", entry_time: "", exit_time: "", planned_sl: "", planned_target: "", setup_type: "VWAP Pullback", mistake_tag: "Clean Execution", rule_followed: true, mae: "0", mfe: "0", session_window: "Morning", notes: "" };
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
const timeInput = (value?: string | null) => !value ? "" : /^\d{2}:\d{2}/.test(value) ? value.slice(0, 5) : value.slice(11, 16);
const blankWatch = (): Watch => ({ stock: "", pdh: null, pdl: null, pdc: null, ref_vwap: null, plan: "", notes: "" });
function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) return String(error.message);
  return fallback;
}

function cardClass(extra = "") { return `panel ${extra}`; }
function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`grid gap-1.5 ${className}`}><span className="text-[10px] font-semibold uppercase tracking-[.12em] text-slate-500">{label}</span>{children}</label>;
}
const inputClass = "h-9 min-w-0 border border-white/[.12] bg-[#0b1017] px-2.5 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-emerald-400/60";
const selectClass = `${inputClass} pr-8`;

export default function Home() {
  const [tradeDate, setTradeDate] = useState(todayIST);
  const [now, setNow] = useState(() => new Date());
  const [clock, setClock] = useState(() => istMarketWindow());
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
  const [riskStock, setRiskStock] = useState("TATASTEEL");
  const [riskSide, setRiskSide] = useState<TradeSide>("BUY");
  const [riskEntry, setRiskEntry] = useState("");
  const [riskStop, setRiskStop] = useState("");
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
    const timer = setInterval(() => { const value = new Date(); setNow(value); setClock(istMarketWindow(value)); }, 1_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!calendarOpen && !capitalOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setCalendarOpen(false); setCapitalOpen(false); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [calendarOpen, capitalOpen]);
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
  const balance = sandboxCapital + totalNet;
  const dailyLocked = netToday <= -balance * 0.02;
  const risk = useMemo(() => evaluateRiskGuard({ entryPrice: Number(riskEntry), stopLoss: riskStop === "" ? null : Number(riskStop), currentBalance: balance, todayNetPnl: netToday, side: riskSide, now }), [riskEntry, riskStop, balance, netToday, riskSide, now]);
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

  const saveTrade = async (event: FormEvent) => {
    event.preventDefault();
    if (!clientReady) { setMessage("Add Supabase environment values, run the schema, then reload."); return; }
    const payload = { trade_date: tradeDate, stock: form.stock.trim().toUpperCase(), side: form.side, leverage: 5, qty: Number(form.qty), entry_time: form.entry_time || null, entry_price: Number(form.entry_price), exit_time: form.exit_time || null, exit_price: Number(form.exit_price), planned_sl: form.planned_sl ? Number(form.planned_sl) : null, planned_target: form.planned_target ? Number(form.planned_target) : null, setup_type: form.setup_type, mistake_tag: form.mistake_tag, rule_followed: form.rule_followed, mae: Number(form.mae) || 0, mfe: Number(form.mfe) || 0, session_window: form.session_window, notes: form.notes || null };
    if (!payload.stock || !payload.qty || !payload.entry_price || !payload.exit_price) { setMessage("Stock, quantity, entry, and exit prices are required."); return; }
    try {
      const db = createSupabaseBrowserClient();
      const query = editingId ? db.from("trades").update(payload).eq("id", editingId) : db.from("trades").insert(payload);
      const { error } = await query;
      if (error) throw error;
      setForm(initialForm); setEditingId(null); setMessage("Trade saved."); await load();
    } catch (error) { setMessage(errorMessage(error, "Could not save trade.")); }
  };

  const editTrade = (trade: Trade) => {
    setEditingId(trade.id);
    setForm({ ...initialForm, stock: trade.stock, side: trade.side, qty: String(trade.qty), entry_price: String(trade.entry_price), exit_price: String(trade.exit_price), entry_time: timeInput(trade.entry_time), exit_time: timeInput(trade.exit_time), planned_sl: trade.planned_sl == null ? "" : String(trade.planned_sl), planned_target: trade.planned_target == null ? "" : String(trade.planned_target), setup_type: trade.setup_type ?? "VWAP Pullback", mistake_tag: trade.mistake_tag ?? "Clean Execution", rule_followed: trade.rule_followed, mae: String(trade.mae), mfe: String(trade.mfe), session_window: trade.session_window ?? "Morning", notes: trade.notes ?? "" });
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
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

  const istDateLabel = formatDateDMY(now);

  return <main className="cockpit min-h-screen bg-transparent px-3 pb-8 pt-0 text-slate-800 sm:px-5 lg:px-8">
    <div className="mx-auto max-w-[1600px]">
      <header className="topbar flex flex-col gap-3 border-b border-white/[.14] py-3 sm:flex-row sm:items-center sm:justify-between sm:py-3.5">
        <div className="flex items-center gap-3"><div className="grid size-10 place-items-center rounded-xl bg-emerald-400/10 text-emerald-300"><Activity size={21}/></div><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-emerald-300">Groww Cockpit</p><h1 className="mt-0.5 text-lg font-semibold tracking-tight">Intraday journal <span className="text-slate-600">/</span> <span className="font-normal text-slate-400">{istDateLabel}</span></h1></div></div>
        <div className="flex flex-wrap items-center gap-2">
          <PwaControls />
          <div className={`flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold tabular-nums ${clock.isOpen ? "bg-emerald-400/10 text-emerald-300" : "bg-white/[.05] text-slate-400"}`}><Clock3 size={14}/><span className="min-w-[72px]">{clock.label}</span><span className="text-slate-500">IST</span><span className="hidden sm:inline">· {clock.isOpen ? "WINDOW OPEN" : "OUTSIDE WINDOW"}</span></div>
          <button type="button" onClick={() => { const [y, m] = tradeDate.split("-").map(Number); setCalendarMonth(new Date(Date.UTC(y, m - 1, 1))); setCalendarOpen(true); }} className="flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[.04] px-3 text-xs font-semibold text-slate-200 hover:bg-white/[.08]">
            <CalendarDays size={14} className="text-emerald-300"/>
            <span>{formatDateDMY(now)}</span>
          </button>
          {liveMargin && <span className="flex h-9 items-center gap-1.5 rounded-lg bg-white/[.04] px-3 text-xs text-slate-400">Groww margin <b className="text-slate-200">{liveMargin}</b></span>}
          {dailyLocked && <span className="flex h-9 items-center gap-1.5 rounded-lg bg-rose-400/10 px-3 text-xs font-bold text-rose-300"><ShieldAlert size={14}/>DAILY LOCKOUT</span>}
          <button disabled={!!busy} onClick={() => void sync("/api/groww/sync", "groww")} className="flex h-9 items-center gap-2 rounded-lg bg-emerald-400 px-3 text-xs font-bold text-[#06241b] transition hover:bg-emerald-300 disabled:opacity-50"><RefreshCw size={14} className={busy === "groww" ? "animate-spin" : ""}/>Sync Groww Today</button>
          <button disabled={!!busy} onClick={() => void sync("/api/watchlist", "watchlist")} className="flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[.04] px-3 text-xs font-semibold text-slate-300 hover:bg-white/[.08] disabled:opacity-50"><Download size={14}/>Refresh NSE Levels</button>
          <button type="button" onClick={async () => { try { await fetch('/api/auth/logout', { method: 'POST' }); } finally { window.location.href = '/login'; } }} className="flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[.04] px-3 text-xs font-semibold text-slate-400 hover:bg-white/[.08] hover:text-slate-200" title="Lock site">Logout</button>
        </div>
      </header>

      {message && <div className="flex items-start justify-between gap-3 border-b border-amber-400/30 px-2 py-2.5 text-xs text-amber-100"><span>{message}</span><button onClick={() => setMessage("")} aria-label="Dismiss">×</button></div>}

      <section className="kpi-grid grid grid-cols-2 lg:grid-cols-5">
        <div className={cardClass("px-3 py-2.5")}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-[9px] font-bold uppercase tracking-[.14em] text-slate-500">Current balance</p>
            <button type="button" onClick={() => { setCapitalAmount(""); setCapitalOpen(true); }} className="rounded-md border border-white/10 bg-white/[.04] px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-slate-300 hover:bg-white/[.08]">Manage</button>
          </div>
          <p className="mt-1.5 truncate text-lg font-semibold tracking-tight text-slate-100">{money(balance)}</p>
          <p className="mt-0.5 truncate text-[10px] text-slate-600">Capital {money(sandboxCapital)} {totalNet >= 0 ? "+" : "−"} {money(Math.abs(totalNet))} P&amp;L</p>
        </div>
        <Kpi label="Today's net P&L" value={money(netToday)} positive={netToday >= 0} hint={`${todayMetrics.length} completed trades`}/>
        <Kpi label="Win rate" value={`${winRate.toFixed(2)}%`} hint={`${wins} wins · ${metrics.length} total`}/>
        <Kpi label="Expectancy / trade" value={money(expectancy)} positive={expectancy >= 0} hint="Average net result"/>
        <div className={cardClass("col-span-2 flex items-center justify-between px-3 py-2.5 lg:col-span-1")}><div><p className="text-[10px] font-bold uppercase tracking-[.13em] text-slate-500">Guardrail</p><p className={`mt-1 text-sm font-semibold ${risk.status === "ALLOWED" && !dailyLocked ? "text-emerald-300" : "text-rose-300"}`}>{dailyLocked ? "DAILY LOSS LOCKED" : risk.status === "ALLOWED" ? "RISK CHECK CLEAR" : "ENTRY LOCKED"}</p></div><ShieldAlert className={dailyLocked || risk.status === "LOCKED" ? "text-rose-300" : "text-emerald-300"} size={19}/></div>
      </section>

      <section className="section-split grid xl:grid-cols-[.82fr_1.18fr]">
        <div className={cardClass("py-3 sm:py-4")}>
          <div className="mb-3 flex items-start justify-between"><div><SectionTitle icon={<ShieldAlert size={16}/>} title="Pre-trade risk" subtitle="Size the trade before opening Groww"/></div><span className="border border-white/[.12] px-2 py-1 text-[10px] text-slate-500">1% RISK CAP</span></div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
            <Field label="NSE symbol"><input value={riskStock} onChange={(e) => setRiskStock(e.target.value.toUpperCase())} className={inputClass}/></Field>
            <Field label="Side"><select value={riskSide} onChange={(e) => setRiskSide(e.target.value as TradeSide)} className={selectClass}><option>BUY</option><option>SELL</option></select></Field>
            <Field label="Entry price ₹"><input type="number" step="0.01" value={riskEntry} onChange={(e) => setRiskEntry(e.target.value)} placeholder="0.00" className={inputClass}/></Field>
            <Field label="Stop-loss ₹"><input type="number" step="0.01" value={riskStop} onChange={(e) => setRiskStop(e.target.value)} placeholder="Required" className={inputClass}/></Field>
          </div>
          <div className="metric-grid mt-3 grid grid-cols-2 sm:grid-cols-4">
            <MiniMetric label="Recommended qty" value={risk.maxSafeQty ? `${Number(risk.maxSafeQty).toFixed(2)} sh` : "—"} strong/>
            <MiniMetric label="Required 5× margin" value={risk.requiredMargin ? money(risk.requiredMargin) : "—"}/>
            <MiniMetric label="Est. round trip" value={risk.estimatedCharges ? money(risk.estimatedCharges) : "—"}/>
            <MiniMetric label="Breakeven" value={risk.breakevenPrice ? money(risk.breakevenPrice) : "—"}/>
          </div>
          <div className={`mt-3 flex items-center gap-2 border-y border-white/[.10] px-2 py-2 text-xs font-semibold ${risk.status === "ALLOWED" && !dailyLocked ? "text-emerald-300" : "text-rose-300"}`}>
            {risk.status === "ALLOWED" && !dailyLocked ? <Check size={15}/> : <ShieldAlert size={15}/>} {dailyLocked ? "Daily 2% loss cap breached" : risk.reason ?? `GO · max loss ${money(risk.perTradeRiskCap)} at stop`}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-600"><span>Capital <b className="text-slate-300">{money(sandboxCapital)}</b></span><button type="button" onClick={() => { setCapitalAmount(""); setCapitalOpen(true); }} className="rounded border border-white/10 bg-white/[.04] px-2 py-1 font-semibold text-slate-300 hover:bg-white/[.08]">Manage capital</button><span>· 1% risk / trade · 2% daily loss limit · NSE intraday charges per leg</span></div>
        </div>

        <div className={cardClass("py-3 sm:py-4")}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><SectionTitle icon={<CalendarDays size={16}/>} title="Daily plan & levels" subtitle="Saved per date · autosaves as you edit"/><div className="flex items-center gap-2"><span className="text-[10px] text-slate-500">{saveState}</span><input aria-label="Plan date" type="date" value={tradeDate} onChange={(e) => setTradeDate(e.target.value)} className={`${inputClass} w-[145px] text-xs`}/></div></div>
          <div className="mb-3 grid gap-3 sm:grid-cols-[.75fr_1.25fr]"><Field label="Nifty bias"><input value={plan.nifty_bias} onChange={(e) => setPlanValue("nifty_bias", e.target.value)} placeholder="Bullish / Bearish / Range" className={inputClass}/></Field><Field label="EOD lesson"><input value={plan.eod_lesson} onChange={(e) => setPlanValue("eod_lesson", e.target.value)} placeholder="One thing to remember tomorrow…" className={inputClass}/></Field></div>
          <div className="overflow-x-auto border-y border-white/[.12]"><table className="w-full min-w-[980px] text-left text-xs"><thead className="bg-white/[.025] text-[9px] uppercase tracking-wider text-slate-500"><tr>{["Stock", "PDH", "PDL", "PDC", "Ref VWAP", "If–then plan", "Notes", ""].map((v) => <th key={v} className="px-2 py-1.5 font-semibold">{v}</th>)}</tr></thead><tbody>{(plan.watchlist.length ? plan.watchlist : [blankWatch()]).map((row, i) => <tr key={i} className="border-t border-white/[.08]">
            <td className="px-1.5 py-1"><input value={row.stock} onChange={(e) => editWatch(i, "stock", e.target.value.toUpperCase())} placeholder="SYMBOL" className="w-[92px] rounded-md bg-transparent px-1.5 py-2 font-semibold text-slate-200 outline-none focus:bg-white/[.04]"/></td>
            {(["pdh", "pdl", "pdc", "ref_vwap"] as const).map((key) => <td key={key} className="px-1 py-1"><input type="text" inputMode="decimal" key={`${i}-${key}-${row[key] ?? "empty"}`} defaultValue={row[key] == null ? "" : Number(row[key]).toFixed(2)} onBlur={(e) => editWatch(i, key, e.target.value.trim())} placeholder="—" className="w-[80px] rounded-md bg-transparent px-1.5 py-2 tabular-nums font-medium text-slate-300 outline-none placeholder:text-slate-500 focus:bg-white/[.04]"/></td>)}
            <td className="px-1 py-1"><input value={row.plan} onChange={(e) => editWatch(i, "plan", e.target.value)} placeholder="Above PDH + VWAP…" className="w-full min-w-[220px] rounded-md bg-transparent px-1.5 py-2 text-slate-300 outline-none focus:bg-white/[.04]"/></td><td className="px-1 py-1"><input value={row.notes} onChange={(e) => editWatch(i, "notes", e.target.value)} placeholder="Context" className="w-[120px] rounded-md bg-transparent px-1.5 py-2 text-slate-400 outline-none focus:bg-white/[.04]"/></td><td className="px-1 py-1"><button onClick={() => setPlanValue("watchlist", [...plan.watchlist, blankWatch()])} className="rounded p-1 text-slate-600 hover:text-emerald-300" aria-label="Add watchlist row">+</button></td>
          </tr>)}</tbody></table></div>
          <div className="mt-3 flex items-center gap-3"><span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Discipline <b className="ml-1 text-slate-300">{Number(plan.discipline_score).toFixed(2)}/10</b></span><input type="range" min="0" max="10" step="0.01" value={plan.discipline_score} onChange={(e) => setPlanValue("discipline_score", Number(e.target.value))} className="h-1 w-full accent-emerald-400"/></div>
        </div>
      </section>

      <section className="section-split grid xl:grid-cols-[.88fr_1.12fr]">
        <div className={cardClass("py-3 sm:py-4")}>
          <div className="mb-3 flex items-center justify-between"><SectionTitle icon={<Sparkles size={16}/>} title={editingId ? "Edit trade" : "Quick trade logger"} subtitle="Manual entry or edit a synced Groww round trip"/>{editingId && <button onClick={() => { setEditingId(null); setForm(initialForm); }} className="text-[10px] text-slate-500 hover:text-white">Cancel</button>}</div>
          <form onSubmit={saveTrade} className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-4">
            <Field label="Stock"><input required value={form.stock} onChange={(e) => updateTradeForm("stock", e.target.value.toUpperCase())} placeholder="SAIL" className={inputClass}/></Field>
            <Field label="Side"><select value={form.side} onChange={(e) => updateTradeForm("side", e.target.value)} className={selectClass}><option>BUY</option><option>SELL</option></select></Field>
            <Field label="Qty"><input type="number" min="1" step="0.01" required value={form.qty} onChange={(e) => updateTradeForm("qty", e.target.value)} className={inputClass}/></Field>
            <Field label="Setup"><select value={form.setup_type} onChange={(e) => updateTradeForm("setup_type", e.target.value)} className={selectClass}>{setupOptions.map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Entry ₹"><input type="number" step=".01" required value={form.entry_price} onChange={(e) => updateTradeForm("entry_price", e.target.value)} className={inputClass}/></Field>
            <Field label="Exit ₹"><input type="number" step=".01" required value={form.exit_price} onChange={(e) => updateTradeForm("exit_price", e.target.value)} className={inputClass}/></Field>
            <Field label="Entry time"><input type="time" value={form.entry_time} onChange={(e) => updateTradeForm("entry_time", e.target.value)} className={inputClass}/></Field>
            <Field label="Exit time"><input type="time" value={form.exit_time} onChange={(e) => updateTradeForm("exit_time", e.target.value)} className={inputClass}/></Field>
            <Field label="Stop ₹"><input type="number" step=".01" value={form.planned_sl} onChange={(e) => updateTradeForm("planned_sl", e.target.value)} className={inputClass}/></Field>
            <Field label="Target ₹"><input type="number" step=".01" value={form.planned_target} onChange={(e) => updateTradeForm("planned_target", e.target.value)} className={inputClass}/></Field>
            <Field label="MAE ₹"><input type="number" step=".01" value={form.mae} onChange={(e) => updateTradeForm("mae", e.target.value)} className={inputClass}/></Field>
            <Field label="MFE ₹"><input type="number" step=".01" value={form.mfe} onChange={(e) => updateTradeForm("mfe", e.target.value)} className={inputClass}/></Field>
            <Field label="Mistake tag" className="col-span-2"><select value={form.mistake_tag} onChange={(e) => updateTradeForm("mistake_tag", e.target.value)} className={selectClass}>{mistakeOptions.map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Session"><select value={form.session_window} onChange={(e) => updateTradeForm("session_window", e.target.value)} className={selectClass}><option>Morning</option><option>Afternoon</option><option>Outside</option></select></Field>
            <label className="flex h-10 items-center gap-2 self-end rounded-lg border border-white/[.08] bg-[#0b1017] px-3 text-xs text-slate-300"><input type="checkbox" checked={form.rule_followed} onChange={(e) => updateTradeForm("rule_followed", e.target.checked)} className="accent-emerald-400"/>Rule followed</label>
            <Field label="Notes" className="col-span-2 sm:col-span-3"><input value={form.notes} onChange={(e) => updateTradeForm("notes", e.target.value)} placeholder="Context, execution notes…" className={inputClass}/></Field>
            <button type="submit" className="flex h-10 items-center justify-center gap-2 self-end rounded-lg bg-emerald-400 px-3 text-xs font-bold text-[#06241b] hover:bg-emerald-300"><Save size={14}/>{editingId ? "Update trade" : "Save trade"}</button>
          </form>
        </div>

        <div className={cardClass("py-3 sm:py-4")}>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2"><SectionTitle icon={<Activity size={16}/>} title="Trade journal" subtitle={`${shown.length} round trips · estimated Groww charges`}/><select value={filter} onChange={(e) => setFilter(e.target.value)} className={`${selectClass} w-[145px] text-xs`}><option value="selected">Selected date</option><option value="all">All dates</option></select></div>
          <div className="overflow-x-auto border-y border-white/[.12]"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-white/[.025] text-[9px] uppercase tracking-wider text-slate-500"><tr>{["Date / Stock", "Side · Qty", "Entry → Exit", "Gross", "Charges", "Net · R", "Mistake", ""].map((x) => <th key={x} className="px-2 py-1.5 font-semibold">{x}</th>)}</tr></thead><tbody>{shown.map(({ trade, ...item }) => <tr key={trade.id} className="border-t border-white/[.08] hover:bg-white/[.015]"><td className="px-2 py-2"><div className="font-semibold text-slate-200">{trade.stock}</div><div className="mt-0.5 text-[10px] text-slate-600">{formatDateDMY(trade.trade_date)}</div></td><td className="px-2 py-2"><span className={trade.side === "BUY" ? "text-emerald-300" : "text-rose-300"}>{trade.side}</span><span className="text-slate-500"> · {Number(trade.qty).toFixed(2)}</span></td><td className="px-2 py-2 text-slate-400">{money(Number(trade.entry_price))}<span className="px-1 text-slate-700">→</span>{money(Number(trade.exit_price))}<div className="mt-0.5 text-[10px] text-slate-600">{shortTime(trade.entry_time)} – {shortTime(trade.exit_time)}</div></td><td className={`px-2 py-2 ${item.grossPnl >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{money(item.grossPnl)}</td><td className="px-2 py-2 text-slate-500">{money(item.totalCharges)}</td><td className={`px-2 py-2 font-semibold ${item.netPnl >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{money(item.netPnl)}<div className="text-[10px] font-normal text-slate-600">{item.actualR.toFixed(2)}R</div></td><td className="px-2 py-2"><span className={`px-1.5 py-1 text-[9px] ${trade.mistake_tag === "Clean Execution" ? "bg-emerald-400/[.08] text-emerald-300" : "bg-amber-400/[.08] text-amber-200"}`}>{trade.mistake_tag}</span></td><td className="px-2 py-2"><button onClick={() => editTrade(trade)} className="px-1.5 py-1 text-[10px] text-slate-500 hover:bg-white/[.06] hover:text-white">Edit</button></td></tr>)}{shown.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-xs text-slate-600">{loading ? "Loading journal…" : "No trades for this date. Log one or sync Groww."}</td></tr>}</tbody></table></div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[.04]"><div className="flex h-full"><span className="h-full bg-rose-400" style={{ width: `${Math.abs(ruleBreakLoss) + Math.max(0, cleanNet) ? Math.abs(ruleBreakLoss) / (Math.abs(ruleBreakLoss) + Math.max(0, cleanNet)) * 100 : 0}%` }}/><span className="h-full flex-1 bg-emerald-400"/></div></div><div className="mt-2 grid grid-cols-2 gap-2"><div className="rounded-lg bg-rose-400/[.06] px-3 py-2"><p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Rule break loss</p><p className="mt-1 text-sm font-semibold text-rose-300">{money(ruleBreakLoss)}</p></div><div className="rounded-lg bg-emerald-400/[.06] px-3 py-2"><p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Clean trade net</p><p className="mt-1 text-sm font-semibold text-emerald-300">{money(cleanNet)}</p></div></div>
        </div>
      </section>
      <footer className="mt-2 border-t border-white/[.14] py-4 text-[11px] text-slate-500">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-slate-700">Groww Cockpit</span>
            <span className="text-slate-400">•</span>
            <span>© 2026. All rights reserved.</span>
            <span className="hidden text-slate-400 sm:inline">•</span>
            <span className="text-slate-500">Built for personal intraday trading discipline.</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Read-only Groww sync</span>
            <span className="text-slate-400">•</span>
            <span className={loading ? "text-slate-500" : clientReady ? "text-emerald-700 font-medium" : "text-amber-700 font-medium"}>{loading ? "Connecting…" : clientReady ? "Supabase connected" : "Supabase setup required"}</span>
          </div>
        </div>
      </footer>
    </div>

    {capitalOpen && <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Manage capital">
      <button aria-label="Close capital manager" className="absolute inset-0 bg-[#05080d]/70 backdrop-blur-sm" onClick={() => setCapitalOpen(false)} />
      <div className="relative w-full max-w-[420px] overflow-hidden rounded-2xl border border-emerald-400/20 bg-[#0b1219]/95 shadow-[0_0_0_1px_rgba(52,211,153,.08),0_24px_80px_rgba(0,0,0,.55)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />
        <div className="flex items-center justify-between border-b border-white/[.08] px-4 py-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-emerald-300">Capital management</p>
            <h3 className="mt-1 text-lg font-semibold tracking-tight text-slate-100">Trading capital</h3>
          </div>
          <button type="button" onClick={() => setCapitalOpen(false)} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-white/[.06] hover:text-slate-200" aria-label="Close"><X size={16}/></button>
        </div>
        <div className="space-y-4 px-4 py-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/[.08] bg-white/[.03] px-3 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Capital</p>
              <p className="mt-1 text-lg font-semibold text-slate-100">{money(sandboxCapital)}</p>
            </div>
            <div className="rounded-xl border border-white/[.08] bg-white/[.03] px-3 py-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Current balance</p>
              <p className={`mt-1 text-lg font-semibold ${balance >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{money(balance)}</p>
              <p className="mt-1 text-[10px] text-slate-600">Capital {totalNet >= 0 ? "+" : "−"} {money(Math.abs(totalNet))} P&amp;L</p>
            </div>
          </div>
          <label className="grid gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[.12em] text-slate-500">Amount ₹</span>
            <input type="number" min="0" step="0.01" value={capitalAmount} onChange={(e) => setCapitalAmount(e.target.value)} placeholder="Enter amount" className={inputClass} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { const amount = Number(capitalAmount); if (!Number.isFinite(amount) || amount <= 0) return; setSandboxCapital((c) => Math.round((c + amount) * 100) / 100); setCapitalAmount(""); }} className="flex h-10 items-center justify-center rounded-lg bg-emerald-400 px-3 text-xs font-bold text-[#06241b] hover:bg-emerald-300">Add funds</button>
            <button type="button" onClick={() => { const amount = Number(capitalAmount); if (!Number.isFinite(amount) || amount <= 0) return; setSandboxCapital((c) => Math.max(0, Math.round((c - amount) * 100) / 100)); setCapitalAmount(""); }} className="flex h-10 items-center justify-center rounded-lg border border-rose-400/20 bg-rose-400/10 px-3 text-xs font-bold text-rose-200 hover:bg-rose-400/15">Withdraw</button>
          </div>
          <div className="flex items-center justify-between border-t border-white/[.08] pt-3 text-[10px] text-slate-500">
            <span>Synced across devices (Supabase).</span>
            <button type="button" onClick={() => { setSandboxCapital(0); setCapitalAmount(""); }} className="text-slate-400 hover:text-slate-200">Reset to ₹0</button>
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
        <div className="relative w-full max-w-[420px] overflow-hidden rounded-2xl border border-emerald-400/20 bg-[#0b1219]/95 shadow-[0_0_0_1px_rgba(52,211,153,.08),0_24px_80px_rgba(0,0,0,.55)]">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />
          <div className="flex items-center justify-between border-b border-white/[.08] px-4 py-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-emerald-300">Trading calendar</p>
              <h3 className="mt-1 text-lg font-semibold tracking-tight text-slate-100">{monthLabel}</h3>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => shiftMonth(-1)} className="grid size-8 place-items-center rounded-lg border border-white/10 bg-white/[.04] text-slate-300 hover:bg-white/[.08]" aria-label="Previous month"><ChevronLeft size={16}/></button>
              <button type="button" onClick={() => { const [y, m] = today.split("-").map(Number); setCalendarMonth(new Date(Date.UTC(y, m - 1, 1))); }} className="h-8 rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-2.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-400/15">Today</button>
              <button type="button" onClick={() => shiftMonth(1)} className="grid size-8 place-items-center rounded-lg border border-white/10 bg-white/[.04] text-slate-300 hover:bg-white/[.08]" aria-label="Next month"><ChevronRight size={16}/></button>
              <button type="button" onClick={() => setCalendarOpen(false)} className="ml-1 grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-white/[.06] hover:text-slate-200" aria-label="Close"><X size={16}/></button>
            </div>
          </div>
          <div className="px-4 py-4">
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
  const color = positive === undefined ? "text-slate-100" : positive ? "text-emerald-300" : "text-rose-300";
  return <div className={cardClass("px-3 py-2.5")}><p className="text-[9px] font-bold uppercase tracking-[.14em] text-slate-500">{label}</p><p className={`mt-1.5 truncate text-lg font-semibold tracking-tight ${color}`}>{value}</p><p className="mt-0.5 truncate text-[10px] text-slate-600">{hint}</p></div>;
}
function SectionTitle({ icon, title, subtitle }: { icon: ReactNode; title: string; subtitle: string }) {
  return <div className="flex items-start gap-2.5"><div className="mt-0.5 text-emerald-300">{icon}</div><div><h2 className="text-sm font-semibold text-slate-100">{title}</h2><p className="mt-1 text-[10px] text-slate-500">{subtitle}</p></div></div>;
}
function MiniMetric({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className="min-w-0 px-1"><p className="truncate text-[9px] uppercase tracking-wide text-slate-600">{label}</p><p className={`mt-1 truncate text-xs ${strong ? "font-bold text-emerald-300" : "font-medium text-slate-200"}`}>{value}</p></div>;
}
