"""
Sector Xpert data refresh.
==========================

Recomputes the Sector Xpert exports (in ``frontend/public/sector-xpert/``) from
the shared ``backend/data/Stock_Data.csv``
(the same OHLCV file the daily scan maintains):

  * per-stock trailing / quarterly returns  -> ``master.csv``  (return columns only)
  * per-sector daily index series           -> ``sector_series/<Sector>.csv``
  * canonical as-of date                    -> ``data_manifest.json``

Isolation guarantees (this must never disturb the screener pipeline):

  * ``Stock_Data.csv`` is only ever READ, and the file handle is held just long
    enough to copy its bytes into memory. On Windows an open handle can make the
    scan's atomic file-replace fail, so we keep that window to ~1 second.
  * Outputs go to ``frontend/public/sector-xpert/`` (served statically by Vercel);
    only the run-status file is written under ``backend/data/sector_xpert/``.
    No MongoDB writes.
  * Outputs are written to temp files and swapped in only after every step
    succeeded; any failure leaves the previous data exactly as it was.
  * The formulas mirror Sector-Xpert's ``compute_returns.py`` and
    ``phase2/build_sector_series.py`` (series code is vendored unchanged).

Sector membership (which stock belongs to which sector, its market cap, ISIN) is
taken from the existing ``master.csv``; this refresh updates prices, not the
universe.
"""

from __future__ import annotations

import io
import json
import logging
import re
import threading
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from services.sector_xpert_series import build_sector_series

log = logging.getLogger("finai_edge.sector_xpert_refresh")

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
REPO_DIR = BACKEND_DIR.parent
STOCK_DATA_CSV = BACKEND_DIR / "data" / "Stock_Data.csv"
# The dataset lives in the frontend's public folder: Vercel serves it as static
# files, so the Sector Xpert page never calls this backend. Refresh locally, then
# commit + push and Vercel picks up the new files.
DATA_DIR = REPO_DIR / "frontend" / "public" / "sector-xpert"
MASTER_CSV = DATA_DIR / "master.csv"
MANIFEST_JSON = DATA_DIR / "data_manifest.json"
SERIES_DIR = DATA_DIR / "sector_series"
# Run state is not part of the published data: keep it out of the served folder.
STATUS_DIR = BACKEND_DIR / "data" / "sector_xpert"
STATUS_JSON = STATUS_DIR / "refresh_status.json"

TRAILING_MONTHS = list(range(1, 13))
TRAILING_YEARS = list(range(1, 6))
QUARTER_LOOKBACK_YEARS = 5
MIN_SECTORS = 15  # sanity gate: the real dataset has 22

_state_lock = threading.Lock()
_state: dict = {"status": "idle"}


# ── status ────────────────────────────────────────────────────────────────────


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _persist(state: dict) -> None:
    try:
        STATUS_DIR.mkdir(parents=True, exist_ok=True)
        tmp = STATUS_JSON.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(state, indent=2, default=str), encoding="utf-8")
        tmp.replace(STATUS_JSON)
    except OSError:
        log.warning("Could not persist sector refresh status", exc_info=True)


def get_status() -> dict:
    with _state_lock:
        if _state.get("status") != "idle":
            return dict(_state)
    if STATUS_JSON.exists():
        try:
            saved = json.loads(STATUS_JSON.read_text(encoding="utf-8"))
            # A "running" status on disk with no live thread means the server
            # restarted mid-run; report it as interrupted rather than stuck.
            if saved.get("status") == "running":
                saved["status"] = "failed"
                saved["error"] = "Interrupted (server restarted during the refresh)"
            return saved
        except (OSError, ValueError):
            pass
    return {"status": "idle"}


def is_running() -> bool:
    with _state_lock:
        return _state.get("status") == "running"


def _set(**kw) -> None:
    with _state_lock:
        _state.update(kw)
        snapshot = dict(_state)
    _persist(snapshot)


# ── returns (mirrors Sector-Xpert compute_returns.py) ─────────────────────────


def _last_on_or_before(idx: pd.DatetimeIndex, d):
    sub = idx[idx <= d]
    return sub.max() if len(sub) else None


