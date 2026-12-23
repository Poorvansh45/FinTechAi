"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { sectorXpertService, type SectorRefreshStatus } from "@/services/sectorXpertService";

const fmtDateTime = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return (
    d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) + " IST"
  );
};

/**
 * Sector Xpert data refresh. Recalculates sector returns and the sector index
 * charts from the same price file the market scan maintains. Admin only: the
 * parent renders it for the admin account and the backend enforces the same rule.
 */
export function AdminSectorRefresh() {
  const [st, setSt] = useState<SectorRefreshStatus | null>(null);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      setSt(await sectorXpertService.getRefreshStatus());
    } catch {
      /* status is best-effort; the button still works */
    }
    try {
      const o = await sectorXpertService.getOverview();
      setAsOf(o.data_as_of);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Poll only while a refresh is running.
  const running = st?.status === "running";
  useEffect(() => {
    if (!running) return;
    timer.current = setInterval(load, 4000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [running, load]);

  const start = async () => {
    setError(null);
    setStarting(true);
    try {
      await sectorXpertService.startRefresh();
      await load();
    } catch (e: any) {
      const d = e?.response?.data?.detail;
      setError(typeof d === "string" ? d : d?.message || e?.message || "Could not start the refresh");
    } finally {
      setStarting(false);
    }
  };

  const busy = starting || running;
  const done = st?.status === "done" ? st.result : undefined;

  return (
    <section aria-labelledby="admin-sector-refresh" className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 id="admin-sector-refresh" className="text-subheading text-foreground">Sector Xpert data</h2>
          <p className="mt-0.5 text-caption text-muted-foreground">
            Recalculates sector returns and charts from the latest prices. Visible to the admin account only.
          </p>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <button
            type="button"
            onClick={start}
            disabled={busy}
            className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={15} aria-hidden className={busy ? "animate-spin" : ""} />
            <span>{busy ? "Refreshing" : "Refresh sector data"}</span>
          </button>
          {error && <p role="alert" className="max-w-xs text-xs text-warning-300 sm:text-right">{error}</p>}
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-neutral-800 pt-5 md:grid-cols-3">
        <div className="space-y-1">
          <dt className="text-caption text-neutral-500">Data as of</dt>
          <dd className="font-mono text-sm font-medium text-neutral-200">{asOf ?? "—"}</dd>
        </div>
        <div className="space-y-1">
          <dt className="text-caption text-neutral-500">Status</dt>
          <dd className="text-sm font-medium">
            {running ? (
              <span className="text-warning-400">Running{st?.step ? `: ${st.step}` : ""}</span>
            ) : st?.status === "failed" ? (
              <span className="text-negative-400">Failed</span>
            ) : st?.status === "done" ? (
              <span className="text-positive-400">Completed</span>
            ) : (
              <span className="text-neutral-400">Idle</span>
            )}
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-caption text-neutral-500">Last refreshed</dt>
          <dd className="text-sm font-medium text-neutral-200">{fmtDateTime(st?.finished_at)}</dd>
        </div>
      </dl>

      {st?.status === "failed" && st.error && (
        <p role="alert" className="mt-4 rounded-md border border-negative-500/30 bg-negative-500/10 px-3 py-2 text-xs text-negative-300">
          {st.error}. The previous data is still in use.
        </p>
      )}
      {done && (
        <p className="mt-4 text-xs text-neutral-400">
          Updated to {done.data_as_of}: {done.sectors} sectors, {done.stocks_with_returns.toLocaleString("en-IN")} stocks,
          charts from {done.series_from}. Took {Math.round(done.seconds)}s.
        </p>
      )}
      <p className="mt-3 text-xs text-neutral-500">
        Takes a few minutes. Uses the price data from the last market scan, so run a scan first if you want today&apos;s
        prices. It cannot start while a scan is running.
      </p>
    </section>
  );
}
