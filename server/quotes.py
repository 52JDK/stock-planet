"""Free, open-source quote relay for Stock Planet.

* A shares: AKShare (`stock_zh_a_spot`, Sina public quotes), whole-market snapshot.
* Other markets: yfinance (Yahoo Finance's public pages), leading primary listings.

Both libraries are open source, but the upstream data is public / delayed and
subject to each website's terms. This is a prototype / research service, not a
licensed market-data feed.
"""

from __future__ import annotations

import gzip
import json
import math
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import akshare as ak
import exchange_calendars as xcals
import yfinance as yf

BASE = Path(__file__).resolve().parent
UNIVERSE = json.loads((BASE / "global-universe.json").read_text(encoding="utf-8"))
PORT = int(os.environ.get("QUOTE_SERVER_PORT", "8788"))
REFRESH_SECONDS = float(os.environ.get("QUOTE_REFRESH_MS", "300000")) / 1000.0
CN_TARGET = 5200
SOURCE = "AKShare + yfinance 开源数据"
CALENDARS = {
    "CN": ["XSHG"],
    "US": ["XNYS"],
    "HK": ["XHKG"],
    "JP": ["XTKS"],
    "KR": ["XKRX"],
    "TW": ["XTAI"],
    "GB": ["XLON"],
    "EU": ["XPAR", "XAMS", "XMAD", "XBRU", "XLIS"],
    "DE": ["XETR"],
    "CH": ["XSWX"],
    "ME": ["XSAU", "XDFM"],
    "IN": ["XBOM"],
    "SG": ["XSES"],
    "AU": ["XASX"],
    "CA": ["XTSE"],
    "BR": ["BVMF"],
    "IT": ["XMIL"],
    "SE": ["XSTO"],
    "NO": ["XOSL"],
    "DK": ["XCSE"],
    "FI": ["XHEL"],
    "PL": ["XWAR"],
    "AT": ["XWBO"],
    "TR": ["XIST"],
    "IL": ["XTAE"],
    "MX": ["XMEX"],
    "AR": ["XBUE"],
    "CL": ["XSGO"],
    "NZ": ["XNZE"],
    "MY": ["XKLS"],
    "ID": ["XIDX"],
    "TH": ["XBKK"],
}
CURRENCY = {
    "US": "USD",
    "HK": "HKD",
    "JP": "JPY",
    "KR": "KRW",
    "TW": "TWD",
    "GB": "GBP",
    "EU": "EUR",
    "DE": "EUR",
    "CH": "CHF",
    "ME": "SAR",
    "IN": "INR",
    "SG": "SGD",
    "AU": "AUD",
    "CA": "CAD",
    "BR": "BRL",
    "IT": "EUR",
    "SE": "SEK",
    "NO": "NOK",
    "DK": "DKK",
    "FI": "EUR",
    "PL": "PLN",
    "AT": "EUR",
    "GR": "EUR",
    "TR": "TRY",
    "EG": "EGP",
    "IL": "ILS",
    "MX": "MXN",
    "AR": "ARS",
    "CL": "CLP",
    "NZ": "NZD",
    "MY": "MYR",
    "ID": "IDR",
    "TH": "THB",
    "VN": "VND",
    "PK": "PKR",
}

snapshot = None
previous_global = {}
last_error = None
last_attempt = None
refreshing = False
lock = threading.Lock()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def finite(value) -> bool:
    try:
        return value is not None and math.isfinite(float(value))
    except (TypeError, ValueError):
        return False


_calendar_cache = {}


def _calendar(code):
    if code not in _calendar_cache:
        _calendar_cache[code] = xcals.get_calendar(code)
    return _calendar_cache[code]


def market_open(market_id):
    codes = CALENDARS.get(market_id)
    if not codes:
        return False

    try:
        import pandas as pd

        moment = pd.Timestamp(datetime.now(timezone.utc))
    except Exception:
        return False

    for code in codes:
        try:
            schedule = _calendar(code).schedule
            stamp = moment.tz_localize(None) if schedule.index.tz is None else moment
            past = schedule[schedule.index <= stamp]
            if len(past) == 0:
                continue
            row = past.iloc[-1]
            if pd.Timestamp(row["open"]) <= moment <= pd.Timestamp(row["close"]):
                return True
        except Exception:
            continue
    return False


