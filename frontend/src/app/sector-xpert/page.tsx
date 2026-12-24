"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, ChevronDown, Loader2, Search } from "lucide-react";
import { useTheme } from "next-themes";
import { SECTOR_XPERT_BADGE } from "@/components/layout/nav-config";
import { AreaSeries, ColorType, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import {
  sectorXpertService,
  type McapBucket,
  type SectorOverview,
  type SectorStock,
  type SeriesPoint,
} from "@/services/sectorXpertService";

// ── Helpers ───────────────────────────────────────────────────────────────────

type Period = "1M" | "3M" | "6M" | "1Y" | "3Y";
const LIST_PERIODS: Period[] = ["1M", "3M", "1Y", "3Y"];
const KPI_PERIODS: { key: Period; label: string }[] = [
  { key: "1M", label: "1 month" },
  { key: "3M", label: "3 months" },
  { key: "6M", label: "6 months" },
  { key: "1Y", label: "1 year" },
  { key: "3Y", label: "3 years" },
];
const TABLE_PERIODS: Period[] = ["1M", "3M", "6M", "1Y", "3Y"];
// Columns that only fit on wider screens (phones, and the narrow side column at 1024-1279px).
const LIST_HIDE: Partial<Record<Period, string>> = { "3Y": "max-sm:hidden lg:max-xl:hidden" };
const TABLE_HIDE: Partial<Record<Period, string>> = {
  "6M": "max-md:hidden",
  "3Y": "max-md:hidden lg:max-xl:hidden",
};

const MCAP_ORDER: McapBucket[] = ["Large", "Mid", "Small", "Micro", "Unknown"];
const MCAP_LABEL: Record<McapBucket, string> = {
  Large: "Large cap",
  Mid: "Mid cap",
  Small: "Small cap",
  Micro: "Micro cap",
  Unknown: "Unclassified",
};
// Darkest = largest. Fixed neutrals + the brand blue ramp, so it reads in both themes.
const MCAP_COLOR: Record<McapBucket, string> = {
  Large: "bg-brand-600",
  Mid: "bg-brand-400",
  Small: "bg-brand-200",
  Micro: "bg-neutral-500",
  Unknown: "bg-neutral-700",
};

const mean = (rows: SectorStock[], p: string): number | null => {
  const vals = rows.map((r) => r.returns[p]).filter((v): v is number => v != null && Number.isFinite(v));
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
};

const fmtPct = (v: number | null | undefined, digits = 1) =>
  v == null || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(digits)}%`;

const tone = (v: number | null | undefined) =>
  v == null ? "text-neutral-500" : v >= 0 ? "text-positive-400" : "text-negative-400";

const fmtDate = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const fmtCr = (v: number | null) => {
  if (v == null) return "—";
  if (v >= 100_000) return `${(v / 100_000).toFixed(2)}L Cr`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(2)}K Cr`;
  return `${v.toFixed(0)} Cr`;
};

function Pct({ value, digits = 1, arrow }: { value: number | null; digits?: number; arrow?: boolean }) {
  return (
    <span className={`whitespace-nowrap font-mono tabular-nums ${tone(value)}`}>
      {arrow && value != null && (value >= 0 ? "▲ " : "▼ ")}
      {fmtPct(value, digits)}
    </span>
  );
}

const PANEL = "rounded-xl border border-neutral-800 bg-neutral-900";

// ── Sector list ───────────────────────────────────────────────────────────────

type SectorRow = { sector: string; count: number; r: Record<Period, number | null> };
type SortKey = "sector" | "count" | Period;

