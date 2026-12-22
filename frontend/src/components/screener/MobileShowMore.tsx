"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

/**
 * Phones only: a long scanner result list (hundreds of cards) is a 100k-pixel
 * scroll. Show the first `limit` cards plus a "Show more" button; from `md`
 * upwards every card is visible exactly as before (the extra cards are only
 * hidden by a `max-md:hidden` class, so desktop layout is untouched).
 */
export function useMobileLimit(limit = 12, step = 12) {
  const [shown, setShown] = useState(limit);
  return {
    /** Class for the card at `index` — hides it on phones past the limit. */
    cardClass: (index: number) => (index >= shown ? "max-md:hidden" : ""),
    shown,
    showMore: () => setShown((n) => n + step),
    reset: () => setShown(limit),
  };
}

export function MobileShowMore({
  total,
  shown,
  onMore,
}: {
  total: number;
  shown: number;
  onMore: () => void;
}) {
  if (total <= shown) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-2 md:hidden">
      <p className="text-xs text-muted-foreground">
        Showing {shown} of {total}
      </p>
      <button
        type="button"
        onClick={onMore}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm font-semibold text-foreground transition-colors hover:bg-accent"
      >
        Show more <ChevronDown size={16} aria-hidden />
      </button>
    </div>
  );
}
