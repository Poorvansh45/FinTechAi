"use client";

import React, { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Download, Keyboard, X, ChevronDown,
  Rocket, Target, CandlestickChart, BarChart3, Landmark, Bookmark,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useScreenerExport } from "@/hooks/useScreenerUtils";

type ScannerTab = {
  href: string;
  label: string;
  icon: any;
  badge?: string;
};

// Primary scanners sit in the tab row; the rest live under "More".
const MAIN_TABS: ScannerTab[] = [
  { href: "/screener/alpha-zone",  label: "Alpha Zone",         icon: Target },
  { href: "/screener/launchpad",   label: "LaunchPad",          icon: Rocket },
  { href: "/screener/ipo-vintage", label: "Vintage",            icon: Landmark },
];

const MORE_TABS: ScannerTab[] = [
  { href: "/screener/technical",   label: "Technical",          icon: CandlestickChart },
  { href: "/screener/volume",      label: "Volume",             icon: BarChart3 },
  { href: "/screener/watchlists",  label: "Watchlists",         icon: Bookmark },
];

const SCANNER_TABS: ScannerTab[] = [...MAIN_TABS, ...MORE_TABS];

// ── Keyboard Shortcut Help ────────────────────────────────────────────────────
const SHORTCUTS = [
  { key: "1 – 6",    desc: "Switch scanner tab" },
  { key: "R",        desc: "Refresh current page's data" },
  { key: "E",        desc: "Export CSV" },
  { key: "S",        desc: "Save current preset" },
  { key: "/",        desc: "Focus search box" },
  { key: "Esc",      desc: "Close modal / clear search" },
];

