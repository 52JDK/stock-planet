"""On-demand company facts for local use. Never included in public quote exports."""
from __future__ import annotations

import json
import re
import threading
import time
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit

import yfinance as yf

import cn_companies

TTL = 30 * 86400
_slots = threading.BoundedSemaphore(3)
_pending = set()
_retry = {}
_guard = threading.Lock()


def yahoo_symbol(market, code):
    if market == "CN":
        symbol = cn_companies.security(code)
        return symbol.replace(".SH", ".SS") if symbol else None
    return code if re.fullmatch(r"[A-Za-z0-9.&-]{1,32}", code) else None


def _text(value, limit=180):
    return value.strip()[:limit] if isinstance(value, str) else ""


def fetch_profile(symbol):
    info = yf.Ticker(symbol).info or {}
    if (info.get("symbol") or "").upper() != symbol.upper():
        return None
    name = _text(info.get("longName"))
    summary = _text(info.get("longBusinessSummary"), 6000)
    website = _text(info.get("website"), 512)
    url = urlsplit(website)
    if url.scheme not in ("http", "https") or not url.hostname or url.username:
        website = ""
    if not (name or summary or website):
        return None
    return {
        "name": name,
        "summary": summary,
        "website": website,
        "industry": _text(info.get("industry")),
        "location": ", ".join(filter(None, (_text(info.get(k)) for k in ("city", "country")))),
        "exchange": _text(info.get("fullExchangeName")),
        "source": "Yahoo Finance",
        "url": f"https://finance.yahoo.com/quote/{quote(symbol, safe='')}/profile/",
        "updated": datetime.now(timezone.utc).isoformat(),
    }


def company_profile(store, market, code):
    symbol = yahoo_symbol(market, code)
    if not symbol:
        return 404, {}
    key = (str(store.db_path), market, code)
    now = time.time()
    cached = store.read_profile(market, code)
    if cached and now - cached["fetched"] < TTL:
        return 200, json.loads(cached["payload"])
    fallback = (200, {**json.loads(cached["payload"]), "stale": True}) if cached else (503, {})
    with _guard:
        if key in _pending or now < _retry.get(key, 0) or not _slots.acquire(False):
            return fallback
        _pending.add(key)
    try:
        profile = None
        if market == "CN":
            try:
                profile = cn_companies.profile(code)
            except Exception as exc:
                print(f"[profile] CN primary: {type(exc).__name__}", flush=True)
        if not profile:
            profile = fetch_profile(symbol)
        if profile:
            store.save_profile(market, code, now, json.dumps(profile, ensure_ascii=False))
            return 200, profile
    except Exception as exc:
        print(f"[profile] {symbol}: {type(exc).__name__}", flush=True)
    finally:
        with _guard:
            _pending.remove(key)
            _slots.release()
            _retry[key] = time.time() + 60
    return fallback
