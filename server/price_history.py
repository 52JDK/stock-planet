"""On-demand daily closes for the local relay. No data is added to Pages exports."""
from __future__ import annotations

import json
import math
import threading
import time
from datetime import datetime, timezone

import yfinance as yf

from profiles import yahoo_symbol

TTL = 3600
_retry = {}
_slots = threading.BoundedSemaphore(3)
# Bound simultaneous work and let repeat selections share the first result.
_locks = [threading.Lock() for _ in range(128)]


def completed_closes(series, regular_end, now, scale):
    """Keep exchange-local dates. With no reliable closing time, omit today."""
    today = datetime.fromtimestamp(now, series.index.tz).date()
    if isinstance(regular_end, (int, float)):
        regular_end = datetime.fromtimestamp(regular_end, series.index.tz)
    finished = regular_end and regular_end.date() == today and regular_end.timestamp() <= now
    points = {}
    for timestamp, value in series.dropna().items():
        day = timestamp.date()
        if day > today or (day == today and not finished):
            continue
        price = round(float(value) * scale, 6)
        if math.isfinite(price) and price > 0:
            points[day.isoformat()] = price
    return sorted(points.items())


def fetch_history(symbol, currency, subunits):
    ticker = yf.Ticker(symbol)
    frame = ticker.history(period="5y", interval="1d", auto_adjust=False, actions=False, timeout=8)
    if frame.empty or frame.index.tz is None:
        return None
    meta = ticker.history_metadata
    if str(meta.get("symbol")).upper() != symbol.upper():
        return None
    raw = meta.get("currency")
    unit, scale = subunits.get(raw, (raw, 1))
    if not unit or unit != currency:
        return None
    regular = meta.get("currentTradingPeriod", {}).get("regular", {})
    points = completed_closes(frame["Close"], regular.get("end"), time.time(), scale)
    if not points:
        return None
    return {
        "currency": unit,
        "points": points,
        "updated": datetime.now(timezone.utc).isoformat(),
    }


def daily_history(store, market, code, currency, subunits, close_ts=None, session=None):
    symbol = yahoo_symbol(market, code)
    if not symbol:
        return 404, {}
    key = (str(store.db_path), market, code)
    with _locks[hash(key) % len(_locks)]:
        cached = store.read_history(market, code)
        previous = json.loads(cached["payload"]) if cached else None
        if previous and previous["currency"] != currency:
            previous = None
        now = time.time()
        # A pre-close cache cannot contain the new bar. Allow the provider
        # two minutes, then retry missing bars at most every five minutes.
        pending = bool(close_ts and session and now >= close_ts + 120
                       and now < close_ts + 7200)
        if previous:
            behind = pending and previous["points"][-1][0] < session
            if not behind and now - cached["fetched"] < TTL:
                return 200, previous
            if behind and cached["fetched"] >= close_ts + 120 and now - cached["fetched"] < 300:
                return 200, {**previous, "stale": True}
        if time.time() >= _retry.get(key, 0) and _slots.acquire(False):
            try:
                data = fetch_history(symbol, currency, subunits)
                if data and previous and len(data["points"]) == 1 and len(previous["points"]) > 1:
                    # A single close is valid for a new listing, but not a replacement
                    # for a cached history when the provider returns a partial result.
                    data = None
                if data and (not previous or data["points"][-1][0] >= previous["points"][-1][0]):
                    store.save_history(market, code, time.time(), json.dumps(data, separators=(",", ":")))
                    _retry.pop(key, None)
                    if pending and data["points"][-1][0] < session:
                        return 200, {**data, "stale": True}
                    return 200, data
            except Exception as exc:
                print(f"[history] {symbol}: {type(exc).__name__}", flush=True)
            finally:
                _slots.release()
            _retry[key] = time.time() + 30
        return (200, {**previous, "stale": True}) if previous else (503, {})
