"""
Regression test for discover_ipo_listings() / run_ipo_vintage_study() reading
the OHLCV universe through the backend-agnostic accessors (get_cached_symbols /
load_stock_dataframe) instead of the CSV-only `_IN_MEMORY_STOCK_CACHE` global.

That global stays permanently empty under the Mongo OHLCV backend (which
production actually runs — render.yaml sets OHLCV_BACKEND=mongo), which
silently disabled auto-discovery of new IPO listings. This test proves the
fix by monkeypatching the same two accessor functions every other caller
(the Scan Coordinator, scanners) already goes through, so it passes
regardless of which backend is active — and would have failed against the
pre-fix code, since that code never called these functions at all.
"""

from __future__ import annotations

import asyncio

import pandas as pd

import pytest

import engines.strategies.runner as runner
import services.ohlc_downloader as ohlc
from engines.strategies.runner import discover_ipo_listings, verify_fresh_listing


class _AllMainboard(dict):
    """Board map stand-in: every symbol is mainboard (keeps tests offline)."""

    def get(self, key, default=None):
        return "mainboard"


@pytest.fixture(autouse=True)
def _offline_board_map(monkeypatch):
    monkeypatch.setattr(runner, "_load_board_map", lambda: _AllMainboard())
    monkeypatch.setattr(runner, "_load_ipo_issue_types", lambda token=None: None)

# ── Minimal fake async Mongo, only the subset discover_ipo_listings() calls ──


class _AsyncCursor:
    def __init__(self, items):
        self._items = list(items)

    def __aiter__(self):
        return self

    async def __anext__(self):
        if not self._items:
            raise StopAsyncIteration
        return self._items.pop(0)


class FakeIpoListingsCollection:
    def __init__(self, existing=None):
        self.docs: dict[str, dict] = {d["symbol"]: d for d in (existing or [])}
        self.upserts: list[dict] = []

    def find(self, query=None, projection=None):
        return _AsyncCursor(list(self.docs.values()))

    async def update_one(self, query, update, upsert=False):
        doc = update["$set"]
        self.docs[doc["symbol"]] = doc
        self.upserts.append(doc)


class FakeDB:
    def __init__(self, collection: FakeIpoListingsCollection):
        self._collection = collection

    def get_collection(self, name: str):
        assert name == "ipo_listings"
        return self._collection


# ── Synthetic universe ────────────────────────────────────────────────────────


def _frame(first: str, last: str) -> pd.DataFrame:
    """Two-bar frame — only iloc[0]/iloc[-1] are read by discover_ipo_listings."""
    return pd.DataFrame(
        {
            "Date": pd.to_datetime([first, last]),
            "Open": [100.0, 100.0],
            "High": [101.0, 101.0],
            "Low": [99.0, 99.0],
            "Close": [100.0, 100.0],
            "Volume": [1000, 1000],
        }
    )


UNIVERSE = {
    # Old stock clipped by the ~5yr window start — must NOT be treated as a
    # new listing.
    "OLDCO": _frame("2020-01-01", "2026-08-01"),
    # Genuinely recent listing — first bar sits well after the window start
    # and well within MAX_LISTING_AGE_DAYS of the universe's latest bar.
    "NEWCO": _frame("2026-06-01", "2026-08-01"),
    # Benchmark index — must be skipped regardless (symbol starts with "^").
    "^NSEI": _frame("2020-01-01", "2026-08-01"),
}