def open_markets():
    return [market_id for market_id in CALENDARS if market_open(market_id)]


def fetch_cn():
    frame = ak.stock_zh_a_spot()
    rows = []
    frame = frame.loc[:, ["代码", "名称", "最新价", "涨跌幅", "成交额"]]
    for item in frame.to_dict("records"):
        code = str(item.get("代码", ""))
        for prefix in ("sh", "sz", "bj", "SH", "SZ", "BJ"):
            if code.startswith(prefix):
                code = code[len(prefix) :]
                break
        price = item.get("最新价")
        pct = item.get("涨跌幅")
        amount = item.get("成交额")
        if not code.isdigit() or len(code) != 6 or not finite(price) or not finite(pct):
            continue
        price = float(price)
        if price <= 0:
            continue
        rows.append(
            {
                "code": code,
                "name": str(item.get("名称", code)).strip(),
                "price": round(price, 3),
                "pct": round(float(pct), 2),
                "turnover": round(max(0.0, float(amount)) / 1e8, 2) if finite(amount) else 0.0,
                "currency": "CNY",
                "sector": "",
            }
        )
    if len(rows) < CN_TARGET:
        raise RuntimeError(f"AKShare A shares short: {len(rows)}/{CN_TARGET}")
    # Keep the most actively traded names in the display universe, then use a
    # stable code order so slots do not reshuffle on each refresh.
    rows.sort(key=lambda row: (-row["turnover"], row["code"]))
    rows = rows[:CN_TARGET]
    rows.sort(key=lambda row: row["code"])
    return rows


def fetch_global(previous):
    tickers = [item["ticker"] for rows in UNIVERSE.values() for item in rows]
    frame = yf.download(
        tickers,
        period="5d",
        interval="1d",
        group_by="ticker",
        progress=False,
        auto_adjust=False,
        threads=True,
        timeout=25,
    )
    if frame is None or frame.empty:
        raise RuntimeError("yfinance returned no data")
    current = {}
    latest = dict(previous)
    stale_markets = set()
    missing_tickers = []
    live_count = 0
    for market, rows in UNIVERSE.items():
        quotes = []
        for item in rows:
            ticker = item["ticker"]
            close = None
            volume = None
            pct = 0.0
            try:
                if len(tickers) == 1:
                    series = frame["Close"].dropna()
                    vol = frame["Volume"].reindex(series.index).dropna()
                else:
                    series = frame[ticker]["Close"].dropna()
                    vol = frame[ticker]["Volume"].reindex(series.index).dropna()
                if len(series):
                    close = float(series.iloc[-1])
                    prev = float(series.iloc[-2]) if len(series) > 1 else close
                    volume = float(vol.iloc[-1]) if len(vol) else 0.0
                    pct = ((close / prev - 1.0) * 100.0) if prev > 0 else 0.0
            except (KeyError, IndexError, TypeError, ValueError):
                close = None
                pct = 0.0
            if close is None or not finite(close) or close <= 0:
                old = previous.get((market, ticker))
                stale_markets.add(market)
                if old:
                    quote = dict(old)
                else:
                    missing_tickers.append(ticker)
                    quote = {
                        "code": ticker,
                        "name": item["name"],
                        "price": 0.0,
                        "pct": 0.0,
                        "turnover": 0.0,
                        "currency": CURRENCY.get(market, "USD"),
                        "sector": "",
                        "missing": True,
                    }
            else:
                live_count += 1
                price = round(close, 3)
                amount = (close * (volume or 0.0)) / 1e8 if finite(volume) else 0.0
                quote = {
                    "code": ticker,
                    "name": item["name"],
                    "price": price,
                    "pct": round(pct, 2) if finite(pct) else 0.0,
                    "turnover": round(max(0.0, amount), 2),
                    "currency": CURRENCY.get(market, "USD"),
                    "sector": "",
                }
                latest[(market, ticker)] = dict(quote)
            quotes.append(quote)
        current[market] = quotes
    if live_count == 0 or live_count < len(tickers) * 0.5:
        raise RuntimeError(f"yfinance returned too few valid quotes: {live_count}/{len(tickers)}")
    return current, latest, stale_markets, missing_tickers


