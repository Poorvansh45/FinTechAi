"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import { RefreshCw, Clock } from "lucide-react";
import { screenerService } from "@/services/screenerService";
import { ScanStepper } from "@/components/screener/ScanStepper";

const formatISTDate = (isoString?: string) => {
  if (!isoString) return "—";
  try {
    const date = new Date(isoString);
    const options = {
      timeZone: "Asia/Kolkata",
      day: "2-digit" as const,
      month: "short" as const,
      year: "numeric" as const,
      hour: "2-digit" as const,
      minute: "2-digit" as const,
      hour12: false
    };
    const formatter = new Intl.DateTimeFormat("en-IN", options);
    const parts = formatter.formatToParts(date);
    const partMap = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return `${partMap.day} ${partMap.month} ${partMap.year} ${partMap.hour}:${partMap.minute} IST`;
  } catch {
    return "—";
  }
};

/**
 * Market scan overview: when the last scan ran, how many stocks it covered and
 * how many setups each scanner shortlisted, plus the Run Full Scan trigger.
 * Admin only: the parent renders this solely for the admin account, and the
 * backend still enforces the same rule on the scan endpoint.
 */
export function AdminScanOverview() {
  const [lpCount, setLpCount] = useState<number | null>(null);
  const [azCount, setAzCount] = useState<number | null>(null);
  const [ivCount, setIvCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanMeta, setScanMeta] = useState<any>(null);
  const prevStatusRef = useRef<string | null>(null);

  const fetchCounts = useCallback(async () => {
    setLoading(true);
    try {
      const [lpRes, azRes, ivRes] = await Promise.allSettled([
        screenerService.getLaunchPad(),
        screenerService.getAlphaZone(),
        screenerService.getIpoVintage(),
      ]);
      if (lpRes.status === "fulfilled" && lpRes.value.data?.success) {
        setLpCount(lpRes.value.data.count);
      }
      if (azRes.status === "fulfilled" && azRes.value.data?.success) {
        setAzCount(azRes.value.data.count);
      }
      if (ivRes.status === "fulfilled" && ivRes.value.data?.success) {
        setIvCount(ivRes.value.data.count);
      }
    } catch (err) {
      console.error("Failed to load opportunity counts", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCounts();
  }, [fetchCounts]);

  // Overview owns the scan-status poll (the only "Run Full Scan" trigger
  // lives here now): fetch once on mount, then every 3s while RUNNING. When
  // it transitions RUNNING -> COMPLETED, re-fetch the opportunity counts so
  // the cards reflect the scan that just finished.
  const checkStatus = useCallback(async () => {
    try {
      const res = await screenerService.getScanStatus();
      if (res.data?.success) {
        const data = res.data.data;
        setScanMeta(data);
        const currentStatus = data?.status?.toUpperCase();
        if (prevStatusRef.current === "RUNNING" && currentStatus === "COMPLETED") {
          fetchCounts();
        }
        prevStatusRef.current = currentStatus;
      }
    } catch {}
  }, [fetchCounts]);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  useEffect(() => {
    if (scanMeta?.status?.toUpperCase() !== "RUNNING") return;
    const intervalId = setInterval(checkStatus, 3000);
    return () => clearInterval(intervalId);
  }, [scanMeta?.status, checkStatus]);

  const handleTriggerScan = async () => {
    setTriggering(true);
    setScanError(null);
    try {
      await screenerService.triggerScan();
      setScanMeta((m: any) => ({ ...m, status: "RUNNING", stage: "downloading" }));
      prevStatusRef.current = "RUNNING";
      checkStatus();
    } catch (err: any) {
      // The endpoint now rejects deliberately (auth / already-running /
      // cooldown). Swallowing those left the button looking broken, so each
      // reason gets its own message.
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;
      if (status === 401) {
        setScanError("Sign in to run a full scan.");
      } else if (status === 403) {
        setScanError("Only an admin can trigger market scans.");
      } else if (status === 409) {
        setScanError(detail?.message || "A scan is already running.");
        checkStatus();
      } else if (status === 429) {
        setScanError(detail?.message || "A scan ran recently — please wait before running another.");
      } else {
        setScanError("Couldn't start the scan. Check that the analytics service is running.");
      }
    } finally {
      setTriggering(false);
    }
  };

  const status = scanMeta?.status?.toUpperCase() || "READY";
  const lastRanStr = scanMeta?.last_ran ? formatISTDate(scanMeta.last_ran) : "Never";
  const stocksScanned = scanMeta?.total_symbols || scanMeta?.record_count || 0;
  const totalOpportunities = (lpCount || 0) + (azCount || 0) + (ivCount || 0);

  return (
    <section aria-labelledby="admin-scan-overview" className="rounded-xl border border-neutral-800 bg-neutral-900 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 id="admin-scan-overview" className="text-subheading text-foreground">Market scan overview</h2>
          <p className="mt-0.5 text-caption text-muted-foreground">Visible to the admin account only.</p>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <button
            type="button"
            onClick={handleTriggerScan}
            disabled={triggering || status === "RUNNING"}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={15} aria-hidden className={triggering || status === "RUNNING" ? "animate-spin" : ""} />
            <span>{status === "RUNNING" ? "Scanning market" : "Run full scan"}</span>
          </button>
          {scanError && <p role="alert" className="max-w-xs text-xs text-warning-300 sm:text-right">{scanError}</p>}
        </div>
      </div>

      <ScanStepper meta={scanMeta} />

      <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-neutral-800 pt-5 md:grid-cols-4">
        <div className="space-y-1">
          <dt className="text-caption text-neutral-500">Scan status</dt>
          <dd className="flex items-center gap-2">
            <span className={`inline-block h-2 w-2 rounded-full ${status === "RUNNING" ? "bg-warning-400" : "bg-positive-400"}`} aria-hidden />
            <span className={`text-sm font-medium ${status === "RUNNING" ? "text-warning-400" : "text-positive-400"}`}>{status}</span>
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-caption text-neutral-500">Last scanned</dt>
          <dd className="flex items-center gap-1.5 text-sm font-medium text-neutral-200">
            <Clock size={13} className="shrink-0 text-neutral-500" aria-hidden />
            <span>{lastRanStr}</span>
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-caption text-neutral-500">Stocks scanned</dt>
          <dd className="font-mono text-lg font-medium tabular-nums text-foreground">{stocksScanned.toLocaleString("en-IN")}</dd>
        </div>
        <div className="space-y-1">
          <dt className="text-caption text-neutral-500">Setups shortlisted</dt>
          <dd className="font-mono text-lg font-medium tabular-nums text-brand-400">
            {loading ? <span className="inline-block h-4 w-8 rounded bg-neutral-800" /> : totalOpportunities.toLocaleString("en-IN")}
          </dd>
        </div>
      </dl>

      <dl className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-neutral-800 bg-neutral-800">
        {[
          ["Alpha Zone", azCount],
          ["LaunchPad", lpCount],
          ["Vintage", ivCount],
        ].map(([label, count]) => (
          <div key={label as string} className="bg-neutral-900 p-3 sm:p-4">
            <dt className="text-caption text-neutral-500">{label}</dt>
            <dd className="mt-1 font-mono text-lg font-medium tabular-nums text-foreground">
              {loading ? <span className="inline-block h-4 w-8 rounded bg-neutral-800" /> : (count as number | null) ?? "—"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