function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="bg-neutral-900 border border-neutral-700 rounded-xl p-6 max-w-sm w-full shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-foreground flex items-center gap-2"><Keyboard size={16} /> Keyboard Shortcuts</h3>
          <button onClick={onClose} aria-label="Close keyboard shortcuts" className="text-neutral-500 hover:text-foreground"><X size={16} aria-hidden /></button>
        </div>
        <div className="space-y-2">
          {SHORTCUTS.map(({ key, desc }) => (
            <div key={key} className="flex items-center justify-between py-1.5 border-b border-neutral-800 last:border-0">
              <span className="text-neutral-400 text-sm">{desc}</span>
              <kbd className="bg-neutral-800 border border-neutral-600 rounded px-2 py-0.5 text-xs text-neutral-300 font-mono">{key}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { ScannerContext } from "./context";

export default function ScreenerLayout({ children }: { children: React.ReactNode }) {
  const pathname      = usePathname();
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [scanData, setScanData]       = useState<any[]>([]);
  const refreshFnRef  = useRef<(() => void) | null>(null);
  const searchRef     = useRef<HTMLInputElement | null>(null);

  const { exportCSV } = useScreenerExport();

  // Derive scanner name from pathname
  const scannerName = SCANNER_TABS.find((t) => pathname.startsWith(t.href))?.label ?? "Scanner";

  // ── Keyboard shortcuts ────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(tag);

      if (e.key === "?" || (e.key === "/" && !typing)) {
        e.preventDefault();
        if (e.key === "?") setShowShortcuts((v) => !v);
        if (e.key === "/" && searchRef.current) searchRef.current.focus();
        return;
      }
      if (e.key === "Escape") { setShowShortcuts(false); if (searchRef.current) searchRef.current.blur(); return; }
      if (typing) return;

      // Tab switching (1–6)
      if (e.key >= "1" && e.key <= "6" && !e.ctrlKey && !e.metaKey) {
        const idx = parseInt(e.key) - 1;
        if (SCANNER_TABS[idx]) window.location.href = SCANNER_TABS[idx].href;
        return;
      }
      if (e.key.toLowerCase() === "r") { refreshFnRef.current?.(); return; }
      if (e.key.toLowerCase() === "e") { exportCSV(scanData, scannerName.toLowerCase().replace(" ", "_")); return; }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [scanData, scannerName]);

  // Phones: the tab strip scrolls sideways — keep the active scanner in view.
  const tabsRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    tabsRef.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pathname]);

  const isActive = (href: string) => pathname.startsWith(href);
  const activeMore = MORE_TABS.find((t) => isActive(t.href));

  // Context value. Scan status/triggering now live entirely on the Overview
  // page (see ScanStepper) — this context only carries per-page data/refresh
  // registration, used for CSV export and the "R" keyboard shortcut.
  const contextValue = {
    registerData:    (rows: any[]) => setScanData(rows),
    registerRefresh: (fn: () => void) => { refreshFnRef.current = fn; },
    registerSearch:  (ref: React.RefObject<HTMLInputElement>) => { searchRef.current = ref.current; },
    scanMeta: null,
  };

  return (
    <ScannerContext.Provider value={contextValue}>
      <div className="min-h-screen bg-neutral-950 text-foreground">
        {showShortcuts && <ShortcutHelp onClose={() => setShowShortcuts(false)} />}

        {/* ── Header bar, then the scanner tabs ───────────────────── */}
        <div className="mx-auto max-w-[1600px] px-4 pt-4 sm:px-6 sm:pt-5">
          <div className="rounded-xl border border-neutral-800 bg-neutral-900">
            <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <p className="text-heading text-foreground">Market Screener</p>
                <p className="mt-0.5 hidden text-sm text-neutral-400 sm:block">Discover and analyze trading setups.</p>
              </div>
              <button
                type="button"
                onClick={() => exportCSV(scanData, scannerName.toLowerCase().replace(" ", "_"))}
                disabled={scanData.length === 0}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-neutral-700 px-3 text-sm font-medium text-neutral-300 transition-colors hover:border-neutral-500 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                title="Export CSV (E)"
              >
                <Download size={14} aria-hidden /> <span className="hidden sm:inline">Export CSV</span>
                <span className="sr-only sm:hidden">Export CSV</span>
              </button>
            </div>

            <nav ref={tabsRef} aria-label="Scanners" className="overflow-x-auto border-t border-neutral-800 px-3 py-3 scrollbar-none sm:px-5">
              <div className="flex min-w-max items-center gap-1.5 sm:gap-2">
                {MAIN_TABS.map(({ href, label, icon: Icon }) => {
                  const active = isActive(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={`group flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-label sm:px-4 font-medium transition-colors ${
                        active
                          ? "border-brand-500/50 bg-brand-500/10 text-foreground"
                          : "border-neutral-700 text-neutral-300 hover:border-neutral-500 hover:text-foreground"
                      }`}
                    >
                      <Icon
                        size={15}
                        strokeWidth={1.75}
                        aria-hidden
                        className={`max-sm:hidden ${active ? "text-brand-400" : "text-neutral-500 transition-colors group-hover:text-neutral-300"}`}
                      />
                      <span>{label}</span>
                    </Link>
                  );
                })}

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-current={activeMore ? "page" : undefined}
                      className={`group flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-label sm:px-4 font-medium transition-colors ${
                        activeMore
                          ? "border-brand-500/50 bg-brand-500/10 text-foreground"
                          : "border-neutral-700 text-neutral-300 hover:border-neutral-500 hover:text-foreground"
                      }`}
                    >
                      <span>{activeMore ? activeMore.label : "More"}</span>
                      <ChevronDown size={14} aria-hidden className="text-neutral-500 transition-transform group-data-[state=open]:rotate-180" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-48">
                    {MORE_TABS.map(({ href, label, icon: Icon }) => (
                      <DropdownMenuItem key={href} asChild>
                        <Link href={href} className={`flex cursor-pointer items-center gap-2 ${isActive(href) ? "text-foreground" : ""}`}>
                          <Icon size={14} strokeWidth={1.75} aria-hidden className="text-neutral-500" />
                          {label}
                        </Link>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </nav>
          </div>
        </div>

        {/* ── Page content ─────────────────────────────────────────── */}
        <div className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6 sm:py-5">
          {children}
        </div>
      </div>
    </ScannerContext.Provider>
  );
}