def test_discover_ipo_listings_uses_backend_agnostic_accessors(monkeypatch):
    """Proves discover_ipo_listings() reads through get_cached_symbols() /
    load_stock_dataframe() — the same accessors that work under both the CSV
    and Mongo OHLCV backends — rather than the CSV-only in-memory global."""

    monkeypatch.setattr(ohlc, "get_cached_symbols", lambda: list(UNIVERSE.keys()))
    monkeypatch.setattr(
        ohlc, "load_stock_dataframe", lambda sym: UNIVERSE.get(sym, pd.DataFrame())
    )

    # Sabotage the old CSV-only path so a regression back to reading it
    # directly would be caught immediately (empty cache -> "cannot
    # auto-detect listings" -> 0 added, silently NOT the assertion below).
    monkeypatch.setattr(ohlc, "_IN_MEMORY_STOCK_CACHE", {})

    collection = FakeIpoListingsCollection()
    db = FakeDB(collection)

    added = asyncio.run(discover_ipo_listings(db))

    assert added == 1, "exactly NEWCO should be auto-detected as a new listing"
    assert "NEWCO" in collection.docs
    assert "OLDCO" not in collection.docs
    assert "^NSEI" not in collection.docs
    assert collection.docs["NEWCO"]["source"] == "auto"
    assert collection.docs["NEWCO"]["listing_date"] == "2026-06-01"


def test_discover_ipo_listings_never_overwrites_a_manual_entry(monkeypatch):
    """A human-entered listing_date (source="manual") must survive rediscovery."""

    monkeypatch.setattr(ohlc, "get_cached_symbols", lambda: list(UNIVERSE.keys()))
    monkeypatch.setattr(
        ohlc, "load_stock_dataframe", lambda sym: UNIVERSE.get(sym, pd.DataFrame())
    )
    monkeypatch.setattr(ohlc, "_IN_MEMORY_STOCK_CACHE", {})

    collection = FakeIpoListingsCollection(
        existing=[
            {
                "symbol": "NEWCO",
                "company_name": "New Co Ltd",
                "listing_date": "2026-05-15",  # human-corrected date
                "source": "manual",
            }
        ]
    )
    db = FakeDB(collection)

    added = asyncio.run(discover_ipo_listings(db))

    assert added == 0, "a manual entry must never be reclassified as auto"
    assert collection.docs["NEWCO"]["source"] == "manual"
    assert collection.docs["NEWCO"]["listing_date"] == "2026-05-15"


def test_discover_ipo_listings_returns_zero_on_empty_universe(monkeypatch):
    monkeypatch.setattr(ohlc, "get_cached_symbols", lambda: [])
    db = FakeDB(FakeIpoListingsCollection())
    added = asyncio.run(discover_ipo_listings(db))
    assert added == 0


def test_discover_ipo_listings_excludes_bse_first_listings(monkeypatch):
    """A company that traded on BSE prior to listing on NSE must be marked
    with is_fresh_ipo=False and excluded from the fresh IPO count."""
    universe = {
        "OLDCO": _frame("2020-01-01", "2026-08-01"),
        "FRESH_IPO": _frame("2026-06-01", "2026-08-01"),
        "BSE_FIRST": _frame("2026-06-01", "2026-08-01"),
    }
    monkeypatch.setattr(ohlc, "get_cached_symbols", lambda: list(universe.keys()))
    monkeypatch.setattr(
        ohlc, "load_stock_dataframe", lambda sym: universe.get(sym, pd.DataFrame())
    )
    monkeypatch.setattr(ohlc, "_IN_MEMORY_STOCK_CACHE", {})

    # Mock check_bse_trading_prior_to
    from engines.strategies import runner

    def fake_bse_check(isin, nse_date, fetch_fn=None, symbol=None, **kwargs):
        if "BSE_FIRST" in str(symbol) or "BSE_FIRST" in str(isin):
            return True, 500, "2018-01-01"
        return False, 0, None

    monkeypatch.setattr(runner, "check_bse_trading_prior_to", fake_bse_check)

    collection = FakeIpoListingsCollection()
    db = FakeDB(collection)

    added = asyncio.run(discover_ipo_listings(db))

    # Only FRESH_IPO is counted as a fresh IPO addition
    assert added == 1
    assert collection.docs["FRESH_IPO"]["is_fresh_ipo"] is True
    assert collection.docs["BSE_FIRST"]["is_fresh_ipo"] is False
    assert collection.docs["BSE_FIRST"]["bse_first_date"] == "2018-01-01"
    assert collection.docs["BSE_FIRST"]["bse_prior_bars"] == 500


