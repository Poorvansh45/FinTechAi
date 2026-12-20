"use client";

import React, { useState, useEffect, useCallback, useContext, useMemo } from "react";
import Link from "next/link";
import {
  Landmark, Search, AlertCircle, Bookmark, Sparkles,
  ExternalLink, TrendingUp, ChevronDown,
  ArrowUp, ArrowDown, ChevronsUpDown, ChevronRight, RefreshCw,
} from "lucide-react";
import { screenerService } from "@/services/screenerService";
import AddToWatchlistModal from "@/components/watchlists/AddToWatchlistModal";
import { ScannerContext } from "../context";
import { SignalBadge, ExplainPanel, StrategyFooter } from "@/components/screener/QuantLab";
import { EquityCurveChart } from "@/components/screener/EquityCurveChart";
import { EMPTY_RANGE } from "@/components/screener/filters";
import { IPO_VINTAGE_TERMS, IPO_VINTAGE_FAQS } from "@/lib/screener/quantContent";

/** Stocks priced below this get a "Risky" tag — low-priced, thinly traded names swing hardest. */
const RISKY_PRICE = 200;

const HORIZONS = [7, 15, 30, 60, 90] as const;
/** Two completely separate views. "Live" is the opportunity list — setups whose
 *  trigger is recent enough to still act on. "Track record" is history only:
 *  stopped-out trades and triggers too old to enter. They are deliberately NOT
 *  a dropdown on one list, because mixing them is what made a months-old
 *  trigger look like a fresh opportunity. */
type View = "live" | "history";

const fmtPct = (v?: number | null, sign = true) =>
  v == null ? "—" : `${sign && v > 0 ? "+" : ""}${v}%`;

/** Risk is the number most likely to hurt someone sizing a position, so it is
 *  colour-scaled rather than rendered as plain text. */
const riskTone = (r?: number | null) => {
  if (r == null) return "text-neutral-500";
  if (r <= 10) return "text-positive-400";
  if (r <= 20) return "text-warning-400";
  return "text-negative-400 font-bold";
};

const statusTone = (s?: string) =>
  s === "stopped" ? "bg-negative-500/15 text-negative-300 border-negative-500/30"
    : s === "expired" ? "bg-neutral-700/40 text-neutral-400 border-neutral-600/40"
      : "bg-brand-500/15 text-brand-300 border-brand-500/30";

/** Freshness of a live trigger — today reads strongest, fading toward the edge
 *  of the 30-session window. */
const freshTone = (d?: number | null) => {
  if (d == null) return "text-neutral-500";
  if (d <= 1) return "text-positive-400 font-bold";
  if (d <= 5) return "text-brand-300";
  if (d <= 15) return "text-neutral-300";
  return "text-warning-400";
};

const freshLabel = (d?: number | null) =>
  d == null ? "—" : d === 0 ? "today" : d === 1 ? "1d ago" : `${d}d ago`;

const returnTone = (v?: number | null) =>
  v == null ? "text-neutral-500" : v >= 0 ? "text-positive-400" : "text-negative-400";

function buildRationale(s: any): string {
  return (
    `${s.symbol} first traded on ${s.listing_date} with an opening range of ₹${s.opening_low}–₹${s.opening_high}. ` +
    `On ${s.trigger_date} it closed at ₹${s.entry}, clearing that opening high by ${s.breakout_strength_pct}% — the entry trigger. ` +
    `The stop sits at the opening low of ₹${s.stop_loss}, which is ${s.risk_pct}% below entry. ` +
    `There is no price target: the position exits at the stop, or on the clock at 7/15/30/60/90 sessions.`
  );
}

/** Proportion bar behind a table cell — lets a column of percentages be compared
 *  by eye instead of read one number at a time. */
