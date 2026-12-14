"""
Strategy scan runner — applies a Strategy across the whole universe and persists
results to `{strategy}_cache`, mirroring how technical/fvg/momentum caches work.

Reused by:
  - the daily scan job (schedulers/daily_refresh) to keep results fresh, and
  - the manual populate/refresh path.

The universe comes from the in-memory OHLC cache (a fast dict copy per symbol —
no disk I/O), so a full pass is cheap relative to the ingestion.
"""

from __future__ import annotations

import logging
import re
import time
import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime, timezone
from typing import Any

import pandas as pd
from engines.indicators import IndicatorEngine

from .base import MarketContext, Strategy, SymbolContext

log = logging.getLogger("finai_edge.strategy_runner")

MIN_ROWS = 210  # need EMA200 warmup

# Records the scan_id + wall-clock time of the last write to each strategy
# cache collection, purely so GET endpoints (api/screener.py) can log/report
# "which scan produced what you're reading right now" without any Mongo schema
# change (nothing is persisted — this is process-local, log/response only).
_CACHE_META: dict[str, dict[str, Any]] = {}

ProgressCallback = Callable[[int, int], Awaitable[None]]


def _new_scan_id(prefix: str) -> str:
    """Fallback scan_id generator for any caller that runs a strategy scan
    without one from run_daily_scan() (e.g. a manual populate script)."""
    now = datetime.now(timezone.utc)
    return f"{prefix}-{now:%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:6]}"


async def run_strategy_scan(
    db,
    strategy: Strategy,
    *,
    company_map: dict | None = None,
    market: MarketContext | None = None,
) -> int:
    """Evaluate `strategy` for every cached symbol; replace its result cache.
    Returns the number of qualifying results."""
    from services.ohlc_downloader import get_cached_symbols, load_stock_dataframe

    company_map = company_map or {}
    market = market or MarketContext()
    symbols = get_cached_symbols()

    t0 = time.time()
    results: list[dict] = []
    evaluated = 0
    for sym in symbols:
        if sym.startswith("^"):  # skip index benchmark
            continue
        df = load_stock_dataframe(sym)
        if df.empty or len(df) < MIN_ROWS:
            continue
        try:
            ind = IndicatorEngine.compute(df)
            ctx = SymbolContext(
                symbol=sym,
                df=df,
                indicators=ind,
                company_name=company_map.get(sym, sym),
                market=market,
            )
            res = strategy.evaluate(ctx)
            evaluated += 1
            if res is not None:
                results.append(res.to_doc())
        except Exception as e:  # one bad symbol must not abort the scan
            log.warning(f"[{strategy.name}] evaluate failed for {sym}: {e}")

    col = db.get_collection(f"{strategy.name}_cache")
    await col.delete_many({})
    if results:
        await col.insert_many(results)

    log.info(
        f"[{strategy.name}] scan complete: {len(results)} matches from "
        f"{evaluated} evaluated symbols in {time.time() - t0:.1f}s"
    )
    return len(results)