def _pct_vec(ref: np.ndarray, past: np.ndarray) -> np.ndarray:
    with np.errstate(divide="ignore", invalid="ignore"):
        out = ref / past - 1.0
    bad = ~np.isfinite(ref) | ~np.isfinite(past) | (past <= 0)
    out[bad] = np.nan
    return out


def _quarter_windows(ref_date: pd.Timestamp, min_date: pd.Timestamp):
    cutoff_start = ref_date - pd.DateOffset(years=QUARTER_LOOKBACK_YEARS)
    out = []
    y, q = int(ref_date.year), (int(ref_date.month) - 1) // 3 + 1
    while True:
        q_start = pd.Timestamp(year=y, month=(q - 1) * 3 + 1, day=1)
        q_end = pd.Timestamp(year=y, month=q * 3, day=1) + pd.offsets.MonthEnd(0)
        end_used = min(q_end, ref_date)
        prior_ref = q_start - pd.Timedelta(days=1)
        if q_start < cutoff_start and q_start < min_date:
            break
        out.append((f"{y}-Q{q}", end_used, prior_ref))
        q -= 1
        if q == 0:
            q, y = 4, y - 1
        if y < min_date.year - 1:
            break
    return out


def _compute_returns(wide: pd.DataFrame, ref_date: pd.Timestamp, min_date: pd.Timestamp) -> pd.DataFrame:
    """Index = symbol; columns named like master.csv ('1M Return', '1Y Return', '2026-Q4')."""
    idx = wide.index
    ref_row = wide.loc[ref_date].to_numpy(dtype=float)
    cols: dict[str, np.ndarray] = {}

    for n in TRAILING_MONTHS:
        d = _last_on_or_before(idx, ref_date - pd.Timedelta(days=30 * n))
        cols[f"{n}M Return"] = (
            np.full(len(wide.columns), np.nan) if d is None else _pct_vec(ref_row, wide.loc[d].to_numpy(dtype=float))
        )
    for n in TRAILING_YEARS:
        d = _last_on_or_before(idx, ref_date - pd.Timedelta(days=365 * n))
        cols[f"{n}Y Return"] = (
            np.full(len(wide.columns), np.nan) if d is None else _pct_vec(ref_row, wide.loc[d].to_numpy(dtype=float))
        )
    for label, q_end, prior_ref in _quarter_windows(ref_date, min_date):
        end_d = _last_on_or_before(idx, q_end)
        prior_d = _last_on_or_before(idx, prior_ref)
        if end_d is None or prior_d is None or end_d <= prior_d:
            cols[label] = np.full(len(wide.columns), np.nan)
        else:
            cols[label] = _pct_vec(
                wide.loc[end_d].to_numpy(dtype=float), wide.loc[prior_d].to_numpy(dtype=float)
            )
    return pd.DataFrame(cols, index=wide.columns)


# ── pipeline ──────────────────────────────────────────────────────────────────


def _slug(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "_", name).strip("_")


def _read_prices() -> pd.DataFrame:
    if not STOCK_DATA_CSV.exists():
        raise RuntimeError("Stock_Data.csv not found")
    # Hold the file open only for the byte copy (see module docstring).
    with open(STOCK_DATA_CSV, "rb") as fh:
        raw = fh.read()
    try:
        return pd.read_csv(
            io.BytesIO(raw),
            usecols=["symbol", "date", "close"],
            dtype={"symbol": str},
            parse_dates=["date"],
        )
    finally:
        del raw