function SectorList({
  rows,
  selected,
  onSelect,
}: {
  rows: SectorRow[];
  selected: string | null;
  onSelect: (s: string) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("1M");
  const [asc, setAsc] = useState(false);

  const sorted = useMemo(() => {
    const val = (r: SectorRow) =>
      sortKey === "sector" ? r.sector : sortKey === "count" ? r.count : r.r[sortKey] ?? -Infinity;
    const arr = [...rows].sort((a, b) => {
      const av = val(a);
      const bv = val(b);
      if (typeof av === "string" && typeof bv === "string") return av.localeCompare(bv);
      return (av as number) - (bv as number);
    });
    return asc ? arr : arr.reverse();
  }, [rows, sortKey, asc]);

  const sort = (k: SortKey) => {
    if (k === sortKey) setAsc((v) => !v);
    else {
      setSortKey(k);
      setAsc(k === "sector");
    }
  };

  const Th = ({
    k,
    children,
    left,
    hide,
  }: {
    k: SortKey;
    children: React.ReactNode;
    left?: boolean;
    hide?: string;
  }) => (
    <th scope="col" className={`border-b border-neutral-800 px-2 py-2 ${left ? "pl-4 text-left" : "text-right"} ${hide ?? ""}`}>
      <button
        type="button"
        onClick={() => sort(k)}
        className={`inline-flex items-center gap-1 text-xs font-medium transition-colors hover:text-foreground ${
          sortKey === k ? "text-foreground" : "text-neutral-500"
        }`}
      >
        {children}
        {sortKey === k && (asc ? <ArrowUp size={10} aria-hidden /> : <ArrowDown size={10} aria-hidden />)}
      </button>
    </th>
  );

  return (
    <section className={PANEL} aria-label="Sectors">
      <div className="border-b border-neutral-800 px-4 py-3">
        <h2 className="text-sm font-semibold text-foreground">Sectors</h2>
        <p className="text-xs text-neutral-500">{rows.length} sectors · average return of constituents</p>
      </div>
      <div className="max-h-[22rem] overflow-y-auto lg:max-h-none lg:overflow-visible">
        <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
          <colgroup>
            <col />
            <col className="w-12" />
            <col className="w-16" />
            <col className="w-16" />
            <col className="w-[4.5rem]" />
            <col className={`w-[4.5rem] ${LIST_HIDE["3Y"]}`} />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-neutral-900 lg:static">
            <tr>
              <Th k="sector" left>Sector</Th>
              <Th k="count">Stocks</Th>
              {LIST_PERIODS.map((p) => (
                <Th key={p} k={p} hide={LIST_HIDE[p]}>{p}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => {
              const sel = selected === s.sector;
              return (
                <tr
                  key={s.sector}
                  tabIndex={0}
                  aria-current={sel ? "true" : undefined}
                  onClick={() => onSelect(s.sector)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(s.sector);
                    }
                  }}
                  className={`cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 ${
                    sel ? "bg-brand-500/10 shadow-[inset_3px_0_0_hsl(var(--primary))]" : "hover:bg-neutral-800/50"
                  }`}
                >
                  <td className="border-b border-neutral-800/70 py-2 pl-4 pr-2">
                    <span className={`line-clamp-2 leading-snug ${sel ? "font-semibold text-foreground" : "font-medium text-foreground/90"}`}>
                      {s.sector}
                    </span>
                  </td>
                  <td className="border-b border-neutral-800/70 px-2 py-2 text-right font-mono text-xs text-neutral-500">{s.count}</td>
                  {LIST_PERIODS.map((p) => (
                    <td key={p} className={`border-b border-neutral-800/70 px-2 py-2 text-right text-xs ${LIST_HIDE[p] ?? ""}`}>
                      <Pct value={s.r[p]} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── Sector index chart ────────────────────────────────────────────────────────

type Range = "3M" | "6M" | "YTD" | "1Y" | "3Y" | "Max";
const RANGES: Range[] = ["3M", "6M", "YTD", "1Y", "3Y", "Max"];
const RANGE_MONTHS: Partial<Record<Range, number>> = { "3M": 3, "6M": 6, "1Y": 12, "3Y": 36 };

const toTs = (d: string) => (Date.parse(`${d}T00:00:00Z`) / 1000) as UTCTimestamp;

/** First index of the visible window, plus the point its return is measured from. */
function rangeStart(points: SeriesPoint[], range: Range): number {
  if (range === "Max" || points.length === 0) return 0;
  const last = new Date(`${points[points.length - 1].d}T00:00:00Z`);
  let cutoff: Date;
  if (range === "YTD") cutoff = new Date(Date.UTC(last.getUTCFullYear(), 0, 1));
  else {
    cutoff = new Date(last);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - (RANGE_MONTHS[range] ?? 12));
  }
  const iso = cutoff.toISOString().slice(0, 10);
  const idx = points.findIndex((p) => p.d >= iso);
  // Measure from the close just before the window opens, when there is one.
  return idx <= 0 ? 0 : idx - 1;
}

function SectorChart({ sector }: { sector: string }) {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme !== "light";
  const box = React.useRef<HTMLDivElement>(null);
  const chartRef = React.useRef<IChartApi | null>(null);
  const seriesRef = React.useRef<ISeriesApi<"Area"> | null>(null);
  const [points, setPoints] = useState<SeriesPoint[] | null>(null);
  const [error, setError] = useState(false);
  const [range, setRange] = useState<Range>("1Y");

  useEffect(() => {
    let live = true;
    setPoints(null);
    setError(false);
    sectorXpertService
      .getSeries(sector)
      .then((p) => live && setPoints(p))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [sector]);

  const view = useMemo(() => {
    if (!points || points.length < 2) return null;
    const start = rangeStart(points, range);
    const slice = points.slice(start);
    const ret = slice[slice.length - 1].v / slice[0].v - 1;
    return { slice, ret };
  }, [points, range]);

  // Build the chart once per mount / theme; data is pushed in a separate effect.
  useEffect(() => {
    if (!box.current) return;
    const text = dark ? "#a3a3a3" : "#525252";
    const grid = dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
    const chart = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: text, fontSize: 12, attributionLogo: false },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.06 } },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: { horzLine: { labelVisible: true }, vertLine: { labelVisible: true } },
      handleScroll: false,
      handleScale: false,
    });
    chartRef.current = chart;
    seriesRef.current = chart.addSeries(AreaSeries, {
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerRadius: 4,
    });
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [dark]);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart || !view) return;
    const up = view.ret >= 0;
    const line = up ? (dark ? "#2dd4a0" : "#059669") : dark ? "#f87171" : "#dc2626";
    series.applyOptions({
      lineColor: line,
      topColor: up ? "rgba(16,185,129,0.28)" : "rgba(239,68,68,0.26)",
      bottomColor: "rgba(0,0,0,0)",
    });
    series.setData(view.slice.map((p) => ({ time: toTs(p.d), value: p.v })));
    chart.timeScale().fitContent();
  }, [view, dark]);

  return (
    <section className={PANEL}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
        <div role="group" aria-label="Chart range" className="inline-flex flex-wrap gap-1">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              aria-pressed={range === r}
              className={`h-8 rounded-md px-3 text-xs font-medium transition-colors ${
                range === r ? "bg-brand-500/15 text-brand-300" : "text-neutral-400 hover:bg-neutral-800 hover:text-foreground"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="text-xs text-neutral-500">
          Returns <span className="ml-1 text-sm font-medium"><Pct value={view?.ret ?? null} digits={2} /></span>
        </div>
      </div>
      <div className="relative h-72 sm:h-80 lg:h-96">
        <div ref={box} className="absolute inset-0" aria-label={`${sector} index level`} role="img" />
        {!view && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-neutral-500">
            <Loader2 size={16} className="mr-2 animate-spin" aria-hidden /> Loading chart
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-neutral-500">
            Chart data is not available for this sector.
          </div>
        )}
      </div>
    </section>
  );
}

// ── Relative strength ─────────────────────────────────────────────────────────

function RelativeStrength({ allRows, current }: { allRows: SectorRow[]; current: string }) {
  const [metric, setMetric] = useState<Period>("1Y");

  const { rank, total, values, currentValue, average, strongest, weakest } = useMemo(() => {
    const sectors = allRows.map((s) => ({ sector: s.sector, value: s.r[metric] }));
    sectors.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
    const idx = sectors.findIndex((s) => s.sector === current);
    const withValue = sectors.filter((s) => s.value != null) as { sector: string; value: number }[];
    return {
      rank: idx + 1,
      total: sectors.length,
      values: sectors,
      currentValue: sectors[idx]?.value ?? null,
      average: withValue.length ? withValue.reduce((a, b) => a + b.value, 0) / withValue.length : null,
      strongest: withValue[0] ?? null,
      weakest: withValue[withValue.length - 1] ?? null,
    };
  }, [allRows, current, metric]);

  const pos = (r: number) => (total > 1 ? (r - 1) / (total - 1) : 0.5);
  const tier =
    rank <= Math.ceil(total / 3) ? "Top third" : rank <= Math.ceil((total * 2) / 3) ? "Middle third" : "Bottom third";

  return (
    <section className={`${PANEL} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Relative strength</h3>
          <p className="text-xs text-neutral-500">Rank among {total} sectors by average {metric} return</p>
        </div>
        <div role="group" aria-label="Ranking period" className="inline-flex rounded-lg border border-neutral-800 p-0.5">
          {(["1M", "3M", "1Y", "3Y"] as Period[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setMetric(p)}
              aria-pressed={metric === p}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                metric === p ? "bg-neutral-800 text-foreground" : "text-neutral-500 hover:text-foreground"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <div className="text-xs text-neutral-500">Current rank</div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span className="font-mono text-3xl font-semibold leading-none text-foreground">#{rank}</span>
            <span className="text-xs text-neutral-500">of {total}</span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-neutral-500">This sector, avg {metric}</div>
          <div className="mt-0.5 text-xl font-medium leading-none"><Pct value={currentValue} digits={2} arrow /></div>
        </div>
        <div className="text-right">
          <div className="text-xs text-neutral-500">All-sector average</div>
          <div className="mt-0.5 leading-none"><Pct value={average} digits={2} /></div>
        </div>
      </div>

      <div className="mt-5">
        <div className="relative h-9" role="img" aria-label={`This sector ranks ${rank} of ${total} by ${metric} return`}>
          <div className="absolute inset-x-0 bottom-0 h-px bg-neutral-700" />
          {values.map((s, i) => {
            const isCurrent = s.sector === current;
            const up = (s.value ?? 0) >= 0;
            return (
              <div
                key={s.sector}
                title={`#${i + 1} ${s.sector}: ${s.value == null ? "no data" : (s.value * 100).toFixed(2) + "%"}`}
                className={`absolute bottom-0 -translate-x-1/2 rounded-t-[1px] ${
                  isCurrent
                    ? "z-10 h-8 w-[3px] bg-foreground"
                    : up
                    ? "h-4 w-[2px] bg-positive-500/50"
                    : "h-4 w-[2px] bg-negative-500/50"
                }`}
                style={{ left: `${pos(i + 1) * 100}%` }}
              />
            );
          })}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-4 text-xs">
          <RefPoint label="Strongest · #1" point={strongest} />
          <RefPoint label={`Weakest · #${total}`} point={weakest} right />
        </div>
      </div>

      <p className="mt-3 border-t border-neutral-800 pt-3 text-xs text-neutral-400">
        {rank === 1 ? (
          <>Strongest of all {total} sectors by {metric} return.</>
        ) : rank === total ? (
          <>Weakest of all {total} sectors by {metric} return.</>
        ) : (
          <>
            <span className="font-medium text-foreground">{tier}</span>: {rank - 1} sector{rank - 1 === 1 ? "" : "s"} performed
            better by {metric}.
          </>
        )}
      </p>
    </section>
  );
}

function RefPoint({
  label,
  point,
  right,
}: {
  label: string;
  point: { sector: string; value: number } | null;
  right?: boolean;
}) {
  return (
    <div className={`min-w-0 ${right ? "text-right" : ""}`}>
      <div className="text-neutral-500">{label}</div>
      {point && (
        <div className={`flex items-baseline gap-2 ${right ? "justify-end" : ""}`}>
          <span className="min-w-0 truncate text-foreground" title={point.sector}>{point.sector}</span>
          <Pct value={point.value} />
        </div>
      )}
    </div>
  );
}

// ── Market-cap mix ────────────────────────────────────────────────────────────

function McapMix({ rows }: { rows: SectorStock[] }) {
  const counts = MCAP_ORDER.map((b) => ({ b, n: rows.filter((r) => r.mcap_bucket === b).length }));
  const total = counts.reduce((s, c) => s + c.n, 0) || 1;
  return (
    <section className={`${PANEL} p-4 sm:p-5`}>
      <h3 className="text-sm font-semibold text-foreground">Market-cap mix</h3>
      <p className="text-xs text-neutral-500">{rows.length} stocks by market capitalisation</p>
      <div
        className="mt-4 flex h-3 gap-px overflow-hidden rounded-sm bg-neutral-800"
        role="img"
        aria-label={counts.filter((c) => c.n > 0).map((c) => `${MCAP_LABEL[c.b]} ${c.n}`).join(", ")}
      >
        {counts.filter((c) => c.n > 0).map((c) => (
          <div key={c.b} className={MCAP_COLOR[c.b]} style={{ width: `${(c.n / total) * 100}%` }} title={`${MCAP_LABEL[c.b]}: ${c.n}`} />
        ))}
      </div>
      <table className="mt-3 w-full text-sm">
        <caption className="sr-only">Number and share of stocks by market-cap category</caption>
        <tbody>
          {counts.map((c) => (
            <tr key={c.b} className={c.n === 0 ? "text-neutral-600" : ""}>
              <td className="py-1 pr-3">
                <span className="inline-flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-[2px] ${MCAP_COLOR[c.b]}`} aria-hidden />
                  <span className={c.n === 0 ? "" : "text-foreground"}>{MCAP_LABEL[c.b]}</span>
                </span>
              </td>
              <td className="w-14 py-1 text-right font-mono font-medium tabular-nums">{c.n}</td>
              <td className="w-14 py-1 pl-3 text-right font-mono tabular-nums text-neutral-500">{((c.n / total) * 100).toFixed(0)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// ── Stock table ───────────────────────────────────────────────────────────────

type StockSort = "name" | "mcap" | Period;
const PAGE = 15;

function StockTable({ rows }: { rows: SectorStock[] }) {
  const [q, setQ] = useState("");
  const [cap, setCap] = useState<McapBucket | "all">("all");
  const [sortKey, setSortKey] = useState<StockSort>("1M");
  const [asc, setAsc] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => setLimit(PAGE), [rows, q, cap, sortKey, asc]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = rows.filter(
      (r) =>
        (cap === "all" || r.mcap_bucket === cap) &&
        (!needle || r.name.toLowerCase().includes(needle) || r.symbol.toLowerCase().includes(needle))
    );
    const val = (r: SectorStock) =>
      sortKey === "name" ? r.name : sortKey === "mcap" ? r.mcap_cr ?? -Infinity : r.returns[sortKey] ?? -Infinity;
    out.sort((a, b) => {
      const av = val(a);
      const bv = val(b);
      return typeof av === "string" && typeof bv === "string" ? av.localeCompare(bv) : (av as number) - (bv as number);
    });
    return asc ? out : out.reverse();
  }, [rows, q, cap, sortKey, asc]);

  const sort = (k: StockSort) => {
    if (k === sortKey) setAsc((v) => !v);
    else {
      setSortKey(k);
      setAsc(k === "name");
    }
  };

  const Th = ({
    k,
    children,
    left,
    desktopOnly,
    hide,
  }: {
    k: StockSort;
    children: React.ReactNode;
    left?: boolean;
    desktopOnly?: boolean;
    hide?: string;
  }) => (
    <th
      scope="col"
      className={`whitespace-nowrap px-3 py-2.5 max-md:px-2 lg:max-xl:px-2 ${left ? "text-left" : "text-right"} ${
        desktopOnly ? "max-md:hidden" : ""
      } ${hide ?? ""}`}
    >
      <button
        type="button"
        onClick={() => sort(k)}
        className={`inline-flex items-center gap-1 text-xs font-medium transition-colors hover:text-foreground ${
          sortKey === k ? "text-foreground" : "text-neutral-500"
        }`}
      >
        {children}
        {sortKey === k && (asc ? <ArrowUp size={10} aria-hidden /> : <ArrowDown size={10} aria-hidden />)}
      </button>
    </th>
  );

  return (
    <section className={PANEL}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Stocks in this sector</h3>
          <p className="text-xs text-neutral-500">
            {filtered.length} of {rows.length} shown
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
            <Search size={14} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search symbol or company"
              aria-label="Search stocks in this sector"
              className="h-9 w-full rounded-lg border border-neutral-800 bg-neutral-950 pl-9 pr-3 text-sm text-foreground placeholder:text-neutral-500 focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div className="relative">
            <select
              value={cap}
              onChange={(e) => setCap(e.target.value as McapBucket | "all")}
              aria-label="Market cap"
              className="h-9 appearance-none rounded-lg border border-neutral-800 bg-neutral-950 pl-3 pr-8 text-sm text-foreground focus:border-brand-500 focus:outline-none"
            >
              <option value="all">All caps</option>
              {MCAP_ORDER.map((b) => (
                <option key={b} value={b}>{MCAP_LABEL[b]}</option>
              ))}
            </select>
            <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500" />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm md:min-w-[34rem]">
          <thead>
            <tr className="border-b border-neutral-800">
              <Th k="name" left>Stock</Th>
              <Th k="mcap" desktopOnly>Market cap</Th>
              {TABLE_PERIODS.map((p) => (
                <Th key={p} k={p} hide={TABLE_HIDE[p]}>{p}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, limit).map((r) => (
              <tr key={r.symbol} className="border-b border-neutral-800/70 last:border-0 hover:bg-neutral-800/40">
                <td className="max-w-[16rem] px-3 py-2 max-md:max-w-[9rem] max-md:px-2 lg:max-xl:max-w-[11rem] lg:max-xl:px-2">
                  <div className="font-semibold text-foreground">{r.symbol}</div>
                  <div className="truncate text-xs text-neutral-500" title={r.name}>{r.name}</div>
                  <div className="text-[11px] text-neutral-500 md:hidden">
                    {r.mcap_bucket === "Unknown" ? "—" : r.mcap_bucket}
                    {r.mcap_cr != null && ` · ${fmtCr(r.mcap_cr)}`}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right max-md:hidden lg:max-xl:px-2">
                  <div className="font-mono text-xs tabular-nums text-foreground">{fmtCr(r.mcap_cr)}</div>
                  <div className="text-xs text-neutral-500">{r.mcap_bucket === "Unknown" ? "—" : r.mcap_bucket}</div>
                </td>
                {TABLE_PERIODS.map((p) => (
                  <td
                    key={p}
                    className={`whitespace-nowrap px-3 py-2 text-right text-xs max-md:px-2 lg:max-xl:px-2 ${
                      TABLE_HIDE[p] ?? ""
                    }`}
                  >
                    <Pct value={r.returns[p] ?? null} />
                  </td>
                ))}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={2 + TABLE_PERIODS.length} className="px-3 py-10 text-center text-sm text-neutral-500">
                  No stocks match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {filtered.length > limit && (
        <div className="border-t border-neutral-800 p-3 text-center">
          <button
            type="button"
            onClick={() => setLimit((l) => l + PAGE)}
            className="h-9 rounded-lg border border-neutral-800 px-4 text-sm font-medium text-neutral-300 transition-colors hover:border-neutral-600 hover:text-foreground"
          >
            Show more ({filtered.length - limit} left)
          </button>
        </div>
      )}
    </section>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function SectorXpertPage() {
  const [data, setData] = useState<SectorOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sector, setSector] = useState<string | null>(null);

  useEffect(() => {
    sectorXpertService
      .getOverview()
      .then(setData)
      .catch((e) => setError(e?.response?.data?.detail || e?.message || "Could not load sector data"));
  }, []);

  const sectorRows = useMemo<SectorRow[]>(() => {
    if (!data) return [];
    const by = new Map<string, SectorStock[]>();
    for (const s of data.stocks) {
      if (!s.sector) continue;
      (by.get(s.sector) ?? by.set(s.sector, []).get(s.sector)!).push(s);
    }
    return [...by.entries()].map(([name, stocks]) => ({
      sector: name,
      count: stocks.length,
      r: {
        "1M": mean(stocks, "1M"),
        "3M": mean(stocks, "3M"),
        "6M": mean(stocks, "6M"),
        "1Y": mean(stocks, "1Y"),
        "3Y": mean(stocks, "3Y"),
      },
    }));
  }, [data]);

  // Land on the strongest sector (by 1M) so the page opens with data, not an empty state.
  useEffect(() => {
    if (!sector && sectorRows.length) {
      const best = [...sectorRows].sort((a, b) => (b.r["1M"] ?? -Infinity) - (a.r["1M"] ?? -Infinity))[0];
      setSector(best.sector);
    }
  }, [sectorRows, sector]);

  const selectedStocks = useMemo(
    () => (data && sector ? data.stocks.filter((s) => s.sector === sector) : []),
    [data, sector]
  );
  const selectedRow = sectorRows.find((s) => s.sector === sector);

  const pick = (s: string) => {
    setSector(s);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      requestAnimationFrame(() =>
        document.getElementById("sector-detail")?.scrollIntoView({ behavior: "smooth", block: "start" })
      );
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Sector Xpert</h1>
            {SECTOR_XPERT_BADGE && (
              <span className="rounded border border-brand-500/30 bg-brand-500/10 px-1.5 py-px text-xs text-brand-400">{SECTOR_XPERT_BADGE}</span>
            )}
          </div>
          <p className="mt-1 text-sm text-neutral-400">
            Explore India&apos;s market sectors, their performance, and the stocks driving them.
          </p>
        </div>
        {data && (
          <div className="text-right text-xs text-neutral-500">
            Data as of <span className="font-mono text-neutral-300">{fmtDate(data.data_as_of)}</span>
            <div>{sectorRows.length} sectors · {data.stocks.length.toLocaleString("en-IN")} stocks</div>
          </div>
        )}
      </header>

      {!data && !error && (
        <div role="status" className="flex items-center gap-2 py-16 text-sm text-neutral-500">
          <Loader2 size={16} className="animate-spin" aria-hidden /> Loading sector data
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-negative-500/30 bg-negative-500/10 p-4 text-sm">
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-negative-400" aria-hidden />
          <div>
            <div className="font-medium text-negative-400">Couldn&apos;t load sector data</div>
            <div className="mt-0.5 text-neutral-400">{error}</div>
          </div>
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[460px_minmax(0,1fr)]">
          {/* Desktop: one left column. Phones: list, then detail, then these two (via order). */}
          <div className="contents lg:block lg:space-y-4 lg:self-start">
            <div className="order-1">
              <SectorList rows={sectorRows} selected={sector} onSelect={pick} />
            </div>
            {sector && selectedRow && (
              <>
                <div className="order-3"><RelativeStrength allRows={sectorRows} current={sector} /></div>
                <div className="order-4"><McapMix rows={selectedStocks} /></div>
              </>
            )}
          </div>

          <div className="order-2 min-w-0 space-y-4">
            {sector && selectedRow ? (
              <section id="sector-detail" className="scroll-mt-20 space-y-4" aria-labelledby="sector-title">
                <div className={`${PANEL} flex flex-wrap items-end justify-between gap-x-8 gap-y-4 px-5 py-4`}>
                  <div className="min-w-0">
                    <div className="text-xs text-neutral-500">Selected sector</div>
                    <h2 id="sector-title" className="mt-0.5 text-2xl font-semibold leading-tight tracking-tight text-foreground">
                      {sector}
                    </h2>
                    <p className="mt-1 text-xs text-neutral-500">
                      <span className="font-mono text-neutral-300">{selectedStocks.length}</span> stocks · returns as of{" "}
                      <span className="font-mono text-neutral-300">{fmtDate(data.data_as_of)}</span>
                    </p>
                  </div>
                  <dl
                    className="grid w-full grid-cols-2 gap-px overflow-hidden rounded-lg border border-neutral-800 bg-neutral-800 sm:w-auto sm:grid-cols-5"
                    aria-label="Average return across the sector's stocks"
                  >
                    {KPI_PERIODS.map((k, i) => (
                      <div
                        key={k.key}
                        className={`bg-neutral-900 px-4 py-2.5 ${i === KPI_PERIODS.length - 1 ? "max-sm:col-span-2" : ""}`}
                      >
                        <dt className="text-xs text-neutral-500">Avg {k.label}</dt>
                        <dd className="mt-0.5 text-xl font-medium leading-tight">
                          <Pct value={selectedRow.r[k.key]} digits={2} arrow />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <SectorChart sector={sector} />

                <StockTable rows={selectedStocks} />
              </section>
            ) : (
              <div className="rounded-xl border border-dashed border-neutral-800 p-8 text-center text-sm text-neutral-500">
                Select a sector to begin.
              </div>
            )}
          </div>
        </div>
      )}

      <footer className="border-t border-neutral-800 pt-4 text-xs text-neutral-500">
        Sector classification: NSE industry mapping. Returns are simple price returns on adjusted closes. Longer-period
        averages (such as 3Y) include only stocks that have been listed for the whole period. This is market data, not
        investment advice.
      </footer>
    </div>
  );
}