async def run_launchpad_scan(
    db,
    scan_id: str | None = None,
    progress_cb: ProgressCallback | None = None,
    indicator_map: dict[str, Any] | None = None,
    publish: bool = True,
) -> int:
    """
    LaunchPad scan — reads OHLCV DIRECTLY (independent of `fvg_scan_results` and
    the generic ICT FVG scanner). Pipeline per symbol:

        OHLCV → cheap pre-filter (rows, CMP ≥ ₹100)
              → IndicatorEngine (EMA/ATR/…) → EMA200 band
              → LaunchPadStrategy.evaluate (detects the bullish FVG itself and
                applies LaunchPad's OWN close-below-floor validity + location
                + confidence)
              → launchpad_cache

    Performance: the two cheap gates (price ≥ ₹100, EMA200 band) reject most of
    the ~4200 universe before any FVG work, and the FVG detector is a vectorised
    numpy pass over only the last ~250 candles — so a full pass is practical.

    `indicator_map`, when supplied by the Scan Coordinator's Indicators stage,
    is consulted per symbol instead of calling `IndicatorEngine.compute(df)`
    again — the canonical EMA/RSI/MACD/ATR were already computed once. Falls
    back to self-computing for any symbol missing from the map, or when no map
    is given at all (standalone/manual invocation keeps working unchanged).

    `publish` controls how results reach Mongo: True (default) does the
    original self-contained delete_many+insert_many directly against the live
    `launchpad_cache` — unchanged behavior for any standalone caller. False
    (the Coordinator's usage) writes into `launchpad_cache_staging` instead;
    the Coordinator publishes it atomically alongside every other stage's
    output in one "Publish" step, so no partial/empty cache is ever visible.

    `progress_cb(done, total)`, if given, is awaited every 500 symbols scanned
    so a caller (e.g. the Coordinator) can publish live stepper progress.
    """
    from engines.indicators import IndicatorEngine
    from engines.strategies.launchpad import (
        EMA_DIST_MAX,
        EMA_DIST_MIN,
        MIN_PRICE,
        LaunchPadStrategy,
    )
    from services.ohlc_downloader import get_cached_symbols, load_stock_dataframe

    from .base import SymbolContext

    scan_id = scan_id or _new_scan_id("LP")
    log.info(f"[{scan_id}] [launchpad] scan starting")

    t0 = time.time()
    strat = LaunchPadStrategy()
    company = await build_company_map(db)
    symbols = get_cached_symbols()

    results: list[dict] = []
    scanned = fvg_checked = 0
    for i, sym in enumerate(symbols):
        if sym.startswith("^"):  # skip index benchmark
            continue
        df = load_stock_dataframe(sym)
        if df.empty or len(df) < MIN_ROWS:
            continue

        # Cheap gate 1: price filter (last close ≥ ₹100) — no indicator work yet.
        try:
            price = float(df["Close"].iloc[-1])
        except Exception as e:
            log.debug(f"[{sym}] price gate: bad last-close: {e}")
            continue
        if price < MIN_PRICE:
            continue

        # Cheap gate 2: EMA200 trend band. Reuse the precomputed indicator set
        # when available (no second IndicatorEngine.compute for this symbol).
        ind = indicator_map.get(sym) if indicator_map else None
        if ind is None:
            ind = IndicatorEngine.compute(df)
        scanned += 1
        if ind.ema_200_dist_pct is None or not (
            EMA_DIST_MIN <= ind.ema_200_dist_pct <= EMA_DIST_MAX
        ):
            continue

        # Direct FVG detection + validity + location + confidence, inside evaluate.
        fvg_checked += 1
        try:
            ctx = SymbolContext(
                symbol=sym, df=df, indicators=ind, company_name=company.get(sym, sym)
            )
            res = strat.evaluate(ctx)
        except Exception as e:
            log.warning(f"[launchpad] evaluate failed for {sym}: {e}")
            continue
        if res is not None:
            results.append(res.to_doc())

        if (i + 1) % 500 == 0:
            log.info(
                f"[{scan_id}] [launchpad] scanned {i + 1}/{len(symbols)} symbols so far"
            )
            if progress_cb:
                await progress_cb(i + 1, len(symbols))

    if publish:
        col = db.get_collection("launchpad_cache")
        before_count = await col.count_documents({})
        log.info(
            f"[{scan_id}] [launchpad] Mongo before delete_many: {before_count} docs"
        )
        await col.delete_many({})
        after_delete_count = await col.count_documents({})
        log.info(
            f"[{scan_id}] [launchpad] Mongo after delete_many: {after_delete_count} docs"
        )
        if results:
            await col.insert_many(results)
        after_insert_count = await col.count_documents({})
        log.info(
            f"[{scan_id}] [launchpad] Mongo after insert_many: {after_insert_count} docs"
        )
    else:
        from engines.orchestration.publish import write_staged

        after_insert_count = await write_staged(db, "launchpad_cache", results)

    _CACHE_META["launchpad_cache"] = {
        "scan_id": scan_id,
        "written_at": datetime.now(timezone.utc),
        "count": after_insert_count,
    }
    if progress_cb:
        await progress_cb(len(symbols), len(symbols))
    log.info(
        f"[launchpad] direct OHLCV scan: {len(results)} matches "
        f"(EMA-band survivors {fvg_checked}, indicators computed {scanned}) "
        f"in {time.time() - t0:.1f}s"
    )
    log.info(
        f"[{scan_id}] [launchpad] scan finished: {len(results)} matches, {time.time() - t0:.1f}s"
    )
    return len(results)


# Backward-compatible alias — LaunchPad no longer reads any FVG cache, but callers
# that still import the old name keep working.
run_launchpad_from_cache = run_launchpad_scan