def test_check_bse_trading_prior_to_helper():
    """Direct unit test of check_bse_trading_prior_to helper."""
    from engines.strategies.runner import check_bse_trading_prior_to

    # 1. Invalid or non-INE ISIN
    assert check_bse_trading_prior_to("", pd.Timestamp("2024-01-01")) == (
        False,
        0,
        None,
    )
    assert check_bse_trading_prior_to("INF123456", pd.Timestamp("2024-01-01")) == (
        False,
        0,
        None,
    )

    # 2. Fresh IPO (BSE returns empty dataframe before NSE listing)
    def mock_fetch_empty(key, start, end):
        return pd.DataFrame()

    has_prior, count, earliest = check_bse_trading_prior_to(
        "INE123456789", pd.Timestamp("2024-01-15"), fetch_fn=mock_fetch_empty
    )
    assert has_prior is False
    assert count == 0
    assert earliest is None

    # 3. BSE-first listing (BSE returns historical bars)
    def mock_fetch_bse_history(key, start, end):
        return pd.DataFrame(
            {
                "date": [pd.Timestamp("2018-05-10"), pd.Timestamp("2023-12-01")],
                "close": [150.0, 320.0],
            }
        )

    has_prior, count, earliest = check_bse_trading_prior_to(
        "INE987654321", pd.Timestamp("2024-01-15"), fetch_fn=mock_fetch_bse_history
    )
    assert has_prior is True
    assert count == 2
    assert earliest == "2018-05-10"



# ── Cluster dates, rights tickers, board (mainboard only), verification ──────


def _cluster_universe(n=11, first="2026-06-01"):
    uni = {"OLDCO": _frame("2020-01-01", "2026-08-01")}
    for i in range(n):
        uni[f"IPO{i}"] = _frame(first, "2026-08-01")
    return uni


def _patch_universe(monkeypatch, uni):
    monkeypatch.setattr(ohlc, "get_cached_symbols", lambda: list(uni.keys()))
    monkeypatch.setattr(
        ohlc, "load_stock_dataframe", lambda sym: uni.get(sym, pd.DataFrame())
    )
    monkeypatch.setattr(ohlc, "_IN_MEMORY_STOCK_CACHE", {})


def test_cluster_date_is_not_rejected_when_symbol_is_verified_fresh(monkeypatch):
    """11 symbols share a first-bar date (the MILKYMIST situation). A verified
    first-ever listing among them must still be discovered; the ones with prior
    NSE/BSE history must not."""
    _patch_universe(monkeypatch, _cluster_universe())
    monkeypatch.setattr(
        runner, "verify_fresh_listing",
        lambda isin, first_bar, symbol=None, candle_fn=None: (
            (True, 0, None) if symbol == "IPO0" else (False, 900, "2016-08-22")
        ),
    )
    col = FakeIpoListingsCollection()
    added = asyncio.run(discover_ipo_listings(FakeDB(col)))

    assert added == 1
    assert col.docs["IPO0"]["is_fresh_ipo"] is True
    assert col.docs["IPO0"]["listing_verified"] is True
    assert col.docs["IPO1"]["is_fresh_ipo"] is False
    assert col.docs["IPO1"]["excluded_reason"] == "prior_trading_history"


def test_cluster_date_unverifiable_symbol_is_skipped_not_assumed_fresh(monkeypatch):
    _patch_universe(monkeypatch, _cluster_universe())
    monkeypatch.setattr(
        runner, "verify_fresh_listing",
        lambda isin, first_bar, symbol=None, candle_fn=None: (None, 0, None),
    )
    col = FakeIpoListingsCollection()
    assert asyncio.run(discover_ipo_listings(FakeDB(col))) == 0
    assert not any(k.startswith("IPO") for k in col.docs)