function MiniBar({ pct, tone }: { pct: number | null | undefined; tone: string }) {
  const w = Math.max(0, Math.min(100, Number(pct) || 0));
  return (
    <div className="mt-0.5 h-[3px] w-full overflow-hidden rounded-full bg-neutral-800">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${w}%` }} />
    </div>
  );
}

function StudyPanel({ study }: { study: any }) {
  const [open, setOpen] = useState(false);
  if (!study) return null;
  const e = study.equity || {};
  const headline = study.by_horizon?.find((r: any) => r.horizon === study.headline_horizon);

  return (
    <div className="rounded-xl border border-neutral-800/80 bg-neutral-900/40 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
      >
        <TrendingUp size={14} className="text-brand-400 flex-shrink-0" />
        <span className="text-[11px] font-bold text-neutral-300">
          Historical Study — {study.triggered} trades since {study.sample_start}
        </span>
        <ChevronDown size={14} className={`ml-auto text-neutral-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="border-t border-neutral-800/60 p-4 space-y-5">
          {/* Headline row — every figure below is a historical outcome, not a forecast */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <span className="block text-[11px] text-neutral-500">₹1,00,000 became</span>
              <span className="block font-mono text-lg font-bold text-foreground">
                ₹{Number(e.final_equity ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
              </span>
              <span className="block text-[11px] text-neutral-500">
                {fmtPct(e.total_return_pct)} over the whole sample
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-neutral-500">Trades won</span>
              <span className="block font-mono text-lg font-bold text-foreground">{headline?.win_rate ?? "—"}%</span>
              <span className="block text-[11px] text-neutral-500">{e.trades} trades @ {study.headline_horizon} sessions</span>
            </div>
            <div>
              <span className="block text-[11px] text-neutral-500">Median trade</span>
              <span className={`block font-mono text-lg font-bold ${returnTone(headline?.median_return_pct)}`}>
                {fmtPct(headline?.median_return_pct)}
              </span>
              <span className="block text-[11px] text-neutral-500">mean {fmtPct(headline?.mean_return_pct)}</span>
            </div>
            <div>
              <span className="block text-[11px] text-neutral-500">Worst fall</span>
              <span className="block font-mono text-lg font-bold text-negative-400">{e.max_drawdown_pct}%</span>
              <span className="block text-[11px] text-neutral-500">from a previous high</span>
            </div>
          </div>

          {/* The single most important caveat — stated, not buried */}
          {headline && headline.median_return_pct != null && headline.median_return_pct < 0 && (
            <div className="rounded-xl border border-warning-500/25 bg-warning-500/[0.06] px-3 py-2 text-[11px] text-warning-200">
              The <strong>median trade loses money</strong> ({fmtPct(headline.median_return_pct)}) while the mean is
              positive ({fmtPct(headline.mean_return_pct)}) — the total above comes from a minority of large winners,
              not from the typical trade. Skipping signals would likely miss them.
            </div>
          )}

          <div>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="text-[11px] text-neutral-500">
                Account value — ₹{Number(e.position_size ?? 0).toLocaleString("en-IN")} per trade, {e.slots} positions, no compounding
              </span>
              <span className="flex-shrink-0 text-[11px] text-neutral-500">hover to inspect a trade</span>
            </div>
            <EquityCurveChart
              curve={e.curve || []}
              startingCapital={Number(e.starting_capital ?? 100000)}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="text-neutral-500">
                  <th className="py-1 text-left font-medium">Hold</th>
                  <th className="py-1 text-right font-medium">Trades</th>
                  <th className="py-1 text-right font-medium">Won</th>
                  <th className="py-1 text-right font-medium">Median</th>
                  <th className="py-1 text-right font-medium">Mean</th>
                  <th className="py-1 text-right font-medium">Stopped</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {(study.by_horizon || []).map((r: any) => {
                  // The headline figures above are quoted at one horizon — mark
                  // which row they came from rather than making the reader
                  // match numbers by hand.
                  const isHeadline = r.horizon === study.headline_horizon;
                  return (
                    <tr
                      key={r.horizon}
                      className={`border-t border-neutral-850 transition-colors hover:bg-foreground/[0.03] ${
                        isHeadline ? "bg-brand-500/[0.06]" : ""
                      }`}
                    >
                      <td className="py-1 text-left">
                        <span className={isHeadline ? "font-bold text-brand-300" : "text-neutral-300"}>
                          {r.horizon}d
                        </span>
                        {isHeadline && (
                          <span className="ml-1.5 rounded border border-brand-500/30 bg-brand-500/10 px-1 py-px text-[11px] font-sans font-bold text-brand-300">
                            shown above
                          </span>
                        )}
                      </td>
                      <td className="py-1 text-right text-neutral-400">{r.trades}</td>
                      <td className="w-[70px] py-1 text-right text-neutral-300">
                        {r.win_rate}%
                        <MiniBar pct={r.win_rate} tone="bg-brand-500/60" />
                      </td>
                      <td className={`py-1 text-right ${returnTone(r.median_return_pct)}`}>{fmtPct(r.median_return_pct)}</td>
                      <td className={`py-1 text-right ${returnTone(r.mean_return_pct)}`}>{fmtPct(r.mean_return_pct)}</td>
                      <td className="w-[70px] py-1 text-right text-negative-400">
                        {r.stopped_pct}%
                        <MiniBar pct={r.stopped_pct} tone="bg-negative-500/50" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Per-year rows ship WITH the headline on purpose — they are what show
              how much the aggregate moves depending on when you sample. */}
          <div>
            <span className="mb-1 block text-[11px] text-neutral-500">
              By year (at {study.headline_horizon} sessions) — the aggregate is not stable
            </span>
            <div className="flex flex-wrap gap-2">
              {(study.per_year || []).map((y: any) => (
                <div
                  key={y.year}
                  className="min-w-[104px] rounded-lg border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 transition-colors hover:border-neutral-700 hover:bg-neutral-900"
                  title={`${y.year}: ${y.trades} trades, ${y.win_rate}% won, median ${fmtPct(y.median_return_pct)}`}
                >
                  <span className="block text-[11px] text-neutral-500">{y.year} · {y.trades}t</span>
                  <span className="block font-mono text-xs text-neutral-300">
                    {y.win_rate}% won · <span className={returnTone(y.median_return_pct)}>{fmtPct(y.median_return_pct)}</span>
                  </span>
                  <MiniBar pct={y.win_rate} tone="bg-brand-500/60" />
                </div>
              ))}
            </div>
          </div>

          <ul className="space-y-1 border-t border-neutral-800/60 pt-3">
            {(study.caveats || []).map((c: string, i: number) => (
              <li key={i} className="text-[11px] leading-relaxed text-neutral-500">• {c}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function IPOVintagePage() {
  const [stocks, setStocks] = useState<any[]>([]);
  const [study, setStudy] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cacheEmpty, setCacheEmpty] = useState(false);

  const [view, setView] = useState<View>("live");   // opportunity list by default
  const historyStatus = "history";  // history | stopped | expired
  const freshness = "";   // max_days_since_trigger — no filter UI; full 30-session window
  const horizon = "15";   // 15, not 7 — see the API docstring
  const [sortBy, setSortBy] = useState("days_since_trigger");
  const [sortKey, setSortKey] = useState<string>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const price = EMPTY_RANGE;
  const ret = EMPTY_RANGE;
  const risk = EMPTY_RANGE;
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [liveCount, setLiveCount] = useState<number | null>(null);
  const [histCount, setHistCount] = useState<number | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedStock, setSelectedStock] = useState<any>(null);


  const { registerData, registerRefresh } = useContext(ScannerContext);

  useEffect(() => { registerData(stocks); }, [stocks, registerData]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await screenerService.getIpoVintageStudy();
        if (!cancelled && res.data?.success) setStudy(res.data.data);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, []);

  const runScan = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, any> = {
        horizon: Number(horizon),
        // Status is driven by the view, never by a stray filter — the live list
        // must not be able to show a stale trigger.
        status: view === "live" ? "live" : historyStatus,
        sort_by: view === "live" ? sortBy : (sortBy === "days_since_trigger" ? "confidence" : sortBy),
      };
      if (view === "live" && freshness) params.max_days_since_trigger = Number(freshness);
      if (price.min !== null) params.price_min = price.min;
      if (price.max !== null) params.price_max = price.max;
      if (ret.min !== null) params.min_return = ret.min;
      if (ret.max !== null) params.max_return = ret.max;
      if (risk.max !== null) params.max_risk = risk.max;

      const res = await screenerService.getIpoVintage(params);
      if (res.data?.success) {
        setStocks(res.data.data);
        setCacheEmpty(!!res.data.cache_empty);
      } else {
        setError(res.data?.error || "Failed to query signals");
      }
    } catch (err: any) {
      setError(err?.message || "FastAPI connection failed");
    } finally {
      setLoading(false);
    }
  }, [view, historyStatus, freshness, horizon, sortBy, price, ret, risk]);

  // Bucket counts for the view toggle — one cheap call each on mount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [l, h] = await Promise.all([
          screenerService.getIpoVintage({ status: "live" }),
          screenerService.getIpoVintage({ status: "history" }),
        ]);
        if (cancelled) return;
        if (l.data?.success) setLiveCount(l.data.count);
        if (h.data?.success) setHistCount(h.data.count);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { runScan(); }, 350);
    return () => clearTimeout(t);
  }, [runScan]);

  useEffect(() => { registerRefresh(() => { runScan(); }); }, [registerRefresh, runScan]);

  const handleOpenWatchlist = (s: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedStock({ symbol: s.symbol, company_name: s.company_name, price: s.cmp });
    setIsModalOpen(true);
  };

  const handleSort = (key: string) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "symbol" || key === "risk" ? "asc" : "desc");
    }
  };

  // Header cell. A plain function (not a component) so the sort button keeps
  // keyboard focus across re-renders.
  const th = (col: string, label: string, align: "left" | "right" | "center" = "right", extra = "") => {
    const active = sortKey === col;
    const Icon = !active ? ChevronsUpDown : sortDir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th
        scope="col"
        aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
        className={`px-4 py-2.5 text-label font-medium ${
          align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left"
        } ${extra}`}
      >
        <button
          type="button"
          onClick={() => handleSort(col)}
          className={`inline-flex items-center gap-1 rounded transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            active ? "text-foreground" : "text-neutral-400"
          }`}
        >
          {label}
          <Icon size={12} aria-hidden className={active ? "text-brand-400" : "opacity-40"} />
        </button>
      </th>
    );
  };

  const filtered = useMemo(() => {
    let rows = stocks;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        (s) =>
          s.symbol?.toLowerCase().includes(q) ||
          (s.company_name || "").toLowerCase().includes(q)
      );
    }
    return [...rows].sort((a, b) => {
      let av: any = 0, bv: any = 0;
      if (sortKey === "symbol") {
        av = a.symbol || "";
        bv = b.symbol || "";
      } else if (sortKey === "date") {
        if (view === "live") {
          av = a.days_since_trigger ?? 999;
          bv = b.days_since_trigger ?? 999;
          return sortDir === "asc" ? av - bv : bv - av;
        } else {
          av = a.listing_date || "";
          bv = b.listing_date || "";
        }
      } else if (sortKey === "entry") {
        av = a.entry ?? 0;
        bv = b.entry ?? 0;
      } else if (sortKey === "stop") {
        av = a.stop_loss ?? 0;
        bv = b.stop_loss ?? 0;
      } else if (sortKey === "risk") {
        av = a.risk_pct ?? 0;
        bv = b.risk_pct ?? 0;
      } else if (sortKey === "cmp") {
        av = a.cmp ?? 0;
        bv = b.cmp ?? 0;
      } else if (sortKey === "return") {
        av = a.unrealized_return_pct ?? 0;
        bv = b.unrealized_return_pct ?? 0;
      } else if (sortKey === "horizon") {
        av = a.selected_horizon_return_pct ?? -999;
        bv = b.selected_horizon_return_pct ?? -999;
      } else if (sortKey === "max_dd") {
        av = a.max_drawdown_pct ?? 0;
        bv = b.max_drawdown_pct ?? 0;
      } else if (sortKey === "confidence") {
        av = a.confidence ?? 0;
        bv = b.confidence ?? 0;
      } else if (sortKey === "outcome") {
        if (view === "live") {
          av = a.sessions_left_in_window ?? 0;
          bv = b.sessions_left_in_window ?? 0;
        } else {
          av = a.setup_status || "";
          bv = b.setup_status || "";
        }
      }

      if (typeof av === "string") {
        return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return sortDir === "asc" ? av - bv : bv - av;
    });
  }, [stocks, search, sortKey, sortDir, view]);

  return (
    <div className="space-y-6">
      {/* ── Header ────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-brand-500/10 border border-brand-500/25 text-brand-400">
              <Landmark size={12} />
            </span>
            <span className="text-xs font-bold text-brand-400">Proprietary Strategy</span>
          </div>
          <h1 className="text-title text-foreground">IPO Vintage</h1>
          <p className="text-sm text-neutral-400 max-w-2xl">
            Recent IPO listings, tracked from their debut session, with post-listing performance
            across standard holding periods.
          </p>
        </div>
        <div className="flex shrink-0 items-baseline gap-2 sm:border-l sm:border-neutral-800 sm:pl-4" aria-live="polite">
          <span className="text-label text-neutral-400">{view === "live" ? "Live setups" : "Past trades"}</span>
          <span className="font-mono text-heading tabular-nums text-foreground">{loading ? "…" : filtered.length}</span>
        </div>
      </div>

      {/* ── View toggle: two ISOLATED lists, not a filter on one list ────── */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="inline-flex rounded-xl border border-neutral-800 bg-neutral-900/60 p-1">
          <button
            type="button"
            onClick={() => { setView("live"); setSortBy("days_since_trigger"); setSortKey("date"); setSortDir("asc"); setExpanded(null); }}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
              view === "live"
                ? "bg-primary text-primary-foreground shadow"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            Live Setups{liveCount != null && ` (${liveCount})`}
          </button>
          <button
            type="button"
            onClick={() => { setView("history"); setSortBy("confidence"); setSortKey("date"); setSortDir("desc"); setExpanded(null); }}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
              view === "history"
                ? "bg-neutral-700 text-foreground shadow"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            Track Record{histCount != null && ` (${histCount})`}
          </button>
        </div>
        <p className="text-[11px] text-neutral-500 sm:ml-2">
          {view === "live"
            ? `Triggered within the last ${30} sessions and not stopped out — these are the only ones you could still act on.`
            : "Closed or stale trades kept strictly out of the live list: stopped out, or triggered too long ago to enter."}
        </p>
        <div className="flex items-center gap-2 sm:ml-auto">
          <div className="relative w-full sm:w-64">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" aria-hidden />
            <input
              type="text"
              aria-label="Search symbol or company"
              placeholder="Search symbol or company…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-lg border border-neutral-800 bg-neutral-950 pl-9 pr-3 text-sm text-foreground placeholder-neutral-500 transition-colors focus:border-brand-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={runScan}
            disabled={loading}
            aria-label="Refresh results"
            title="Refresh results"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-700 text-neutral-300 transition-colors hover:border-neutral-500 hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : undefined} aria-hidden />
          </button>
        </div>
      </div>

      {/* ── Permanent honest framing — not dismissible. Figures come from the
          study itself so this note can never drift out of date. ─────────── */}
      <div className="rounded-xl border border-warning-500/25 bg-warning-500/[0.05] px-4 py-3 text-[11px] leading-relaxed text-warning-200">
        <strong className="text-warning-200">Historical breakout study, not a recommendation.</strong>{" "}
        Stops on this setup are wide — median risk to stop is
        {study?.median_risk_pct != null ? ` about ${study.median_risk_pct}%` : " typically over 10%"}.
        {study?.by_horizon?.length ? (
          <> Across {study.triggered} historical trades, win rate ran{" "}
            {Math.min(...study.by_horizon.map((r: any) => r.win_rate ?? 100))}–
            {Math.max(...study.by_horizon.map((r: any) => r.win_rate ?? 0))}% depending on holding period, and the
            median trade was negative at most horizons</>
        ) : (
          <> Backtested win rate ran roughly 29–50% depending on holding period</>
        )}
        {" "}— returns were concentrated in a small number of trades. Past IPO cycles were unusually strong;
        results may not persist.
      </div>

      {/* ── Historical study (the proof panel) ───────────────────── */}
      <StudyPanel study={study} />

      {error && (
        <div className="bg-negative-500/10 border border-negative-500/30 rounded-xl p-4 flex items-start gap-3 text-negative-400 text-sm">
          <AlertCircle className="flex-shrink-0 mt-0.5" size={16} />
          <div><h4 className="font-semibold">Scanner Error</h4><p className="opacity-80 mt-0.5">{error}</p></div>
        </div>
      )}

      {/* ── Results table ─────────────────────────────────────────── */}
      {loading && filtered.length === 0 ? (
        <div className="space-y-2">
          {[...Array(8)].map((_, i) => <div key={i} className="h-11 rounded-lg bg-neutral-900/40 animate-pulse" />)}
        </div>
      ) : filtered.length === 0 && cacheEmpty ? (
        <div className="flex flex-col items-center py-20 text-center space-y-3 bg-neutral-900/20 border border-neutral-800/60 rounded-xl">
          <Landmark size={40} className="text-neutral-600" />
          <p className="text-neutral-400 font-semibold text-base">No IPO Vintage setups yet</p>
          <p className="text-neutral-500 text-xs max-w-sm">
            Listings are auto-detected from price history — run a full scan to populate this scanner.
          </p>
          <Link href="/screener" className="mt-2 inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm px-5 py-2.5 rounded-xl transition-all">
            Go to Overview &amp; Run Full Scan
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center py-20 text-center space-y-3 bg-neutral-900/20 border border-neutral-800/60 rounded-xl">
          <Landmark size={40} className="text-neutral-600" />
          {view === "live" ? (
            <>
              <p className="text-neutral-400 font-semibold text-base">No live setups right now</p>
              <p className="text-neutral-500 text-xs max-w-md">
                Nothing has broken above its opening-candle high in the last 30 sessions (or the ones that did
                have since stopped out). That is a normal state — new listings trigger in clusters. Past trades
                are in the Track Record tab.
              </p>
            </>
          ) : (
            <>
              <p className="text-neutral-400 font-semibold text-base">No past trades match these filters</p>
              <p className="text-neutral-500 text-xs max-w-sm">Try widening the risk or confidence range, or hit Reset.</p>
            </>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800 bg-neutral-900">
          <table className="w-full min-w-[980px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-800 bg-neutral-950/50">
                {th("symbol", "Symbol", "left", "sticky left-0 z-[1] bg-neutral-950")}
                {th("date", view === "live" ? "Triggered" : "Listed", "left")}
                {th("entry", "Entry")}
                {th("stop", "Stop")}
                {th("risk", "Risk")}
                {th("cmp", "CMP")}
                {th("return", view === "live" ? "Since entry" : "Final")}
                {th("horizon", `@${horizon}d`)}
                {th("max_dd", "Max DD")}
                {th("outcome", view === "live" ? "Window" : "Outcome", "center")}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/70">
              {filtered.map((s) => {
                const left = Number(s.sessions_left_in_window) || 0;
                                return (
                  <React.Fragment key={s.symbol}>
                    <tr className="bg-neutral-900 transition-colors hover:bg-neutral-800/60">
                      <td className="relative sticky left-0 z-[1] bg-inherit py-3 pl-12 pr-4">
                        {view === "live" && s.days_since_trigger != null && s.days_since_trigger <= 3 && (
                          <span className="pointer-events-none absolute left-0 top-0 h-10 w-10 overflow-hidden" aria-label="New trigger">
                            <span className="absolute -left-[28px] top-[7px] w-[90px] -rotate-45 bg-positive-500 py-px text-center text-2xs font-bold uppercase tracking-wide text-white shadow-sm">
                              New
                            </span>
                          </span>
                        )}
                        {Number(s.cmp) > 0 && Number(s.cmp) < RISKY_PRICE && (
                          <span
                            title={`Trades below ₹${RISKY_PRICE} — low-priced stocks swing harder and are thinly traded`}
                            className="absolute right-2 top-0 inline-flex items-center gap-0.5 rounded-b-md bg-warning-500 px-1.5 pb-0.5 pt-px text-2xs font-bold uppercase tracking-wide text-white shadow-sm"
                          >
                            <Bookmark size={9} className="fill-current" aria-hidden />
                            Risky
                          </span>
                        )}
                        <div className="flex items-center gap-2">
                          <div className="min-w-0">
                            <span className="block font-semibold text-foreground">{s.symbol}</span>
                            <span className="block max-w-[170px] truncate text-caption text-neutral-400">{s.company_name}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {view === "live" ? (
                          <>
                            <span className={`block font-medium ${freshTone(s.days_since_trigger)}`}>
                              {freshLabel(s.days_since_trigger)}
                            </span>
                            <span className="block font-mono text-caption tabular-nums text-neutral-400">{s.trigger_date}</span>
                          </>
                        ) : (
                          <span className="font-mono tabular-nums text-neutral-300">{s.listing_date}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-foreground">₹{s.entry}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-neutral-400">₹{s.stop_loss}</td>
                      <td className={`px-4 py-3 text-right font-mono tabular-nums ${riskTone(s.risk_pct)}`}>{s.risk_pct}%</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-neutral-200">₹{s.cmp}</td>
                      <td className={`px-4 py-3 text-right font-mono font-medium tabular-nums ${returnTone(s.unrealized_return_pct)}`}>
                        {fmtPct(s.unrealized_return_pct)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono tabular-nums ${returnTone(s.selected_horizon_return_pct)}`}>
                        {s.selected_horizon_status === "pending"
                          ? <span className="font-sans text-neutral-400">pending</span>
                          : fmtPct(s.selected_horizon_return_pct)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-negative-400">{fmtPct(s.max_drawdown_pct, false)}</td>
                      <td className="px-4 py-3">
                        {view === "live" ? (
                          <div className="mx-auto w-20">
                            <span className={`block text-center text-caption font-medium ${left <= 5 ? "text-warning-400" : "text-neutral-200"}`}>
                              {left}d left
                            </span>
                            <div className="mt-1 h-1 overflow-hidden rounded-full bg-neutral-800">
                              <div
                                className={`h-full rounded-full ${left <= 5 ? "bg-warning-500" : "bg-brand-500"}`}
                                style={{ width: `${Math.max(0, Math.min(100, (left / 30) * 100))}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="text-center">
                            <span className={`inline-block rounded-md border px-2 py-0.5 text-caption font-medium ${statusTone(s.setup_status)}`}>
                              {s.setup_status === "expired" ? "ran its course" : s.setup_status}
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>

                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <StrategyFooter terms={IPO_VINTAGE_TERMS} faqs={IPO_VINTAGE_FAQS} accent="blue" />

      {selectedStock && (
        <AddToWatchlistModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          symbol={selectedStock.symbol}
          companyName={selectedStock.company_name}
          sourceModule="IPO Vintage Scanner"
          currentPrice={selectedStock.price}
        />
      )}
    </div>
  );
}