async def run_alphazone_scan(
    db,
    scan_id: str | None = None,
    progress_cb: ProgressCallback | None = None,
    indicator_map: dict[str, Any] | None = None,
    publish: bool = True,
) -> int:
    """
    Alpha Zone scan — reads OHLCV DIRECTLY (independent of `smc_scanner_results`
    and the shared SMC scanner). Pipeline per symbol:

        OHLCV → cheap pre-filter (rows, CMP ≥ ₹200)
              → IndicatorEngine (EMA200 dist, ATR) → EMA200 band [-35%, +40%]
              → dedicated internal bullish OB detector (close-below-floor validity)
              → nearest valid zone price is reacting to (In / ≤1.5% / ≤3%)
              → Institutional Score + Confidence + ATR trade plan (RR 3.0)
              → alpha_zone_cache

    Two O(1) gates reject most of the ~4200 universe before OB work, and OB
    detection is a bounded (~500-bar) numpy pass — so a full scan is practical.

    `indicator_map` / `publish` behave exactly as documented on
    `run_launchpad_scan` above — reuse the Coordinator's precomputed indicators
    instead of recomputing, and stage-not-publish when driven by the
    Coordinator so the atomic "Publish" step controls when this cache updates.

    `progress_cb(done, total)`, if given, is awaited every 500 symbols scanned
    so a caller (e.g. the Coordinator) can publish live stepper progress.
    """
    from engines.indicators import IndicatorEngine
    from engines.strategies.alpha_zone import build_alphazone_result
    from engines.strategies.alpha_zone_ob import nearest_reacting_ob
    from services.ohlc_downloader import get_cached_symbols, load_stock_dataframe

    MIN_PRICE = 200.0
    EMA_DIST_MIN, EMA_DIST_MAX = -35.0, 40.0

    scan_id = scan_id or _new_scan_id("AZ")
    log.info(f"[{scan_id}] [alpha_zone] scan starting")

    t0 = time.time()
    company = await build_company_map(db)
    symbols = get_cached_symbols()

    results: list[dict] = []
    scanned = ob_checked = 0
    for i, sym in enumerate(symbols):
        if sym.startswith("^"):
            continue
        df = load_stock_dataframe(sym)
        if df.empty or len(df) < MIN_ROWS:
            continue
        try:
            price = float(df["Close"].iloc[-1])
        except Exception as e:
            log.debug(f"[{sym}] price gate: bad last-close: {e}")
            continue
        if price < MIN_PRICE:  # gate 1: ₹200 floor
            continue

        # gate 2: EMA200 band. Reuse the precomputed indicator set when available.
        ind = indicator_map.get(sym) if indicator_map else None
        if ind is None:
            ind = IndicatorEngine.compute(df)
        scanned += 1
        if ind.ema_200_dist_pct is None or not (
            EMA_DIST_MIN <= ind.ema_200_dist_pct <= EMA_DIST_MAX
        ):
            continue

        ob_checked += 1
        try:
            ob = nearest_reacting_ob(df, price)
            if ob is None:
                continue
            res = build_alphazone_result(
                symbol=sym,
                company_name=company.get(sym, sym),
                ltp=price,
                ob=ob,
                ema200_dist_pct=ind.ema_200_dist_pct,
                atr=ind.atr_14,
                avg_volume=ind.avg_volume_20,
            )
        except Exception as e:
            log.warning(f"[alpha_zone] evaluate failed for {sym}: {e}")
            continue
        if res is not None:
            results.append(res)

        if (i + 1) % 500 == 0:
            log.info(
                f"[{scan_id}] [alpha_zone] scanned {i + 1}/{len(symbols)} symbols so far"
            )
            if progress_cb:
                await progress_cb(i + 1, len(symbols))

    if publish:
        col = db.get_collection("alpha_zone_cache")
        before_count = await col.count_documents({})
        log.info(
            f"[{scan_id}] [alpha_zone] Mongo before delete_many: {before_count} docs"
        )
        await col.delete_many({})
        after_delete_count = await col.count_documents({})
        log.info(
            f"[{scan_id}] [alpha_zone] Mongo after delete_many: {after_delete_count} docs"
        )
        if results:
            await col.insert_many(results)
        after_insert_count = await col.count_documents({})
        log.info(
            f"[{scan_id}] [alpha_zone] Mongo after insert_many: {after_insert_count} docs"
        )
    else:
        from engines.orchestration.publish import write_staged

        after_insert_count = await write_staged(db, "alpha_zone_cache", results)

    _CACHE_META["alpha_zone_cache"] = {
        "scan_id": scan_id,
        "written_at": datetime.now(timezone.utc),
        "count": after_insert_count,
    }
    if progress_cb:
        await progress_cb(len(symbols), len(symbols))
    log.info(
        f"[alpha_zone] direct OHLCV scan: {len(results)} matches "
        f"(EMA-band survivors {ob_checked}, indicators computed {scanned}) "
        f"in {time.time() - t0:.1f}s"
    )
    log.info(
        f"[{scan_id}] [alpha_zone] scan finished: {len(results)} matches, {time.time() - t0:.1f}s"
    )
    return len(results)


# Backward-compatible alias — Alpha Zone no longer reads the SMC cache.
run_alphazone_from_cache = run_alphazone_scan


_UPSTOX_MASTER_ISIN_CACHE: dict[str, str] = {}
_UPSTOX_MASTER_NAME_CACHE: dict[str, str] = {}


def _resolve_missing_isins(
    missing_symbols: set[str],
) -> tuple[dict[str, str], dict[str, str]]:
    """Resolve ISINs and company names for any symbols not present in the local CSV
    (e.g. BE/BZ series or newly migrated symbols) by querying the Upstox instrument master."""
    global _UPSTOX_MASTER_ISIN_CACHE, _UPSTOX_MASTER_NAME_CACHE
    needed = {s.upper() for s in missing_symbols if s} - set(_UPSTOX_MASTER_ISIN_CACHE.keys())
    if needed:
        try:
            from scripts.refresh_upstox_symbols import fetch_instrument_master

            master_df = fetch_instrument_master()
            matches = master_df[
                (master_df["segment"].isin(["NSE_EQ", "BSE_EQ"]))
                & (master_df["trading_symbol"].str.upper().isin(needed))
            ]
            for _, r in matches.iterrows():
                sym = str(r.get("trading_symbol", "")).strip().upper()
                name = str(r.get("name", "")).strip()
                isin = str(r.get("isin", "")).strip()
                if sym and isin and sym not in _UPSTOX_MASTER_ISIN_CACHE:
                    _UPSTOX_MASTER_ISIN_CACHE[sym] = isin
                if sym and name and sym not in _UPSTOX_MASTER_NAME_CACHE:
                    _UPSTOX_MASTER_NAME_CACHE[sym] = name
        except Exception as e:
            log.warning(f"[ipo_vintage] Failed to resolve missing ISINs from master: {e}")

    resolved_names = {s: _UPSTOX_MASTER_NAME_CACHE[s] for s in missing_symbols if s in _UPSTOX_MASTER_NAME_CACHE}
    resolved_isins = {s: _UPSTOX_MASTER_ISIN_CACHE[s] for s in missing_symbols if s in _UPSTOX_MASTER_ISIN_CACHE}
    return resolved_names, resolved_isins


_RIGHTS_ENTITLEMENT_RE = re.compile(r"-RE\d*$", re.IGNORECASE)

