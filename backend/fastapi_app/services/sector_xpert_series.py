"""
Sector Xpert · Phase 2 · Sector Series construction.
(Vendored unchanged from Sector-Xpert phase2/sector_series.py so a refresh matches its numbers.)

Builds a daily sector index level for each canonical sector following
PHASE_2_RESEARCH.md §5.3 and §16.

Methodology (in one paragraph):
    Constituents come from Phase 1's stocks_with_sectors.csv. Prices come from
    the same Stock_Data.csv that Phase 1's compute_returns.py already reads.
    For each sector we build a wide close matrix (date × symbol), forward-fill
    per stock up to 5 sessions (to bridge holidays without inventing prices),
    require ≥ 60 sessions of history before a stock is eligible, then compute
    daily returns per stock. Weights are recomputed on the first trading day
    of each calendar month from the latest available market cap, capped at
    20% per single stock (iteratively renormalised until convergence).
    Between rebalances weights drift with returns per the standard formula
    w_i(t) = w_i(t-1) · (1 + r_i(t)) / (1 + Σ w_j r_j). A parallel equal-weighted
    series is computed as a breadth diagnostic.

Public API:
    build_sector_series(stocks_df, prices_df, cap=0.20, seasoning=60,
                        stale_limit=5, min_stocks=3) -> pd.DataFrame
        Returns long-format DataFrame with columns:
            sector, date, level, level_ew, ret, ret_ew,
            n_active, top_weight_symbol, top_weight_pct
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

import numpy as np
import pandas as pd

BASE_LEVEL: float = 100.0
DEFAULT_CAP: float = 0.20
DEFAULT_SEASONING_DAYS: int = 60
DEFAULT_STALE_LIMIT: int = 5
DEFAULT_MIN_STOCKS: int = 3
CAP_MAX_ITER: int = 50
CAP_TOL: float = 1e-9


# --------------------------------------------------------------------------- #
# Weight helpers
# --------------------------------------------------------------------------- #


def iterative_cap(raw_weights: pd.Series, cap: float = DEFAULT_CAP) -> pd.Series:
    """
    Cap-and-renormalise weights so that no single weight exceeds `cap`.

    Standard NSE / MSCI algorithm:
      1. Split weights into "capped" (>= cap) and "uncapped" (< cap).
      2. Set capped weights = cap.
      3. Redistribute the residual (1 - Σ capped) across uncapped
         weights *proportionally to their current values*.
      4. Repeat until no uncapped weight breaches cap.

    Preserves Σ = 1. Deterministic. Terminates in ≤ CAP_MAX_ITER iterations
    for any valid input.
    """
    if raw_weights.empty:
        return raw_weights.copy()
    if cap <= 0 or cap >= 1:
        raise ValueError(f"cap must be in (0, 1); got {cap}")
    w = raw_weights.astype(float).copy()
    total = w.sum()
    if total <= 0:
        return w
    w = w / total  # ensure Σ = 1

    n = len(w)
    # If cap is too tight to be feasible (e.g., 30 stocks, cap=0.01), just equal-weight.
    if cap * n < 1.0 - CAP_TOL:
        return pd.Series(1.0 / n, index=w.index)

    for _ in range(CAP_MAX_ITER):
        over = w[w > cap + CAP_TOL]
        if over.empty:
            break
        # Anchor caps at exactly `cap`, redistribute residual across the rest.
        w.loc[over.index] = cap
        residual = 1.0 - w.loc[over.index].sum()
        rest_idx = w.index.difference(over.index)
        rest_sum = w.loc[rest_idx].sum()
        if rest_sum <= 0 or rest_idx.empty:
            # No room to redistribute — equal-split the residual across capped stocks
            # (should never happen for valid inputs). Safe fallback:
            w.loc[over.index] = cap  # already set
            break
        w.loc[rest_idx] = w.loc[rest_idx] * (residual / rest_sum)
    # Final safety: renormalise against float drift.
    w = w / w.sum()
    return w


def compute_rebalance_dates(all_dates: pd.DatetimeIndex) -> pd.DatetimeIndex:
    """First trading day of each calendar month present in `all_dates`."""
    df = pd.DataFrame({"date": all_dates}).sort_values("date")
    df["ym"] = df["date"].dt.to_period("M")
    firsts = df.groupby("ym", as_index=False)["date"].min()["date"]
    return pd.DatetimeIndex(sorted(firsts.unique()))


# --------------------------------------------------------------------------- #
# Per-sector construction
# --------------------------------------------------------------------------- #


@dataclass
class SectorBuildStats:
    sector: str
    n_stocks_total: int          # stocks mapped to this sector
    n_stocks_priced: int         # with any price history
    n_stocks_seasoned: int       # meeting seasoning threshold
    n_stocks_used: int           # actually contributing to the series
    n_rebalances: int
    n_dates: int
    reason_skipped: str | None = None


def _build_one_sector(
    sector: str,
    stocks_df: pd.DataFrame,
    prices_wide: pd.DataFrame,   # already filtered to this sector's symbols
    cap: float,
    seasoning: int,
    stale_limit: int,
    min_stocks: int,
) -> tuple[pd.DataFrame | None, SectorBuildStats]:
    """
    Returns (long-format rows, stats). `rows` is None if the sector was skipped.
    """
    n_total = len(stocks_df)

    if prices_wide.shape[1] == 0:
        return None, SectorBuildStats(
            sector=sector, n_stocks_total=n_total, n_stocks_priced=0,
            n_stocks_seasoned=0, n_stocks_used=0, n_rebalances=0, n_dates=0,
            reason_skipped="no_price_data",
        )

    # Forward-fill per stock up to `stale_limit` sessions to bridge short gaps.
    # Anything staler than that is left as NaN and treated as inactive.
    wide = prices_wide.ffill(limit=stale_limit)

    n_priced = wide.shape[1]

    # Seasoning — count non-NaN observations per stock and drop those below threshold.
    obs_per_stock = wide.notna().sum(axis=0)
    seasoned_symbols = obs_per_stock[obs_per_stock >= seasoning].index
    wide = wide[seasoned_symbols]
    n_seasoned = wide.shape[1]

    if n_seasoned < min_stocks:
        return None, SectorBuildStats(
            sector=sector, n_stocks_total=n_total, n_stocks_priced=n_priced,
            n_stocks_seasoned=n_seasoned, n_stocks_used=0,
            n_rebalances=0, n_dates=0,
            reason_skipped=f"only_{n_seasoned}_seasoned_stocks_min_{min_stocks}",
        )

    # Trim leading dates where the sector has too few active stocks to be
    # meaningful — start the series at the first date with >= min_stocks
    # active constituents.
    active_count = wide.notna().sum(axis=1)
    start_mask = active_count >= min_stocks
    if not start_mask.any():
        return None, SectorBuildStats(
            sector=sector, n_stocks_total=n_total, n_stocks_priced=n_priced,
            n_stocks_seasoned=n_seasoned, n_stocks_used=0,
            n_rebalances=0, n_dates=0,
            reason_skipped="never_enough_active_stocks",
        )
    first_valid = start_mask.idxmax()
    wide = wide.loc[first_valid:]

    dates = wide.index

    # Per-stock market cap (in INR crores). Missing mcap → NaN → excluded from
    # weighting (falls into EW pool automatically since MCW weight = 0 → drift
    # from 0 stays 0; but that would remove the stock. Better: fall back to
    # equal weight for stocks with missing mcap by using min positive mcap.)
    mcap = stocks_df.set_index("symbol")["market_cap_inr"].reindex(wide.columns)
    # Fill missing mcap with the median of the sector so an unpriced-mcap stock
    # still gets meaningful (mid-weight) representation rather than being dropped.
    med = mcap.median()
    if pd.isna(med) or med <= 0:
        med = 1.0  # ultimate fallback; sector has literally no mcap info
    mcap = mcap.fillna(med).clip(lower=1.0)

    # Daily returns (fill_method=None → do not carry a stock's return across
    # NaN gaps; a NaN close on one side yields a NaN return, treated as inactive)
    ret = wide.pct_change(fill_method=None).replace([np.inf, -np.inf], np.nan)

    # Rebalance dates within this sector's date range
    rebal_dates = compute_rebalance_dates(dates)
    n_rebal = len(rebal_dates)

    # Walk the dates, maintaining a weight vector
    weight_records: list[dict] = []
    prev_weights: pd.Series | None = None
    ret_mcw = pd.Series(index=dates, dtype=float)
    ret_ew = pd.Series(index=dates, dtype=float)
    n_active_series = pd.Series(index=dates, dtype=int)
    top_weight_sym = pd.Series(index=dates, dtype=object)
    top_weight_pct = pd.Series(index=dates, dtype=float)

    for t in dates:
        active_today = wide.loc[t].dropna().index

        if len(active_today) < min_stocks:
            # Not enough stocks — carry forward level (ret = 0) and leave weights
            ret_mcw.loc[t] = 0.0
            ret_ew.loc[t] = 0.0
            n_active_series.loc[t] = len(active_today)
            if prev_weights is not None and not prev_weights.empty:
                top_weight_sym.loc[t] = prev_weights.idxmax()
                top_weight_pct.loc[t] = float(prev_weights.max())
            continue

        # Rebalance (either scheduled or the very first observation)
        if prev_weights is None or t in rebal_dates:
            active_mcap = mcap.loc[active_today]
            raw = active_mcap / active_mcap.sum()
            w = iterative_cap(raw, cap=cap)
            # Reindex to full symbol space so drift math is stable (0 for inactive)
            weights_today = pd.Series(0.0, index=wide.columns)
            weights_today.loc[w.index] = w.values
        else:
            r_t = ret.loc[t].fillna(0.0)
            # Prior-day weight × (1 + today's return)
            grown = prev_weights * (1.0 + r_t)
            denom = grown.sum()
            if denom <= 0 or not np.isfinite(denom):
                # Degenerate — force a rebalance
                active_mcap = mcap.loc[active_today]
                raw = active_mcap / active_mcap.sum()
                w = iterative_cap(raw, cap=cap)
                weights_today = pd.Series(0.0, index=wide.columns)
                weights_today.loc[w.index] = w.values
            else:
                weights_today = grown / denom

                # Ensure inactive stocks (NaN close today) don't hold non-zero weight
                inactive_mask = wide.loc[t].isna()
                if inactive_mask.any():
                    weights_today.loc[inactive_mask] = 0.0
                    s = weights_today.sum()
                    if s > 0:
                        weights_today = weights_today / s
                # Enforce cap post-drift as well (drift can slowly grow a stock past cap)
                nz = weights_today[weights_today > 0]
                if not nz.empty and nz.max() > cap + 1e-6:
                    capped = iterative_cap(nz, cap=cap)
                    weights_today = pd.Series(0.0, index=wide.columns)
                    weights_today.loc[capped.index] = capped.values

        # Aggregate today's return using prior-day weights (avoid look-ahead)
        if prev_weights is not None:
            r_t = ret.loc[t].fillna(0.0)
            sector_ret_today = float((prev_weights * r_t).sum())
        else:
            sector_ret_today = 0.0
        ret_mcw.loc[t] = sector_ret_today

        # Equal-weighted return across today's active stocks
        r_active = ret.loc[t, active_today].dropna()
        ret_ew.loc[t] = float(r_active.mean()) if len(r_active) else 0.0

        n_active_series.loc[t] = int(len(active_today))
        nz = weights_today[weights_today > 0]
        if not nz.empty:
            top_sym = nz.idxmax()
            top_weight_sym.loc[t] = top_sym
            top_weight_pct.loc[t] = float(nz.max())

        prev_weights = weights_today

    # Compound to levels
    level = BASE_LEVEL * (1.0 + ret_mcw.fillna(0.0)).cumprod()
    level_ew = BASE_LEVEL * (1.0 + ret_ew.fillna(0.0)).cumprod()

    out = pd.DataFrame(
        {
            "sector": sector,
            "date": dates,
            "level": level.values,
            "level_ew": level_ew.values,
            "ret": ret_mcw.values,
            "ret_ew": ret_ew.values,
            "n_active": n_active_series.values,
            "top_weight_symbol": top_weight_sym.values,
            "top_weight_pct": top_weight_pct.values,
        }
    )

    stats = SectorBuildStats(
        sector=sector,
        n_stocks_total=n_total,
        n_stocks_priced=n_priced,
        n_stocks_seasoned=n_seasoned,
        n_stocks_used=n_seasoned,
        n_rebalances=n_rebal,
        n_dates=len(dates),
    )
    return out, stats


# --------------------------------------------------------------------------- #
# Top-level entry
# --------------------------------------------------------------------------- #


def build_sector_series(
    stocks_df: pd.DataFrame,
    prices_df: pd.DataFrame,
    *,
    cap: float = DEFAULT_CAP,
    seasoning: int = DEFAULT_SEASONING_DAYS,
    stale_limit: int = DEFAULT_STALE_LIMIT,
    min_stocks: int = DEFAULT_MIN_STOCKS,
    sectors: Iterable[str] | None = None,
) -> tuple[pd.DataFrame, list[SectorBuildStats]]:
    """
    Build a long-format sector-series DataFrame across all sectors present in
    stocks_df.

    Parameters
    ----------
    stocks_df : DataFrame
        Must contain columns 'symbol', 'sector', 'market_cap_inr'. Rows with
        null sector are dropped silently.
    prices_df : DataFrame
        Must contain columns 'symbol', 'date' (parseable), 'close'.
    cap : float
        Single-stock weight cap (default 0.20 per PHASE_2_RESEARCH.md §5.2).
    seasoning : int
        Minimum trading-day observations required before a stock is eligible.
    stale_limit : int
        Max sessions to forward-fill a missing close before treating stock as
        inactive.
    min_stocks : int
        Minimum active stocks per date/sector for a level update. Sectors with
        fewer seasoned constituents overall are skipped entirely.
    sectors : optional Iterable[str]
        Restrict to a subset of sector names (useful for tests / partial runs).

    Returns
    -------
    (long_df, stats_list)
        long_df has columns:
          sector, date, level, level_ew, ret, ret_ew,
          n_active, top_weight_symbol, top_weight_pct
        stats_list is one SectorBuildStats per sector attempted.
    """
    # -- Prepare stocks
    stocks = stocks_df.copy()
    stocks["symbol"] = stocks["symbol"].astype(str).str.upper()
    stocks = stocks[stocks["sector"].notna()]
    if sectors is not None:
        stocks = stocks[stocks["sector"].isin(list(sectors))]
    if stocks.empty:
        return pd.DataFrame(), []

    # -- Prepare prices
    p = prices_df.copy()
    p["symbol"] = p["symbol"].astype(str).str.upper()
    if not np.issubdtype(p["date"].dtype, np.datetime64):
        p["date"] = pd.to_datetime(p["date"], errors="coerce")
    p = p.dropna(subset=["date", "close"])
    p = p[p["close"] > 0]

    universe_symbols = set(stocks["symbol"].unique())
    p = p[p["symbol"].isin(universe_symbols)]

    # -- Wide pivot (dates × symbols) once; reuse per sector via column slice
    wide_all = (
        p.pivot_table(index="date", columns="symbol", values="close", aggfunc="last")
        .sort_index()
    )

    all_stats: list[SectorBuildStats] = []
    all_rows: list[pd.DataFrame] = []

    for sector, sector_group in stocks.groupby("sector"):
        sector_symbols = [s for s in sector_group["symbol"].unique() if s in wide_all.columns]
        wide_sector = wide_all[sector_symbols] if sector_symbols else wide_all.iloc[:, :0]

        rows, stats = _build_one_sector(
            sector=str(sector),
            stocks_df=sector_group,
            prices_wide=wide_sector,
            cap=cap,
            seasoning=seasoning,
            stale_limit=stale_limit,
            min_stocks=min_stocks,
        )
        all_stats.append(stats)
        if rows is not None:
            all_rows.append(rows)

    if not all_rows:
        return pd.DataFrame(), all_stats

    long_df = pd.concat(all_rows, ignore_index=True)
    long_df = long_df.sort_values(["sector", "date"]).reset_index(drop=True)
    return long_df, all_stats
