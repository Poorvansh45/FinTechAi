"""
Sector Xpert — admin refresh endpoints.
=======================================

The Sector Xpert page itself needs no backend: its dataset (master.csv,
data_manifest.json, sector_series/*.csv) is published as static files under
``frontend/public/sector-xpert`` and fetched straight from the browser.

This router only exposes the admin-only "Refresh sector data" action. It is
meant to be run on the admin's own machine, where ``backend/data/Stock_Data.csv``
exists; it recomputes the static files, and the admin then commits + pushes them
so Vercel serves the new data. It is not used by regular visitors.

Authentication comes from ``AuthGuardMiddleware`` (deny by default), so these
routes need no extra dependency and are NOT listed in PUBLIC_PATHS.
"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request

from services import sector_xpert_refresh
from utils.auth import get_current_user, require_not_demo

router = APIRouter(prefix="/api/v2/sector-xpert", tags=["Sector Xpert"])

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