# A genuine IPO day lists a handful of stocks (the median recent first-bar date
# holds 1 symbol; only a few days ever reach 6+). When this many symbols share
# the SAME first price bar, the date is *suspicious*: it may be a backfill /
# re-admission of old stocks rather than new listings. Suspicious does NOT mean
# rejected — a real IPO can land on such a date (MILKYMIST did, with 10 others on
# 2026-08-18). It means "prove it": each symbol on a suspicious date must pass a
# positive Upstox check (`verify_fresh_listing`) before it counts as an IPO.
CLUSTER_START_THRESHOLD = 5


def _is_rights_entitlement(symbol: str) -> bool:
    """`XYZ-RE`, `XYZ-RE1`... are rights-entitlement tickers: they trade for a few
    days on a fresh ISIN while a rights issue runs. The company is not a new listing."""
    return bool(_RIGHTS_ENTITLEMENT_RE.search(symbol or ""))


def _cluster_start_dates(firsts: dict) -> set:
    """First-bar dates shared by >= CLUSTER_START_THRESHOLD symbols."""
    counts: dict = {}
    for ts in firsts.values():
        k = ts.normalize()
        counts[k] = counts.get(k, 0) + 1
    return {k for k, n in counts.items() if n >= CLUSTER_START_THRESHOLD}


# NSE series that belong to the SME platform (Emerge): SM, ST (trade-for-trade) and
# SZ. Upstox's own `security_type` appendix also tags them "SME".
_SME_SERIES = {"SM", "ST", "SZ"}
_BOARD_MAP_CACHE: dict[str, str] | None = None


def _load_board_map() -> dict[str, str] | None:
    """NSE trading_symbol -> "mainboard" | "sme", from the Upstox instrument master.

    Returns None when the master cannot be fetched (callers then reuse a stored
    classification or leave the symbol unverified — never assume mainboard).
    Successful loads are cached for the process lifetime.
    """
    global _BOARD_MAP_CACHE
    if _BOARD_MAP_CACHE is not None:
        return _BOARD_MAP_CACHE
    try:
        from scripts.refresh_upstox_symbols import fetch_instrument_master

        master = fetch_instrument_master()
        nse = master[master["segment"] == "NSE_EQ"]
        is_sme = nse["instrument_type"].isin(_SME_SERIES) | (
            nse["security_type"].astype(str).str.upper() == "SME"
        )
        out: dict[str, str] = {}
        for sym, sme in zip(nse["trading_symbol"].astype(str).str.upper(), is_sme):
            # A symbol is SME only if every NSE row for it is SME.
            out[sym] = "sme" if (sme and out.get(sym, "sme") == "sme") else "mainboard"
        _BOARD_MAP_CACHE = out
        return out
    except Exception as e:
        log.warning(f"[ipo_vintage] could not load board classification: {e}")
        return None


_IPO_TYPE_CACHE: dict[str, str] | None = None


def _load_ipo_issue_types(token: str | None = None) -> dict[str, str] | None:
    """ISIN -> "regular" | "sme" from Upstox's authenticated IPO API
    (`GET /v2/ipos?status=listed`; each item carries `isin` and `issue_type`).

    This is the only source that records an IPO's ORIGINAL category, so it catches
    an SME company that later migrated to the mainboard (whose instrument-master
    series now reads as plain EQ). Needs `UPSTOX_ACCESS_TOKEN`; returns None when
    no token is configured or the call fails, in which case the board falls back
    to the instrument-master series and is recorded as `board_source=instrument_master`.
    """
    global _IPO_TYPE_CACHE
    if _IPO_TYPE_CACHE is not None:
        return _IPO_TYPE_CACHE
    import os

    token = token or os.getenv("UPSTOX_ACCESS_TOKEN")
    if not token:
        return None
    import requests

    out: dict[str, str] = {}
    try:
        page = 1
        while True:
            resp = requests.get(
                "https://api.upstox.com/v2/ipos",
                params={"status": "listed", "page_number": page, "records": 30},
                headers={"Accept": "application/json", "Authorization": f"Bearer {token}"},
                timeout=30,
            )
            resp.raise_for_status()
            body = resp.json()
            for item in body.get("data") or []:
                isin, kind = item.get("isin"), item.get("issue_type")
                if isin and kind in ("regular", "sme"):
                    out[str(isin).strip().upper()] = kind
            total = ((body.get("meta_data") or {}).get("page") or {}).get("total_pages") or 1
            if page >= total:
                break
            page += 1
    except Exception as e:
        log.warning(f"[ipo_vintage] Upstox IPO API unavailable: {e}")
        return None
    _IPO_TYPE_CACHE = out
    return out


def _resolve_board(sym, isin, board_map, ipo_types) -> tuple[str | None, str | None]:
    """(board, source). The IPO API's original issue type wins over the master."""
    kind = (ipo_types or {}).get((isin or "").strip().upper())
    if kind == "regular":
        return "mainboard", "ipo_api"
    if kind == "sme":
        return "sme", "ipo_api"
    b = board_map.get(sym.upper()) if board_map is not None else None
    return (b, "instrument_master") if b else (None, None)