def refresh_once():
    global snapshot, previous_global, last_error, last_attempt, refreshing
    with lock:
        if refreshing:
            return
        refreshing = True
        last_attempt = now_iso()
        prev_global_copy = dict(previous_global)
        old_markets = dict(snapshot["markets"]) if snapshot else {}
    cn_rows = None
    global_rows = None
    latest = None
    stale_markets = set()
    errors = []
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            cn_future = pool.submit(fetch_cn)
            global_future = pool.submit(fetch_global, prev_global_copy)
            try:
                cn_rows = cn_future.result()
            except Exception as error:  # noqa: BLE001
                errors.append(f"CN: {error}")
            try:
                global_rows, latest, partial_stale, missing = global_future.result()
                stale_markets.update(partial_stale)
                if missing:
                    sample = ", ".join(missing[:5])
                    suffix = f" (+{len(missing) - 5})" if len(missing) > 5 else ""
                    errors.append(f"missing {len(missing)} tickers: {sample}{suffix}")
            except Exception as error:  # noqa: BLE001
                errors.append(f"global: {error}")
        if cn_rows is None:
            cn_rows = old_markets.get("CN")
            if cn_rows is not None:
                stale_markets.add("CN")
        if global_rows is None:
            global_rows = {key: value for key, value in old_markets.items() if key != "CN"}
            if global_rows:
                stale_markets.update(global_rows.keys())
        if cn_rows is None or not global_rows:
            with lock:
                last_error = "; ".join(errors) + "; waiting for complete snapshot"
            return
        markets = {"CN": cn_rows, **global_rows}
        expected = {"CN": CN_TARGET, **{market: len(rows) for market, rows in UNIVERSE.items()}}
        if any(len(markets.get(market, [])) != count for market, count in expected.items()):
            with lock:
                last_error = "; ".join(errors) + "; market count mismatch"
            return
        next_snapshot = {
            "source": SOURCE,
            "asOf": now_iso(),
            "staleMarkets": sorted(stale_markets),
            "openMarkets": open_markets(),
            "markets": markets,
        }
        with lock:
            snapshot = next_snapshot
            if latest:
                previous_global = latest
            last_error = "; ".join(errors) if errors else None
        total = sum(len(rows) for rows in markets.values())
        print(f"[quotes] {total} symbols across {len(markets)} markets", flush=True)
    except Exception as error:  # noqa: BLE001
        with lock:
            last_error = str(error)
        print(f"[quotes] refresh failed: {error}", flush=True)
    finally:
        with lock:
            refreshing = False


def worker():
    while True:
        refresh_once()
        time.sleep(REFRESH_SECONDS)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        return

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")

    def send_json(self, status, body):
        payload = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        data = payload
        compressed = False
        if len(payload) > 2048 and "gzip" in self.headers.get("Accept-Encoding", ""):
            data = gzip.compress(payload, compresslevel=6)
            compressed = True
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.cors()
        if compressed:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            with lock:
                body = {
                    "ok": True,
                    "ready": snapshot is not None,
                    "source": SOURCE,
                    "asOf": snapshot["asOf"] if snapshot else None,
                    "lastAttempt": last_attempt,
                    "lastError": last_error,
                    "markets": {key: len(rows) for key, rows in snapshot["markets"].items()} if snapshot else None,
                }
            self.send_json(200, body)
            return
        if path == "/api/snapshot":
            with lock:
                body = snapshot
                err = last_error
                attempt = last_attempt
            if body is None:
                self.send_json(503, {"error": err or "正在获取首轮全球行情，请稍候", "lastAttempt": attempt})
            else:
                self.send_json(200, body)
            return
        self.send_json(404, {"error": "Not found. Use /api/snapshot or /api/health."})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=worker, daemon=True).start()
    print(f"[quotes] http://127.0.0.1:{PORT}/api/snapshot ({SOURCE}, refresh {REFRESH_SECONDS:.0f}s)", flush=True)
    server.serve_forever()