def test_stale_unverified_fresh_doc_on_cluster_date_is_demoted(monkeypatch):
    """An earlier run stored VERTOZ-style doc as fresh without verification."""
    _patch_universe(monkeypatch, _cluster_universe())
    monkeypatch.setattr(
        runner, "verify_fresh_listing",
        lambda isin, first_bar, symbol=None, candle_fn=None: (None, 0, None),
    )
    col = FakeIpoListingsCollection(
        existing=[{"symbol": "IPO3", "is_fresh_ipo": True, "source": "auto"}]
    )
    asyncio.run(discover_ipo_listings(FakeDB(col)))
    assert col.docs["IPO3"]["is_fresh_ipo"] is False
    assert col.docs["IPO3"]["excluded_reason"] == "unverified_cluster_start"


def test_rights_entitlement_tickers_are_never_listings(monkeypatch):
    uni = {
        "OLDCO": _frame("2020-01-01", "2026-08-01"),
        "ABC-RE": _frame("2026-06-01", "2026-06-05"),
        "XYZ-RE1": _frame("2026-06-01", "2026-06-05"),
        "NEWCO": _frame("2026-06-02", "2026-08-01"),
    }
    _patch_universe(monkeypatch, uni)
    col = FakeIpoListingsCollection()
    assert asyncio.run(discover_ipo_listings(FakeDB(col))) == 1
    assert set(col.docs) == {"NEWCO"}


def test_sme_and_unknown_board_symbols_are_excluded(monkeypatch):
    uni = {
        "OLDCO": _frame("2020-01-01", "2026-08-01"),
        "MAINCO": _frame("2026-06-01", "2026-08-01"),
        "SMECO": _frame("2026-06-02", "2026-08-01"),
        "MYSTERY": _frame("2026-06-03", "2026-08-01"),
    }
    _patch_universe(monkeypatch, uni)
    monkeypatch.setattr(
        runner, "_load_board_map", lambda: {"MAINCO": "mainboard", "SMECO": "sme"}
    )
    col = FakeIpoListingsCollection(
        existing=[{"symbol": "SMECO", "is_fresh_ipo": True, "source": "auto"}]
    )
    assert asyncio.run(discover_ipo_listings(FakeDB(col))) == 1
    assert col.docs["MAINCO"]["board"] == "mainboard"
    assert col.docs["SMECO"]["is_fresh_ipo"] is False
    assert col.docs["SMECO"]["excluded_reason"] == "sme_listing"
    assert "MYSTERY" not in col.docs  # board unverifiable -> left out


def test_board_outage_reuses_stored_board_verdict(monkeypatch):
    uni = {
        "OLDCO": _frame("2020-01-01", "2026-08-01"),
        "MAINCO": _frame("2026-06-01", "2026-08-01"),
    }
    _patch_universe(monkeypatch, uni)
    monkeypatch.setattr(runner, "_load_board_map", lambda: None)
    col = FakeIpoListingsCollection(
        existing=[{"symbol": "MAINCO", "is_fresh_ipo": True, "board": "mainboard",
                   "source": "auto"}]
    )
    assert asyncio.run(discover_ipo_listings(FakeDB(col))) == 1


def _candles(n):
    return pd.DataFrame({"date": pd.date_range("2016-08-22", periods=n)}) if n else pd.DataFrame()


def test_verify_fresh_listing_verdicts():
    ts = pd.Timestamp("2026-08-18")
    # No prior candles on either exchange -> genuine first listing.
    assert verify_fresh_listing("INE00IT01020", ts, candle_fn=lambda k, a, b: _candles(0)) == (True, 0, None)
    # BSE has history (LAKSHMIMIL / YOGI) -> older company.
    verdict, bars, earliest = verify_fresh_listing(
        "INE938C01019", ts, candle_fn=lambda k, a, b: _candles(5) if k.startswith("BSE") else _candles(0)
    )
    assert (verdict, bars, earliest) == (False, 5, "2016-08-22")
    # NSE history before the first bar -> our first bar was not the listing.
    assert verify_fresh_listing(
        "INE938C01019", ts, candle_fn=lambda k, a, b: _candles(3) if k.startswith("NSE") else _candles(0)
    )[0] is False