def _strict_candles(instrument_key: str, start_dt, end_dt) -> pd.DataFrame:
    """Daily candles for one key, with failure kept distinguishable from "no data".

    `fetch_upstox_range` swallows every error into an empty frame, which is fine
    for downloading but useless for verification (an outage would read as "no
    prior history"). Here: HTTP 400 `UDAPI100011` (the key does not exist on that
    exchange, e.g. an NSE-only SME IPO has no BSE key) is a definitive empty;
    every other failure raises.
    """
    import requests

    from services.ohlc_downloader import _parse_upstox_candles, safe_get_upstox_candles

    try:
        resp = safe_get_upstox_candles(
            instrument_key, start_dt.strftime("%Y-%m-%d"), end_dt.strftime("%Y-%m-%d")
        )
    except requests.HTTPError as e:
        body = getattr(e.response, "text", "") or ""
        if getattr(e.response, "status_code", None) == 400 and "UDAPI100011" in body:
            return pd.DataFrame()
        raise
    data = resp.get("data") if isinstance(resp, dict) else None
    candles = (data or {}).get("candles", []) if isinstance(data, dict) else []
    return _parse_upstox_candles(candles or [])


def verify_fresh_listing(
    isin: str,
    first_bar: pd.Timestamp,
    symbol: str | None = None,
    candle_fn=None,
) -> tuple[bool | None, int, str | None]:
    """Positive proof that `first_bar` is a genuine first-ever listing.

    Returns (verdict, prior_bars, earliest_prior_date):
      True  — Upstox answered for both exchanges and neither has ANY candle before
              `first_bar` (BSE: a 7-day grace for simultaneous listings).
      False — prior history exists on NSE or BSE: an older company whose recent
              first bar is a data artefact (backfill, re-admission, ISIN change).
      None  — could not be established (no ISIN, rate limit, outage). The caller
              must treat this as "unverified", never as "fresh".

    Verified against the live API: MILKYMIST (real IPO) has no NSE/BSE history;
    LAKSHMIMIL and YOGI, which share its first-bar date, have BSE candles back to
    2016.
    """
    key_isin = isin or ""
    if not str(key_isin).startswith("INE") and symbol:
        _, resolved = _resolve_missing_isins({symbol.upper()})
        key_isin = resolved.get(symbol.upper(), "")
    if not str(key_isin).startswith("INE"):
        return None, 0, None

    candle_fn = candle_fn or _strict_candles
    start = first_bar - pd.Timedelta(days=3650)  # API rejects ranges over 10 years
    checks = (
        (f"NSE_EQ|{key_isin}", first_bar - pd.Timedelta(days=1)),
        (f"BSE_EQ|{key_isin}", first_bar - pd.Timedelta(days=8)),
    )
    prior_bars, earliest = 0, None
    try:
        for key, end in checks:
            df = candle_fn(key, start, end)
            if df is not None and not df.empty:
                prior_bars += len(df)
                d0 = df["date"].iloc[0]
                d0 = d0.strftime("%Y-%m-%d") if hasattr(d0, "strftime") else str(d0)
                earliest = d0 if earliest is None else min(earliest, d0)
    except Exception as e:
        log.warning(f"[ipo_vintage] listing verification failed for {key_isin}: {e}")
        return None, 0, None
    return prior_bars == 0, prior_bars, earliest


def check_bse_trading_prior_to(
    isin: str,
    nse_listing_date: pd.Timestamp,
    fetch_fn=None,
    symbol: str | None = None,
) -> tuple[bool, int, str | None]:
    """Check if a stock had trading history on BSE before its NSE listing.

    Returns (has_prior_bse_history, prior_bse_bars_count, earliest_bse_date).
    - has_prior_bse_history = True  -> Listed on BSE before NSE (NOT a fresh IPO).
    - has_prior_bse_history = False -> Genuine fresh IPO.
    """
    key_isin = isin or ""
    if not key_isin or not str(key_isin).startswith("INE"):
        if symbol:
            _, resolved = _resolve_missing_isins({symbol.upper()})
            key_isin = resolved.get(symbol.upper(), "")

    if not key_isin or not str(key_isin).startswith("INE"):
        return False, 0, None

    if fetch_fn is None:
        from services.ohlc_downloader import fetch_upstox_range

        fetch_fn = fetch_upstox_range

    # 7-day grace window before NSE listing date handles simultaneous IPO listing delays
    cutoff_date = nse_listing_date - pd.Timedelta(days=7)
    start_date = nse_listing_date - pd.Timedelta(days=365 * 10)

    bse_key = f"BSE_EQ|{key_isin}"
    try:
        df_bse = fetch_fn(bse_key, start_date, cutoff_date)
        if df_bse is not None and not df_bse.empty:
            earliest = df_bse["date"].iloc[0]
            earliest_str = (
                earliest.strftime("%Y-%m-%d")
                if hasattr(earliest, "strftime")
                else str(earliest)
            )
            return True, len(df_bse), earliest_str
    except Exception as e:
        log.warning(f"[ipo_vintage] BSE history check failed for {key_isin}: {e}")

    return False, 0, None


