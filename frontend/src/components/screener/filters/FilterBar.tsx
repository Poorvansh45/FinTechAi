"use client";

import { CSSProperties, ReactNode, RefObject, useEffect, useState } from "react";
import { ChevronDown, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RangeFilter, RangeFilterProps } from "./RangeFilter";
import { isRangeActive } from "./types";

/**
 * Compact filter bar: one row of labelled fields with the primary action at
 * the end. Selects are native; numeric ranges collapse to a button showing the
 * current range and open the full RangeFilter (inputs, slider, presets) in a
 * popover, so no filtering capability is lost to save space.
 */
export function FilterBar({
  activeCount,
  onReset,
  search,
  onSearch,
  searchPlaceholder = "Search symbol or company",
  onApply,
  applying,
  applyLabel = "Apply filters",
  columns = 6,
  searchRef,
  footer,
  children,
}: {
  activeCount: number;
  onReset: () => void;
  search: string;
  onSearch: (v: string) => void;
  searchPlaceholder?: string;
  onApply: () => void;
  applying?: boolean;
  applyLabel?: string;
  /** Number of field columns on wide screens (the Apply button sits after them). */
  columns?: number;
  searchRef?: RefObject<HTMLInputElement>;
  /** Optional note under the fields (e.g. an indicator explanation). */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  // Phones: start collapsed so results fill the first screen.
  useEffect(() => {
    if (window.matchMedia("(max-width: 639px)").matches) setOpen(false);
  }, []);

  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-900">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-2 text-sm font-medium text-foreground sm:pointer-events-none"
        >
          <SlidersHorizontal size={14} className="text-neutral-500" aria-hidden />
          Filters
          {activeCount > 0 && (
            <span className="rounded border border-brand-500/40 bg-brand-500/15 px-1.5 text-xs leading-5 text-brand-200">
              {activeCount}
            </span>
          )}
          <ChevronDown
            size={14}
            aria-hidden
            className={`text-neutral-500 transition-transform sm:hidden ${open ? "" : "-rotate-90"}`}
          />
        </button>

        <button
          type="button"
          onClick={onReset}
          disabled={activeCount === 0}
          className="order-2 ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-800 px-3 text-sm font-medium text-neutral-400 transition-colors hover:border-neutral-600 hover:text-foreground disabled:pointer-events-none disabled:opacity-40 sm:order-3 sm:ml-0"
        >
          <RotateCcw size={13} aria-hidden /> Reset
        </button>

        <div className="relative order-last w-full sm:order-2 sm:ml-auto sm:w-64">
          <Search size={14} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            ref={searchRef}
            type="text"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label="Search"
            className="h-9 w-full rounded-lg border border-neutral-800 bg-neutral-950 pl-9 pr-3 text-sm text-foreground placeholder:text-neutral-500 focus:border-brand-500 focus:outline-none"
          />
        </div>
      </div>

      {open && (
        <div className="border-t border-neutral-800 p-4">
          <div
            style={{ "--cols": columns } as CSSProperties}
            className="grid grid-cols-2 items-end gap-3 md:grid-cols-3 xl:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))_auto]"
          >
            {children}
            <button
              type="button"
              onClick={onApply}
              disabled={applying}
              className="col-span-2 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60 md:col-span-3 xl:col-span-1"
            >
              <SlidersHorizontal size={14} aria-hidden />
              {applying ? "Scanning" : applyLabel}
            </button>
          </div>
          {footer && <div className="mt-3 text-xs text-neutral-400">{footer}</div>}
        </div>
      )}
    </div>
  );
}

const FIELD_BTN =
  "flex h-10 w-full items-center justify-between gap-2 rounded-lg border bg-neutral-950 px-3 text-left text-sm text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-500/40";

function Field({ label, active, children }: { label: string; active: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <span className={`block truncate text-sm font-medium ${active ? "text-brand-300" : "text-neutral-300"}`}>{label}</span>
      {children}
    </div>
  );
}

export function BarSelect({
  label,
  value,
  onChange,
  options,
  defaultValue = "all",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  defaultValue?: string;
}) {
  const active = value !== defaultValue;
  return (
    <Field label={label} active={active}>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className={`${FIELD_BTN} appearance-none pr-8 ${active ? "border-brand-500/40" : "border-neutral-800"}`}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500" />
      </div>
    </Field>
  );
}

export function BarRange(props: RangeFilterProps) {
  const { label, value, format, unit, unitPosition = "suffix", singleEnded } = props;
  const active = isRangeActive(value);
  const f = format ?? ((v: number) => `${v}${unit && unitPosition === "suffix" ? unit : ""}`);
  let summary = "Any";
  if (active) {
    if (singleEnded || value.max === null) summary = `${f(value.min as number)}+`;
    else if (value.min === null) summary = `Up to ${f(value.max)}`;
    else summary = `${f(value.min)} – ${f(value.max)}`;
  }
  return (
    <Field label={label} active={active}>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`${label}: ${summary}`}
            className={`${FIELD_BTN} ${active ? "border-brand-500/40" : "border-neutral-800"}`}
          >
            <span className="truncate font-mono tabular-nums">{summary}</span>
            <ChevronDown size={14} aria-hidden className="shrink-0 text-neutral-500" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))] border-neutral-800 bg-background p-2 shadow-lg">
          <RangeFilter {...props} />
        </PopoverContent>
      </Popover>
    </Field>
  );
}

export function BarToggle({
  label,
  checked,
  onChange,
  description,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  description?: string;
}) {
  return (
    <Field label={label} active={checked}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        title={description}
        onClick={() => onChange(!checked)}
        className={`${FIELD_BTN} ${checked ? "border-brand-500/40" : "border-neutral-800"}`}
      >
        <span className="truncate text-sm">{checked ? "On" : "Off"}</span>
        <span className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${checked ? "bg-brand-500" : "bg-neutral-600"}`}>
          <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-3.5" : "translate-x-0.5"}`} />
        </span>
      </button>
    </Field>
  );
}