def test_verify_fresh_listing_unknown_on_error_or_missing_isin():
    ts = pd.Timestamp("2026-08-18")

    def boom(k, a, b):
        raise RuntimeError("429")

    assert verify_fresh_listing("INE00IT01020", ts, candle_fn=boom)[0] is None
    assert verify_fresh_listing("", ts, symbol=None, candle_fn=lambda k, a, b: _candles(0))[0] is None


# ── Upstox IPO API (original issue type) ─────────────────────────────────────


def test_resolve_board_prefers_ipo_api_over_instrument_master():
    # Migrated SME: master says plain mainboard EQ, IPO API says it was an SME IPO.
    assert runner._resolve_board("MIGR", "INE111", {"MIGR": "mainboard"}, {"INE111": "sme"}) == ("sme", "ipo_api")
    assert runner._resolve_board("REAL", "INE222", {"REAL": "sme"}, {"INE222": "regular"}) == ("mainboard", "ipo_api")
    # Not in the IPO API -> master series, labelled as such.
    assert runner._resolve_board("OLD", "INE333", {"OLD": "mainboard"}, {"INE111": "sme"}) == ("mainboard", "instrument_master")
    assert runner._resolve_board("X", "", None, None) == (None, None)


def test_discovery_excludes_migrated_sme_via_ipo_api(monkeypatch):
    uni = {
        "OLDCO": _frame("2020-01-01", "2026-08-01"),
        "MIGR": _frame("2026-06-01", "2026-08-01"),
    }
    _patch_universe(monkeypatch, uni)
    monkeypatch.setattr(runner, "_load_ipo_issue_types", lambda token=None: {"INE111": "sme"})
    monkeypatch.setattr(runner, "_resolve_missing_isins", lambda syms: ({}, {"MIGR": "INE111"}))
    col = FakeIpoListingsCollection(
        existing=[{"symbol": "MIGR", "is_fresh_ipo": True, "source": "auto"}]
    )
    assert asyncio.run(discover_ipo_listings(FakeDB(col))) == 0
    assert col.docs["MIGR"]["is_fresh_ipo"] is False
    assert col.docs["MIGR"]["excluded_reason"] == "sme_listing"
    assert col.docs["MIGR"]["board_source"] == "ipo_api"


def test_load_ipo_issue_types_pages_and_handles_no_token(monkeypatch):
    monkeypatch.undo()  # drop the autouse stub for this test
    monkeypatch.setattr(runner, "_IPO_TYPE_CACHE", None)
    monkeypatch.delenv("UPSTOX_ACCESS_TOKEN", raising=False)
    assert runner._load_ipo_issue_types() is None  # no token -> unavailable

    pages = {
        1: {"data": [{"isin": "INE1", "issue_type": "regular"}, {"isin": "INE2", "issue_type": "sme"}],
            "meta_data": {"page": {"total_pages": 2}}},
        2: {"data": [{"isin": "INE3", "issue_type": "regular"}],
            "meta_data": {"page": {"total_pages": 2}}},
    }

    class _Resp:
        def __init__(self, body): self._b = body
        def raise_for_status(self): pass
        def json(self): return self._b

    import requests
    monkeypatch.setattr(requests, "get", lambda url, params=None, headers=None, timeout=None: _Resp(pages[params["page_number"]]))
    monkeypatch.setattr(runner, "_IPO_TYPE_CACHE", None)
    assert runner._load_ipo_issue_types(token="t") == {"INE1": "regular", "INE2": "sme", "INE3": "regular"}