def _run() -> dict:
    t0 = time.time()
    if not MASTER_CSV.exists():
        raise RuntimeError("Sector master data is missing (nothing to refresh from)")

    prev_asof = None
    if MANIFEST_JSON.exists():
        prev_asof = json.loads(MANIFEST_JSON.read_text(encoding="utf-8")).get("data_as_of")

    master = pd.read_csv(MASTER_CSV, dtype={"NSE Symbol": str})
    base = master[master["Sector"].notna()].copy()
    base["NSE Symbol"] = base["NSE Symbol"].astype(str).str.upper()
    universe = set(base["NSE Symbol"])

    _set(step="Reading price data")
    prices = _read_prices()
    prices["symbol"] = prices["symbol"].str.upper()
    prices = prices.dropna(subset=["date", "close"])
    prices = prices[(prices["close"] > 0) & prices["symbol"].isin(universe)]
    if prices.empty:
        raise RuntimeError("No price rows matched the sector universe")

    ref_date = prices["date"].max()
    min_date = prices["date"].min()
    if prev_asof and ref_date.date().isoformat() < str(prev_asof):
        raise RuntimeError(
            f"Price data ends {ref_date.date()} which is older than the current "
            f"sector data ({prev_asof}); refusing to go backwards"
        )

    _set(step="Computing returns")
    wide = (
        prices.pivot_table(index="date", columns="symbol", values="close", aggfunc="last")
        .sort_index()
        .ffill()
    )
    returns = _compute_returns(wide, ref_date, min_date)

    _set(step="Building sector series")
    stocks_df = pd.DataFrame(
        {
            "symbol": base["NSE Symbol"].to_numpy(),
            "sector": base["Sector"].to_numpy(),
            "market_cap_inr": (pd.to_numeric(base["Market Cap (INR Cr)"], errors="coerce") * 1e7).to_numpy(),
        }
    )
    series_df, stats = build_sector_series(stocks_df, prices[["symbol", "date", "close"]])
    n_sectors = 0 if series_df.empty else series_df["sector"].nunique()
    if n_sectors < MIN_SECTORS:
        raise RuntimeError(f"Only {n_sectors} sectors were produced (expected ~22); keeping existing data")

    # ---- everything computed: write temp files, then swap ----------------------
    _set(step="Saving")
    SERIES_DIR.mkdir(parents=True, exist_ok=True)
    staged: list[tuple[Path, Path]] = []
    for sector, grp in series_df.groupby("sector"):
        dest = SERIES_DIR / f"{_slug(str(sector))}.csv"
        tmp = dest.with_suffix(".csv.tmp")
        grp.assign(date=grp["date"].dt.strftime("%Y-%m-%d")).to_csv(tmp, index=False)
        staged.append((tmp, dest))

    new_master = master.copy()
    sym_up = new_master["NSE Symbol"].astype(str).str.upper()
    for col in [c for c in master.columns if c in returns.columns]:
        new_master[col] = sym_up.map(returns[col])
    # Stocks that were in the old file but have no prices keep NaN returns.
    new_master["Data Date"] = ref_date.date().isoformat()
    master_tmp = MASTER_CSV.with_suffix(".csv.tmp")
    new_master.to_csv(master_tmp, index=False)

    manifest = {}
    if MANIFEST_JSON.exists():
        manifest = json.loads(MANIFEST_JSON.read_text(encoding="utf-8"))
    manifest["data_as_of"] = ref_date.date().isoformat()
    manifest["generated_at"] = _now_iso()
    manifest["refreshed_from"] = "Stock_Data.csv (in-app refresh)"
    manifest_tmp = MANIFEST_JSON.with_suffix(".json.tmp")
    manifest_tmp.write_text(json.dumps(manifest, indent=2, default=str), encoding="utf-8")

    for tmp, dest in staged:
        tmp.replace(dest)
    master_tmp.replace(MASTER_CSV)
    manifest_tmp.replace(MANIFEST_JSON)

    return {
        "data_as_of": ref_date.date().isoformat(),
        "previous_as_of": prev_asof,
        "sectors": int(n_sectors),
        "stocks_with_returns": int(returns["1M Return"].notna().sum()),
        "series_from": series_df["date"].min().date().isoformat(),
        "seconds": round(time.time() - t0, 1),
    }


def _worker() -> None:
    try:
        result = _run()
        _set(status="done", step=None, finished_at=_now_iso(), result=result, error=None)
        log.info("Sector Xpert refresh finished: %s", result)
    except Exception as e:  # noqa: BLE001 - surfaced to the admin UI, files untouched
        log.error("Sector Xpert refresh failed: %s\n%s", e, traceback.format_exc())
        _set(status="failed", step=None, finished_at=_now_iso(), error=str(e))


def start_refresh(started_by: str | None = None) -> bool:
    """Start a background refresh. Returns False if one is already running."""
    with _state_lock:
        if _state.get("status") == "running":
            return False
        _state.clear()
        _state.update({"status": "running", "step": "Starting", "started_at": _now_iso(), "started_by": started_by})
        snapshot = dict(_state)
    _persist(snapshot)
    threading.Thread(target=_worker, name="sector-xpert-refresh", daemon=True).start()
    return True