async def discover_ipo_listings(db) -> int:
    """Auto-populate `ipo_listings` from the OHLCV cache and verify fresh IPO status
    against BSE history using Upstox — excluding companies that were already trading on
    BSE before their NSE listing.

    The insight: for a genuinely recent listing, the FIRST bar in its price
    history IS its listing candle. `Stock_Data.csv` holds a rolling ~5-year
    window, so a symbol whose first bar sits well after the window's start
    didn't exist before that date — it listed then. A symbol whose first bar is
    at (or near) the window start is simply an older stock clipped by the
    window, and is skipped.

    Additionally, candidate listings are checked against BSE historical trading:
    if a stock was already listed and trading on BSE prior to its NSE listing,
    it is flagged with `is_fresh_ipo=False` and excluded from the active IPO Vintage
    opportunity tracker.
    """
    import pandas as pd

    from services.ohlc_downloader import get_cached_symbols, load_stock_dataframe

    from .ipo_vintage import MAX_LISTING_AGE_DAYS

    symbols = get_cached_symbols()
    if not symbols:
        log.warning(
            "[ipo_vintage] discover: OHLCV universe empty — cannot auto-detect listings"
        )
        return 0

    # Window start = the earliest date across the whole universe; anything first
    # seen within WINDOW_BUFFER_DAYS of it is a clipped old stock, not a listing.
    WINDOW_BUFFER_DAYS = 60
    firsts: dict[str, pd.Timestamp] = {}
    latest = None
    for sym in symbols:
        if sym.startswith("^"):
            continue
        df = load_stock_dataframe(sym)
        if df.empty:
            continue
        d0 = df["Date"].iloc[0]
        firsts[sym] = d0
        last = df["Date"].iloc[-1]
        latest = last if latest is None else max(latest, last)
    if not firsts or latest is None:
        return 0

    window_start = min(firsts.values())
    earliest_real = window_start + pd.Timedelta(days=WINDOW_BUFFER_DAYS)
    age_cutoff = latest - pd.Timedelta(days=MAX_LISTING_AGE_DAYS)
    cluster_dates = _cluster_start_dates(firsts)

    # Real company names and ISINs come from the universe CSV
    names: dict[str, str] = {}
    isins: dict[str, str] = {}
    try:
        import os

        from services.ohlc_downloader import get_downloader_paths

        csv_path = get_downloader_paths()["symbols_csv"]
        if os.path.exists(csv_path):
            udf = pd.read_csv(csv_path)
            udf.columns = udf.columns.str.strip()
            for _, r in udf.iterrows():
                t = str(r.get("trading_symbol", "")).strip().upper()
                n = str(r.get("company_name", "")).strip()
                i = str(r.get("isin", "")).strip()
                if t and n:
                    names[t] = n
                if t and i:
                    isins[t] = i
    except Exception as e:
        log.warning(f"[ipo_vintage] discover: could not load universe metadata: {e}")

    # For candidate symbols missing from the CSV, resolve from Upstox master
    candidates = [
        sym for sym, first_bar in firsts.items()
        if first_bar > earliest_real and first_bar >= age_cutoff
        and not _is_rights_entitlement(sym)
    ]
    missing_candidates = {
        sym.upper() for sym in candidates
        if sym.upper() not in isins or not isins[sym.upper()]
    }
    if missing_candidates:
        extra_names, extra_isins = _resolve_missing_isins(missing_candidates)
        for s, n in extra_names.items():
            if s not in names:
                names[s] = n
        for s, i in extra_isins.items():
            if s not in isins:
                isins[s] = i

    board_map = _load_board_map() if candidates else {}
    ipo_types = _load_ipo_issue_types() if candidates else None

    col = db.get_collection("ipo_listings") if db is not None else None
    existing: dict[str, dict] = {}
    if col is not None:
        existing = {
            d["symbol"]: d async for d in col.find({}, {"_id": 0})
        }

    added = 0
    for sym, first_bar in firsts.items():
        if first_bar <= earliest_real or first_bar < age_cutoff:
            continue
        prev = existing.get(sym)
        if prev and prev.get("source") == "manual":
            continue  # never clobber a human-entered listing date

        # Rights-entitlement tickers are never new listings. Also demote a record
        # an earlier run already stored, so it leaves the live scan.
        if _is_rights_entitlement(sym):
            if col is not None and prev and prev.get("is_fresh_ipo") is not False:
                await col.update_one(
                    {"symbol": sym},
                    {"$set": {"symbol": sym, "is_fresh_ipo": False,
                              "excluded_reason": "rights_entitlement"}},
                )
            continue

        company = names.get(sym.upper(), sym)
        isin = isins.get(sym.upper(), "")

        # Mainboard only. SME (NSE Emerge) listings are never IPO Vintage setups.
        # Original category from the IPO API when available, else the instrument
        # master's series; if neither can say (or both are unreachable) fall back
        # to a verdict stored by an earlier run, else leave the symbol out.
        board, board_source = _resolve_board(sym, isin, board_map, ipo_types)
        if board is None and prev:
            board, board_source = prev.get("board"), prev.get("board_source")
        if board != "mainboard":
            reason = "sme_listing" if board == "sme" else "board_unverified"
            if col is not None and prev and prev.get("is_fresh_ipo") is not False:
                await col.update_one(
                    {"symbol": sym},
                    {"$set": {"symbol": sym, "is_fresh_ipo": False,
                              "excluded_reason": reason,
                              **({"board": "sme", "board_source": board_source}
                                 if board == "sme" else {})}},
                )
            continue

        listing_verified = False
        excluded_reason = None

        if first_bar.normalize() in cluster_dates:
            # Suspicious first-bar date (many symbols share it). Needs positive
            # proof from Upstox; a stored "fresh" flag from an earlier,
            # unverified run is NOT trusted.
            if prev and prev.get("listing_verified"):
                is_fresh_ipo = prev.get("is_fresh_ipo", True)
                bse_bars = prev.get("bse_prior_bars", 0)
                bse_first_date = prev.get("bse_first_date")
                listing_verified = True
            else:
                verdict, bse_bars, bse_first_date = verify_fresh_listing(
                    isin, first_bar, symbol=sym
                )
                if verdict is None:
                    # Could not verify. Keep it out of the lists, but don't
                    # persist a verdict — it is re-checked on the next run.
                    log.info(f"[ipo_vintage] {sym}: unverified cluster-date listing, skipped")
                    if col is not None and prev and prev.get("is_fresh_ipo") is not False:
                        await col.update_one(
                            {"symbol": sym},
                            {"$set": {"symbol": sym, "is_fresh_ipo": False,
                                      "listing_verified": False,
                                      "excluded_reason": "unverified_cluster_start"}},
                        )
                    continue
                is_fresh_ipo = verdict
                listing_verified = True
                if not is_fresh_ipo:
                    excluded_reason = "prior_trading_history"
        elif prev and prev.get("is_fresh_ipo") is not None:
            is_fresh_ipo = prev.get("is_fresh_ipo", True)
            bse_bars = prev.get("bse_prior_bars", 0)
            bse_first_date = prev.get("bse_first_date")
        else:
            has_bse_prior, bse_bars, bse_first_date = check_bse_trading_prior_to(
                isin, first_bar, symbol=sym
            )
            is_fresh_ipo = not has_bse_prior

        doc_to_set = {
            "symbol": sym,
            "company_name": company or sym,
            "listing_date": first_bar.strftime("%Y-%m-%d"),
            "isin": isin,
            "is_fresh_ipo": is_fresh_ipo,
            "bse_prior_bars": bse_bars,
            "bse_first_date": bse_first_date,
            "listing_verified": listing_verified,
            "board": board,
            "board_source": board_source,
            "excluded_reason": excluded_reason,
            "source": "auto",
        }
        if col is not None:
            await col.update_one(
                {"symbol": sym},
                {"$set": doc_to_set},
                upsert=True,
            )
        if is_fresh_ipo:
            added += 1

    log.info(
        f"[ipo_vintage] discover: {added} fresh IPO listing(s) auto-detected "
        f"(window starts {window_start:%Y-%m-%d}, tracking listings after {age_cutoff:%Y-%m-%d})"
    )
    return added


