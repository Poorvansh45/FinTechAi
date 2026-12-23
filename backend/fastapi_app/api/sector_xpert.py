"""
Sector Xpert — read-only sector intelligence endpoints.
======================================================

Serves the sector -> stocks -> returns dataset produced by the Sector Xpert
pipeline. This module never writes anything and never calls an external
service: it only reads the CSV/JSON exports under ``backend/data/sector_xpert``.

Authentication comes from ``AuthGuardMiddleware`` (deny by default), so these
routes need no extra dependency and are NOT listed in PUBLIC_PATHS.
"""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from threading import Lock

import pandas as pd
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from services import sector_xpert_refresh
from utils.auth import get_current_user, require_not_demo

log = logging.getLogger("finai_edge.sector_xpert")

router = APIRouter(prefix="/api/v2/sector-xpert", tags=["Sector Xpert"])

DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "sector_xpert"
MASTER_CSV = DATA_DIR / "master.csv"
MANIFEST_JSON = DATA_DIR / "data_manifest.json"
SERIES_DIR = DATA_DIR / "sector_series"

_TRAILING = re.compile(r"^(\d+)[MY] Return$")

_cache: dict = {"mtime": None, "payload": None}
_lock = Lock()


def _num(v):
    """NaN / empty -> None so the payload is valid JSON."""
    if v is None:
        return None
    try:
        if pd.isna(v):
            return None
    except (TypeError, ValueError):
        pass
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _build_payload() -> dict:
    df = pd.read_csv(MASTER_CSV)
    return_cols = [c for c in df.columns if _TRAILING.match(str(c))]
    # "1M Return" -> "1M"; keeps the order they appear in the file.
    period_keys = {c: c.replace(" Return", "") for c in return_cols}

    stocks = []
    for row in df.to_dict(orient="records"):
        stocks.append(
            {
                "name": row.get("Stock Name"),
                "symbol": row.get("NSE Symbol"),
                "sector": row.get("Sector"),
                "mcap_bucket": row.get("Market Cap") or "Unknown",
                "mcap_cr": _num(row.get("Market Cap (INR Cr)")),
                "returns": {period_keys[c]: _num(row.get(c)) for c in return_cols},
            }
        )

    data_as_of = None
    if "Data Date" in df.columns:
        dates = df["Data Date"].dropna().astype(str)
        data_as_of = dates.max() if len(dates) else None
    if MANIFEST_JSON.exists():
        try:
            data_as_of = json.loads(MANIFEST_JSON.read_text(encoding="utf-8")).get(
                "data_as_of", data_as_of
            )
        except (OSError, ValueError):
            log.warning("Could not read sector_xpert manifest", exc_info=True)

    return {
        "data_as_of": data_as_of,
        "periods": list(period_keys.values()),
        "stocks": stocks,
    }


@router.get("/overview")
def get_overview():
    """Every stock with its sector, market-cap bucket and trailing returns."""
    if not MASTER_CSV.exists():
        raise HTTPException(503, "Sector data has not been published yet")
    mtime = MASTER_CSV.stat().st_mtime
    with _lock:
        if _cache["mtime"] != mtime:
            _cache["payload"] = _build_payload()
            _cache["mtime"] = mtime
        return _cache["payload"]


def _slug(name: str) -> str:
    """"Automobile & Auto Components" -> "Automobile_Auto_Components"."""
    return re.sub(r"[^A-Za-z0-9]+", "_", name).strip("_")


_series_cache: dict[str, tuple[float, list]] = {}


@router.get("/series")
def get_sector_series(sector: str = Query(..., min_length=1, max_length=80)):
    """Daily cap-weighted index level for one sector: [{d: date, v: level}, ...]."""
    # Only ever open a file we listed ourselves, never a path built from input.
    files = {p.stem: p for p in SERIES_DIR.glob("*.csv")} if SERIES_DIR.exists() else {}
    path = files.get(_slug(sector))
    if path is None:
        raise HTTPException(404, "Unknown sector")
    mtime = path.stat().st_mtime
    with _lock:
        hit = _series_cache.get(path.stem)
        if hit is None or hit[0] != mtime:
            df = pd.read_csv(path, usecols=["date", "level"]).dropna()
            points = [{"d": d, "v": round(float(v), 4)} for d, v in zip(df["date"], df["level"])]
            _series_cache[path.stem] = (mtime, points)
        return {"sector": sector, "points": _series_cache[path.stem][1]}


# ── Admin: refresh the dataset from Stock_Data.csv ───────────────────────────

# Same admin as the screener's manual scan trigger.
ADMIN_EMAIL = "poorvanshnandwar145@gmail.com"


def _require_admin(request: Request) -> None:
    user = getattr(request.state, "user", {}) or {}
    if (user.get("email") or "").strip().lower() != ADMIN_EMAIL:
        raise HTTPException(403, "Only the admin can refresh sector data.")


@router.get("/refresh-status")
def refresh_status(request: Request, _uid: str = Depends(get_current_user)):
    _require_admin(request)
    return sector_xpert_refresh.get_status()


@router.post("/refresh")
async def refresh(
    request: Request,
    user_id: str = Depends(get_current_user),
    _role: str = Depends(require_not_demo("Refreshing sector data")),
):
    """Recompute sector returns + index series from Stock_Data.csv (admin only).

    Never runs while a market scan is in progress, so it cannot compete with the
    scan for the price file. Reads Mongo's scan_meta (read-only), writes nothing there.
    """
    _require_admin(request)

    db = getattr(request.app.state, "db", None)
    if db is not None:
        from engines.orchestration.coordinator import STALE_SCAN_HOURS

        meta = await db.get_collection("scan_meta").find_one({"_id": "daily_scan"}) or {}
        started = meta.get("started_at")
        if meta.get("overall_status") == "RUNNING" and started is not None:
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            age_h = (datetime.now(timezone.utc) - started).total_seconds() / 3600
            if age_h < STALE_SCAN_HOURS:
                raise HTTPException(
                    409,
                    {
                        "error": "scan_running",
                        "message": "A market scan is running. Refresh sector data after it finishes.",
                    },
                )

    if not sector_xpert_refresh.start_refresh(started_by=user_id):
        raise HTTPException(409, {"error": "already_running", "message": "A sector refresh is already running."})
    return {"success": True, "message": "Sector refresh started."}