async def run_ipo_vintage_study(db) -> dict:
    """Build the historical study over EVERY listing in the price history and
    persist it to `ipo_vintage_meta` (`_id="study"`).

    Two deliberate differences from the live scan:
      • No age bound — the live scanner only tracks recent listings (they're the
        actionable ones), but the evidence base should be every listing in the
        5-year window, which is a far larger sample (~670 vs ~260).
      • Runs through the SAME `build_ipo_vintage_result`, so the study describes
        this scanner's actual rules rather than a parallel reimplementation.

    Persisted (not computed per request) because the full pass takes tens of
    seconds — far too slow for a GET.
    """
    import pandas as pd

    from services.ohlc_downloader import get_cached_symbols, load_stock_dataframe

    from .ipo_vintage import build_ipo_vintage_result
    from .ipo_vintage_backtest import build_ipo_vintage_study

    # Backend-agnostic universe walk — see discover_ipo_listings() above for why
    # this can no longer read _IN_MEMORY_STOCK_CACHE directly.
    symbols = get_cached_symbols()
    if not symbols:
        return {}

    firsts: dict[str, pd.Timestamp] = {}
    for s in symbols:
        if s.startswith("^"):
            continue
        df = load_stock_dataframe(s)
        if df.empty:
            continue
        firsts[s] = df["Date"].iloc[0]
    if not firsts:
        return {}
    window_start = min(firsts.values())
    cutoff = window_start + pd.Timedelta(days=60)
    cluster_dates = _cluster_start_dates(firsts)
    board_map = _load_board_map()

    # Exclude listings known to be BSE-first
    bse_first_symbols: set[str] = set()
    verified_fresh: set[str] = set()
    if db is not None:
        try:
            bse_first_symbols = {
                d["symbol"]
                async for d in db.get_collection("ipo_listings").find(
                    {"is_fresh_ipo": False}, {"_id": 0, "symbol": 1}
                )
            }
            verified_fresh = {
                d["symbol"]
                async for d in db.get_collection("ipo_listings").find(
                    {"is_fresh_ipo": True, "listing_verified": True},
                    {"_id": 0, "symbol": 1},
                )
            }
        except Exception:
            pass

    t0 = time.time()
    docs: list[dict] = []
    listings = 0
    for sym, first_bar in firsts.items():
        if first_bar <= cutoff or sym in bse_first_symbols:
            continue
        if _is_rights_entitlement(sym):
            continue
        if board_map is not None and board_map.get(sym.upper()) != "mainboard":
            continue  # SME, or not in the master — mainboard IPOs only
        # Cluster-date symbols only count once discovery has verified them.
        if first_bar.normalize() in cluster_dates and sym not in verified_fresh:
            continue
        listings += 1
        try:
            r = build_ipo_vintage_result(
                symbol=sym,
                company_name=sym,
                df=load_stock_dataframe(sym),
                listing_date=first_bar,
                max_age_days=None,
            )
        except Exception as e:
            log.debug(f"[{sym}] ipo_vintage: build_ipo_vintage_result failed: {e}")
            continue
        if r:
            docs.append(r)

    study = build_ipo_vintage_study(docs, headline_horizon=15)
    study["listings_evaluated"] = listings
    study["triggered"] = len(docs)
    study["trigger_rate_pct"] = (
        round(len(docs) / listings * 100.0, 1) if listings else 0.0
    )
    study["sample_start"] = window_start.strftime("%Y-%m-%d")
    study["generated_at"] = datetime.now(timezone.utc)

    await db.get_collection("ipo_vintage_meta").update_one(
        {"_id": "study"},
        {"$set": study},
        upsert=True,
    )
    log.info(
        f"[ipo_vintage] study: {len(docs)} triggered / {listings} listings "
        f"since {window_start:%Y-%m-%d} in {time.time() - t0:.1f}s"
    )
    return study


async def run_ipo_vintage_scan(
    db,
    scan_id: str | None = None,
    progress_cb: ProgressCallback | None = None,
    publish: bool = True,
) -> int:
    """
    IPO Vintage — opening-range breakout on recently listed stocks (no ML).

    Unlike LaunchPad/Alpha Zone, this does NOT scan the full ~2150-symbol
    universe — its universe is the small, explicitly tracked `ipo_listings`
    collection (recently listed stocks only), so a full pass is cheap regardless
    of where in the coordinator pipeline it runs. For each tracked listing,
    `build_ipo_vintage_result` checks whether a session has yet CLOSED above the
    opening candle's HIGH; it reads the same OHLCV cache every other strategy
    uses, so there is no separate ingestion job.

    Missing-listing-candle symbols are counted and logged separately rather than
    silently dropped: a listing whose opening bar isn't in `Stock_Data.csv` is a
    real data-coverage gap (stock listed before the 5-year window starts, or the
    universe CSV predates the listing so it was never downloaded), and a silent
    drop makes the scanner look empty when the real fault is upstream.

    `publish` / `progress_cb` behave exactly as documented on
    `run_launchpad_scan` above.
    """
    from services.ohlc_downloader import load_stock_dataframe

    from .ipo_vintage import build_ipo_vintage_result

    scan_id = scan_id or _new_scan_id("IV")
    log.info(f"[{scan_id}] [ipo_vintage] scan starting")
    t0 = time.time()

    # Keep the tracked universe current automatically — a new listing appears
    # the moment its price history lands, with no manual POST required.
    try:
        await discover_ipo_listings(db)
    except Exception as e:
        log.warning(f"[{scan_id}] [ipo_vintage] listing auto-discovery failed: {e}")

    listings = (
        await db.get_collection("ipo_listings")
        .find({"is_fresh_ipo": {"$ne": False}}, {"_id": 0})
        .to_list(length=5000)
    )

    results: list[dict] = []
    no_price_data: list[str] = []  # symbol absent from the OHLCV cache entirely
    no_signal = 0  # has data, just hasn't broken its opening range
    for i, listing in enumerate(listings):
        symbol = listing.get("symbol")
        if not symbol or _is_rights_entitlement(symbol):
            continue
        df = load_stock_dataframe(symbol)
        if df.empty:
            no_price_data.append(symbol)
            continue
        try:
            res = build_ipo_vintage_result(
                symbol=symbol,
                company_name=listing.get("company_name") or symbol,
                df=df,
                listing_date=listing.get("listing_date"),
                issue_price=listing.get("issue_price"),
            )
        except Exception as e:
            log.warning(f"[ipo_vintage] evaluate failed for {symbol}: {e}")
            continue
        if res is not None:
            results.append(res)
        else:
            no_signal += 1

        if progress_cb and (i + 1) % 50 == 0:
            await progress_cb(i + 1, len(listings))

    if publish:
        col = db.get_collection("ipo_vintage_cache")
        await col.delete_many({})
        if results:
            await col.insert_many(results)
        after_count = len(results)
    else:
        from engines.orchestration.publish import write_staged

        after_count = await write_staged(db, "ipo_vintage_cache", results)

    _CACHE_META["ipo_vintage_cache"] = {
        "scan_id": scan_id,
        "written_at": datetime.now(timezone.utc),
        "count": after_count,
    }
    if progress_cb:
        await progress_cb(len(listings), len(listings))

    by_status = {"live": 0, "stopped": 0, "expired": 0}
    for r in results:
        st = r.get("setup_status", "expired")
        by_status[st] = by_status.get(st, 0) + 1
    log.info(
        f"[{scan_id}] [ipo_vintage] scan finished: {by_status['live']} LIVE setups "
        f"(+{by_status['stopped']} stopped, {by_status['expired']} expired = track record only) "
        f"from {len(listings)} tracked listings — {no_signal} tracked but no breakout yet — "
        f"in {time.time() - t0:.1f}s"
    )
    # Refresh the historical study alongside the live setups so the proof panel
    # never drifts out of sync with the cards.
    try:
        await run_ipo_vintage_study(db)
    except Exception as e:
        log.warning(f"[{scan_id}] [ipo_vintage] study build failed: {e}")

    if no_price_data:
        # Loud on purpose: this is a data-coverage gap (stale universe CSV or a
        # listing predating Stock_Data.csv), not "no setups today".
        log.warning(
            f"[{scan_id}] [ipo_vintage] {len(no_price_data)} tracked listing(s) have NO price data "
            f"in the OHLCV cache and were skipped: {', '.join(no_price_data[:20])}"
            f"{'…' if len(no_price_data) > 20 else ''} "
            f"— refresh the universe (scripts/refresh_upstox_symbols.py) and re-run the download."
        )
    return len(results)


async def build_company_map(db) -> dict:
    """Symbol → company_name, sourced from the existing screener_cache."""
    out: dict = {}
    async for d in db.get_collection("screener_cache").find(
        {}, {"symbol": 1, "company_name": 1, "_id": 0}
    ):
        if d.get("symbol"):
            out[d["symbol"]] = d.get("company_name") or d["symbol"]
    return out
