"""SQLite-backed tiered real-market quote relay for Stock Planet.

* Tier 1 (major — full market):
  - CN: AKShare Sina whole-market spot (~5,300+ A shares)
  - US: yfinance EquityQuery screener across primary US exchanges & 11 GICS sectors (~3,500–4,000 stocks)
  - HK: AKShare Sina whole-market spot (~2,500+ HK shares, Chinese names & real turnover)
        with yfinance HKG screener fallback + idle sector enrichment
* Tier 2 (developed — 150–500 leading domestic equities per market with GICS sectors):
  JP, KR, TW, GB, DE, EU, IN, AU, CA, CH, SG, BR
* Tier 3 (regional — 60–150 leading domestic equities per market with GICS sectors):
  IT, SE, NO, DK, FI, PL, AT, GR, TR, ME, IL, EG, MX, AR, CL, NZ, MY, ID, TH, VN, PK

All quotes persist to `server/market.db` (SQLite WAL). Restarts serve persisted real
quotes immediately with zero mock fallback. Open markets refresh more frequently;
closed markets refresh slowly during idle windows.
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import akshare as ak
import exchange_calendars as xcals
import requests
import yfinance as yf

import cn_companies
from profiles import company_profile
from price_history import daily_history
from db import DEFAULT_DB_PATH, QuoteStore
from publish import heartbeat, publish
from archive import capture, replay_request
from geo_hq import CN_PROVINCE_NODES, resolve_cn_city

BASE = Path(__file__).resolve().parent
UNIVERSE = json.loads((BASE / "global-universe.json").read_text(encoding="utf-8"))
PORT = int(os.environ.get("QUOTE_SERVER_PORT", "8788"))
DB_PATH = Path(os.environ.get("QUOTE_DB_PATH", str(DEFAULT_DB_PATH)))
SOURCE = "AKShare + yfinance 实时入库"

GICS_SECTORS = (
    "Technology",
    "Communication Services",
    "Financial Services",
    "Healthcare",
    "Consumer Cyclical",
    "Consumer Defensive",
    "Industrials",
    "Energy",
    "Basic Materials",
    "Utilities",
    "Real Estate",
)

TIER_INTERVALS = {
    "major": {
        "open": float(os.environ.get("QUOTE_MAJOR_OPEN_S", "300")),
        "closed": float(os.environ.get("QUOTE_MAJOR_CLOSED_S", "14400")),
    },
    "developed": {
        "open": float(os.environ.get("QUOTE_DEV_OPEN_S", "900")),
        "closed": float(os.environ.get("QUOTE_DEV_CLOSED_S", "28800")),
    },
    "regional": {
        "open": float(os.environ.get("QUOTE_REG_OPEN_S", "1800")),
        "closed": float(os.environ.get("QUOTE_REG_CLOSED_S", "64800")),
    },
}

MARKET_CONFIG: dict[str, dict] = {
    # Tier 1: Major markets (full coverage)
    "CN": {"tier": "major", "currency": "CNY", "target": 5200, "exchanges": ["SHH", "SHZ"]},
    "US": {
        "tier": "major",
        "currency": "USD",
        "target": 4200,
        "exchanges": ["NYQ", "NMS", "NGM", "NCM", "ASE"],
    },
    "HK": {"tier": "major", "currency": "HKD", "target": 2800, "exchanges": ["HKG"]},
    # Tier 2: Developed & large markets
    "JP": {"tier": "developed", "currency": "JPY", "target": 500, "exchanges": ["JPX"]},
    "KR": {"tier": "developed", "currency": "KRW", "target": 300, "exchanges": ["KSC", "KOE"]},
    "TW": {"tier": "developed", "currency": "TWD", "target": 300, "exchanges": ["TAI", "TWO"]},
    "GB": {"tier": "developed", "currency": "GBP", "target": 300, "exchanges": ["LSE"]},
    "DE": {"tier": "developed", "currency": "EUR", "target": 250, "exchanges": ["GER"]},
    "EU": {
        "tier": "developed",
        "currency": "EUR",
        "target": 300,
        "exchanges": ["PAR", "AMS", "MCE", "BRU", "LIS"],
    },
    "IN": {"tier": "developed", "currency": "INR", "target": 400, "exchanges": ["NSI"]},
    "AU": {"tier": "developed", "currency": "AUD", "target": 300, "exchanges": ["ASX"]},
    "CA": {"tier": "developed", "currency": "CAD", "target": 250, "exchanges": ["TOR"]},
    "CH": {"tier": "developed", "currency": "CHF", "target": 150, "exchanges": ["EBS"]},
    "SG": {"tier": "developed", "currency": "SGD", "target": 150, "exchanges": ["SES"]},
    "BR": {"tier": "developed", "currency": "BRL", "target": 150, "exchanges": ["SAO"]},
    # Tier 3: Regional markets (updated gently on idle schedule)
    "IT": {"tier": "regional", "currency": "EUR", "target": 120, "exchanges": ["MIL"]},
    "SE": {"tier": "regional", "currency": "SEK", "target": 120, "exchanges": ["STO"]},
    "NO": {"tier": "regional", "currency": "NOK", "target": 100, "exchanges": ["OSL"]},
    "DK": {"tier": "regional", "currency": "DKK", "target": 80, "exchanges": ["CPH"]},
    "FI": {"tier": "regional", "currency": "EUR", "target": 80, "exchanges": ["HEL"]},
    "PL": {"tier": "regional", "currency": "PLN", "target": 100, "exchanges": ["WSE"]},
    "AT": {"tier": "regional", "currency": "EUR", "target": 60, "exchanges": ["VIE"]},
    "GR": {"tier": "regional", "currency": "EUR", "target": 60, "exchanges": ["ATH"]},
    "TR": {"tier": "regional", "currency": "TRY", "target": 120, "exchanges": ["IST"]},
    "ME": {"tier": "regional", "currency": "SAR", "target": 120, "exchanges": ["SAU", "DFM"], "anyCurrency": True},
    "IL": {"tier": "regional", "currency": "ILS", "target": 100, "exchanges": ["TLV"]},
    "EG": {"tier": "regional", "currency": "EGP", "target": 60, "exchanges": ["CAI"]},
    "MX": {"tier": "regional", "currency": "MXN", "target": 80, "exchanges": ["MEX"]},
    "AR": {"tier": "regional", "currency": "ARS", "target": 60, "exchanges": ["BUE"]},
    "CL": {"tier": "regional", "currency": "CLP", "target": 60, "exchanges": ["SGO"]},
    "NZ": {"tier": "regional", "currency": "NZD", "target": 80, "exchanges": ["NZE"]},
    "MY": {"tier": "regional", "currency": "MYR", "target": 120, "exchanges": ["KLS"]},
    "ID": {"tier": "regional", "currency": "IDR", "target": 150, "exchanges": ["JKT"]},
    "TH": {"tier": "regional", "currency": "THB", "target": 150, "exchanges": ["SET"]},
    "VN": {"tier": "regional", "currency": "VND", "target": 100, "exchanges": ["VSE"]},
    "PK": {"tier": "regional", "currency": "PKR", "target": 80, "exchanges": ["KAR"]},
}
MARKET_ORDER = list(MARKET_CONFIG.keys())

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

SUBUNIT_CURRENCY = {
    "GBp": ("GBP", 0.01),
    "GBX": ("GBP", 0.01),
    "ILA": ("ILS", 0.01),
    "ZAc": ("ZAR", 0.01),
}

BDR_RE = re.compile(r"(34|35|39)\.SA$")

BENCHMARK_INDICES: dict[str, tuple[str, str, str]] = {
    "CN": ("000001.SS", "上证指数", "SSE Composite"),
    "US": ("^GSPC", "标普 500", "S&P 500"),
    "HK": ("^HSI", "恒生指数", "Hang Seng"),
    "JP": ("^N225", "日经 225", "Nikkei 225"),
    "KR": ("^KS11", "韩国综合", "KOSPI"),
    "TW": ("^TWII", "台湾加权", "TAIEX"),
    "GB": ("^FTSE", "富时 100", "FTSE 100"),
    "EU": ("^STOXX50E", "欧洲斯托克 50", "EURO STOXX 50"),
    "DE": ("^GDAXI", "德国 DAX", "DAX"),
    "CH": ("^SSMI", "瑞士 SMI", "SMI"),
    "ME": ("^TASI.SR", "沙特 TASI", "Tadawul"),
    "IN": ("^NSEI", "印度 Nifty 50", "Nifty 50"),
    "SG": ("^STI", "海峡时报", "STI"),
    "AU": ("^AXJO", "澳洲 ASX 200", "ASX 200"),
    "CA": ("^GSPTSE", "加拿大 TSX", "S&P/TSX"),
    "BR": ("^BVSP", "巴西 IBOV", "Bovespa"),
    "IT": ("FTSEMIB.MI", "意大利富时 MIB", "FTSE MIB"),
    "SE": ("^OMX", "瑞典 OMX 30", "OMX 30"),
    "NO": ("OSEAX.OL", "挪威全指", "OSEAX"),
    "DK": ("^OMXC25", "丹麦 C25", "OMXC25"),
    "FI": ("^OMXH25", "芬兰 H25", "OMXH25"),
    "PL": ("WIG20.WA", "波兰 WIG20", "WIG20"),
    "AT": ("^ATX", "奥地利 ATX", "ATX"),
    "GR": ("GD.AT", "希腊综合", "ATHEX"),
    "TR": ("XU100.IS", "土耳其 BIST 100", "BIST 100"),
    "EG": ("^CASE30", "埃及 EGX 30", "EGX 30"),
    "IL": ("^TA125.TA", "以色列 TA-125", "TA-125"),
    "MX": ("^MXX", "墨西哥 IPC", "IPC"),
    "AR": ("ARGT", "阿根廷 MSCI", "MSCI Argentina"),
    "CL": ("ECH", "智利 MSCI", "MSCI Chile"),
    "NZ": ("^NZ50", "新西兰 NZX 50", "NZX 50"),
    "MY": ("^KLSE", "马来 KLCI", "KLCI"),
    "ID": ("^JKSE", "印尼雅加达综合", "JKSE"),
    "TH": ("^SET.BK", "泰国 SET", "SET"),
    "VN": ("^VNINDEX.VN", "越南 VN-Index", "VN-Index"),
}

store = QuoteStore(DB_PATH)
snapshot: dict | None = None
syncing_markets: set[str] = set()
last_error: str | None = None
last_attempt: str | None = None
lock = threading.Lock()
_calendar_cache: dict[str, object] = {}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def parse_iso(value: str | None) -> float | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def finite(value) -> bool:
    try:
        return value is not None and math.isfinite(float(value))
    except (TypeError, ValueError):
        return False


def _calendar(code: str):
    if code not in _calendar_cache:
        calendar = xcals.get_calendar(code)
        if code == "XSHG" and calendar.last_session.year < 2027:
            # SSE holiday notice, 2026-12-23. Use upstream dates once available.
            # https://www.sse.com.cn/disclosure/dealinstruc/closed/
            import pandas as pd
            from exchange_calendars.exchange_calendar_xshg import XSHGExchangeCalendar

            class Shanghai2027(XSHGExchangeCalendar):
                @classmethod
                def precomputed_holidays(cls):
                    closures = pd.to_datetime([
                        "2027-01-01", "2027-02-05", "2027-02-08", "2027-02-09",
                        "2027-02-10", "2027-02-11", "2027-02-12", "2027-04-05",
                        "2027-05-03", "2027-05-04", "2027-05-05", "2027-06-09",
                        "2027-09-15", "2027-10-01", "2027-10-04", "2027-10-05",
                        "2027-10-06", "2027-10-07",
                    ])
                    return pd.DatetimeIndex(super().precomputed_holidays()).union(closures)

            calendar = Shanghai2027(end="2027-12-31")
        _calendar_cache[code] = calendar
    return _calendar_cache[code]


def calendar_unknown(market_id: str, moment: datetime) -> bool:
    codes = CALENDARS.get(market_id)
    if not codes:
        return True
    for code in codes:
        try:
            calendar = _calendar(code)
            if moment.astimezone(calendar.tz).date() > calendar.last_session.date():
                return True
        except Exception:
            return True
    return False


def market_open(market_id: str) -> bool:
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
            if pd.notna(row.get("break_start")) and pd.notna(row.get("break_end")):
                if row["break_start"] <= moment < row["break_end"]:
                    continue
            if pd.Timestamp(row["open"]) <= moment <= pd.Timestamp(row["close"]):
                return True
        except Exception:
            continue
    return False


def last_close_timestamp(market_id: str) -> float | None:
    """Return the UTC epoch timestamp of the most recent completed session close."""
    codes = CALENDARS.get(market_id)
    if not codes:
        return None
    try:
        import pandas as pd

        moment = pd.Timestamp(datetime.now(timezone.utc))
    except Exception:
        return None
    latest_close: float | None = None
    for code in codes:
        try:
            schedule = _calendar(code).schedule
            closes = schedule["close"]
            finished = closes[closes <= moment]
            if len(finished) == 0:
                continue
            ts = pd.Timestamp(finished.iloc[-1]).timestamp()
            if latest_close is None or ts > latest_close:
                latest_close = ts
        except Exception:
            continue
    return latest_close


def open_markets() -> list[str]:
    return [market_id for market_id in CALENDARS if market_open(market_id)]


def _pick(item: dict, *keys: str):
    for key in keys:
        if key in item and item[key] is not None:
            return item[key]
    return None


def fetch_cn() -> list[dict]:
    fn = getattr(ak, "stock_zh_a_spot_sina", None) or ak.stock_zh_a_spot
    frame = fn()
    rows: list[dict] = []
    for item in frame.to_dict("records"):
        code = str(_pick(item, "代码", "symbol") or "")
        for prefix in ("sh", "sz", "bj", "SH", "SZ", "BJ"):
            if code.startswith(prefix):
                code = code[len(prefix) :]
                break
        price = _pick(item, "最新价", "trade", "price")
        pct = _pick(item, "涨跌幅", "changepercent", "pct")
        amount = _pick(item, "成交额", "amount")
        if not code.isdigit() or len(code) != 6 or not finite(price) or not finite(pct):
            continue
        price_val = float(price)
        if price_val <= 0:
            continue
        rows.append(
            {
                "code": code,
                "name": str(_pick(item, "名称", "name") or code).strip(),
                "price": round(price_val, 3),
                "pct": round(float(pct), 2),
                "turnover": round(max(0.0, float(amount)) / 1e8, 6) if finite(amount) else 0.0,
                "market_cap": 0.0,
                "currency": "CNY",
                "sector": "",
            }
        )
    if len(rows) < 4000:
        raise RuntimeError(f"AKShare A shares unexpectedly short: {len(rows)}")
    rows.sort(key=lambda row: (-row["turnover"], row["code"]))
    return rows


def normalize_hk_code(raw: str) -> str:
    digits = "".join(ch for ch in str(raw) if ch.isdigit())
    if not digits:
        return str(raw).strip()
    short = digits.lstrip("0") or "0"
    if len(short) < 4:
        short = short.zfill(4)
    return f"{short}.HK"


def fetch_hk_sina() -> list[dict]:
    fn = getattr(ak, "stock_hk_spot_sina", None) or ak.stock_hk_spot
    frame = fn()
    rows: list[dict] = []
    for item in frame.to_dict("records"):
        raw_code = str(_pick(item, "代码", "symbol") or "").strip()
        price = _pick(item, "最新价", "lasttrade", "price")
        pct = _pick(item, "涨跌幅", "changepercent", "pct")
        amount = _pick(item, "成交额", "amount")
        volume = _pick(item, "成交量", "volume")
        if not raw_code or not finite(price) or not finite(pct):
            continue
        price_val = float(price)
        if price_val <= 0:
            continue
        name = str(_pick(item, "中文名称", "名称", "英文名称", "name") or raw_code).strip()
        if finite(amount) and float(amount) > 0:
            turnover = float(amount) / 1e8
        elif finite(volume) and float(volume) > 0:
            turnover = (price_val * float(volume)) / 1e8
        else:
            turnover = 0.0
        rows.append(
            {
                "code": normalize_hk_code(raw_code),
                "name": name,
                "price": round(price_val, 3),
                "pct": round(float(pct), 2),
                "turnover": round(max(0.0, turnover), 6),
                "market_cap": 0.0,
                "currency": "HKD",
                "sector": "",
            }
        )
    if len(rows) < 500:
        raise RuntimeError(f"AKShare HK shares unexpectedly short: {len(rows)}")
    rows.sort(key=lambda row: (-row["turnover"], row["code"]))
    return rows


def _parse_screener_quote(market_id: str, cfg: dict, item: dict, sector: str) -> dict | None:
    symbol = str(item.get("symbol") or "").strip()
    if not symbol:
        return None
    price = item.get("regularMarketPrice")
    if not finite(price) or float(price) <= 0:
        return None
    raw_currency = str(item.get("currency") or cfg["currency"])
    currency, scale = SUBUNIT_CURRENCY.get(raw_currency, (raw_currency, 1.0))
    if not cfg.get("anyCurrency") and currency != cfg["currency"]:
        return None

    name = str(item.get("shortName") or item.get("longName") or symbol).strip()
    if market_id == "BR" and BDR_RE.search(symbol):
        return None
    if market_id == "CA" and "CDR" in name.upper():
        return None
    if market_id == "EU" and "%" in name:
        return None

    price_val = float(price) * scale
    pct = item.get("regularMarketChangePercent")
    pct_val = float(pct) if finite(pct) else 0.0
    volume = item.get("regularMarketVolume")
    vol_val = max(0.0, float(volume)) if finite(volume) else 0.0
    cap = item.get("marketCap")
    cap_val = max(0.0, float(cap)) if finite(cap) else 0.0
    turnover = (price_val * vol_val) / 1e8

    return {
        "code": symbol,
        "name": name,
        "price": round(price_val, 3),
        "pct": round(pct_val, 2),
        "turnover": round(max(0.0, turnover), 6),
        "market_cap": cap_val,
        "currency": currency,
        "sector": sector or str(item.get("sector") or "").strip(),
    }


def _exchange_query(exchanges: list[str], sector: str | None = None):
    clauses = [
        yf.EquityQuery("is-in", ["exchange", *exchanges])
        if len(exchanges) > 1
        else yf.EquityQuery("eq", ["exchange", exchanges[0]]),
        yf.EquityQuery("gt", ["intradaymarketcap", 0]),
    ]
    if sector:
        clauses.append(yf.EquityQuery("eq", ["sector", sector]))
    return yf.EquityQuery("and", clauses)


def _fetch_screener_pages(
    market_id: str,
    cfg: dict,
    query,
    limit: int,
    sector: str,
) -> list[dict]:
    collected: list[dict] = []
    offset = 0
    page_size = min(250, max(limit, 50))
    while len(collected) < limit:
        res = yf.screen(
            query,
            size=page_size,
            offset=offset,
            sortField="intradaymarketcap",
            sortAsc=False,
        )
        quotes = res.get("quotes") or []
        if not quotes:
            break
        for item in quotes:
            parsed = _parse_screener_quote(market_id, cfg, item, sector)
            if parsed:
                collected.append(parsed)
                if len(collected) >= limit:
                    break
        total = int(res.get("total") or 0)
        offset += len(quotes)
        if offset >= total or len(quotes) < page_size:
            break
    return collected


def fetch_screener_market(market_id: str, cfg: dict) -> list[dict]:
    exchanges = cfg["exchanges"]
    target = int(cfg["target"])
    by_code: dict[str, dict] = {}

    if cfg["tier"] == "major":
        per_sector_limit = 1000
    else:
        per_sector_limit = max(20, math.ceil(target / 4))

    for sector in GICS_SECTORS:
        try:
            items = _fetch_screener_pages(
                market_id, cfg, _exchange_query(exchanges, sector), per_sector_limit, sector
            )
            for row in items:
                prev = by_code.get(row["code"])
                if not prev or row["market_cap"] > prev["market_cap"]:
                    by_code[row["code"]] = row
        except Exception:
            continue

    # Top up with an unfiltered exchange query if sector-tagged results are sparse
    # (common in smaller regional markets where Yahoo omits sector tags on some tickers).
    if len(by_code) < min(target, 40) or (cfg["tier"] != "major" and len(by_code) < target):
        try:
            extras = _fetch_screener_pages(
                market_id, cfg, _exchange_query(exchanges, None), min(target * 2, 500), ""
            )
            for row in extras:
                if row["code"] not in by_code:
                    by_code[row["code"]] = row
        except Exception:
            pass

    rows = list(by_code.values())
    if len(rows) < 5 and market_id in UNIVERSE:
        return fetch_fallback_universe_market(market_id, cfg)

    rows.sort(key=lambda row: (-row["market_cap"], -row["turnover"], row["code"]))
    if target > 0 and len(rows) > target:
        rows = rows[:target]
    return rows


def fetch_fallback_universe_market(market_id: str, cfg: dict) -> list[dict]:
    items = UNIVERSE.get(market_id) or []
    if not items:
        return []
    tickers = [item["ticker"] for item in items]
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
        raise RuntimeError(f"yfinance fallback returned no data for {market_id}")
    rows: list[dict] = []
    for item in items:
        ticker = item["ticker"]
        try:
            if len(tickers) == 1:
                series = frame["Close"].dropna()
                vol = frame["Volume"].reindex(series.index).dropna()
            else:
                series = frame[ticker]["Close"].dropna()
                vol = frame[ticker]["Volume"].reindex(series.index).dropna()
            if not len(series):
                continue
            close = float(series.iloc[-1])
            prev = float(series.iloc[-2]) if len(series) > 1 else close
            volume = float(vol.iloc[-1]) if len(vol) else 0.0
            if not finite(close) or close <= 0:
                continue
            pct = ((close / prev - 1.0) * 100.0) if prev > 0 else 0.0
            amount = (close * volume) / 1e8 if finite(volume) else 0.0
            rows.append(
                {
                    "code": ticker,
                    "name": item["name"],
                    "price": round(close, 3),
                    "pct": round(pct, 2) if finite(pct) else 0.0,
                    "turnover": round(max(0.0, amount), 6),
                    "market_cap": 0.0,
                    "currency": cfg["currency"],
                    "sector": "",
                }
            )
        except (KeyError, IndexError, TypeError, ValueError):
            continue
    if not rows:
        raise RuntimeError(f"yfinance fallback produced 0 valid rows for {market_id}")
    return rows


def fetch_cn_screener() -> list[dict]:
    """Fallback A-share fetcher via yfinance screener (reliable from overseas runners)."""
    cfg = MARKET_CONFIG["CN"]
    rows = fetch_screener_market("CN", cfg)
    cleaned: list[dict] = []
    seen: set[str] = set()
    for row in rows:
        code = row["code"].split(".")[0]
        if not code.isdigit() or len(code) != 6 or code in seen:
            continue
        seen.add(code)
        cleaned.append({**row, "code": code, "currency": "CNY"})
    if len(cleaned) < 200:
        raise RuntimeError(f"yfinance CN screener unexpectedly short: {len(cleaned)}")
    cleaned.sort(key=lambda row: (-row["turnover"], -row["market_cap"], row["code"]))
    return cleaned


def fetch_market(market_id: str) -> tuple[list[dict], str]:
    cfg = MARKET_CONFIG[market_id]
    if market_id == "CN":
        try:
            return fetch_cn(), "AKShare 新浪全市场"
        except Exception as err:
            print(f"[quotes] CN AKShare failed ({err}), falling back to yfinance SHH/SHZ", flush=True)
            return fetch_cn_screener(), "yfinance A 股筛选"
    if market_id == "HK":
        try:
            return fetch_hk_sina(), "AKShare 新浪港股全市场"
        except Exception as err:
            print(f"[quotes] HK AKShare failed ({err}), falling back to yfinance HKG", flush=True)
            return fetch_screener_market("HK", cfg), "yfinance HKG"
    return fetch_screener_market(market_id, cfg), "yfinance 实时筛选"


def _fetch_sina_province_node(node: str, province_short: str) -> dict[str, tuple[str, float | None, float | None, float]]:
    """Fetch A-share stocks belonging to a Sina province node (returns HQ + mktcap in CNY)."""
    out: dict[str, tuple[str, float | None, float | None, float]] = {}
    session = requests.Session()
    session.headers.update({"User-Agent": "Mozilla/5.0", "Referer": "https://vip.stock.finance.sina.com.cn/"})
    page = 1
    while page <= 25:
        resp = session.get(
            "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData",
            params={"page": str(page), "num": "80", "sort": "symbol", "asc": "1", "node": node},
            timeout=12,
        )
        if resp.status_code != 200:
            break
        data = resp.json()
        if not isinstance(data, list) or not data:
            break
        for item in data:
            code = str(item.get("code") or "").strip()
            if not code.isdigit() or len(code) != 6:
                continue
            name = str(item.get("name") or code).strip()
            mktcap_wan = item.get("mktcap")
            cap_cny = round(float(mktcap_wan) * 1e4, 2) if finite(mktcap_wan) and float(mktcap_wan) > 0 else 0.0
            resolved = resolve_cn_city(code, name, province_short)
            if resolved:
                out[code] = (resolved[0], resolved[1], resolved[2], cap_cny)
        if len(data) < 80:
            break
        page += 1
    return out


def enrich_cn_hq_and_mktcap() -> int:
    """Populate real headquarters province/city and total market cap (CNY) for all A-shares."""
    merged: dict[str, tuple[str, float | None, float | None, float]] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [
            pool.submit(_fetch_sina_province_node, node, p_short)
            for node, (p_short, _, _) in CN_PROVINCE_NODES.items()
        ]
        for fut in futures:
            try:
                merged.update(fut.result())
            except Exception:
                continue
    if not merged:
        return 0
    return store.enrich_hq_and_cap("CN", merged)


def _fetch_sina_sse_index() -> dict | None:
    """Fetch real-time Shanghai Composite Index (sh000001) directly from Sina."""
    try:
        resp = requests.get(
            "https://hq.sinajs.cn/list=sh000001",
            headers={"Referer": "https://finance.sina.com.cn", "User-Agent": "Mozilla/5.0"},
            timeout=8,
        )
        if resp.status_code != 200 or '"' not in resp.text:
            return None
        parts = resp.text.split('"')[1].split(",")
        if len(parts) < 4:
            return None
        prev_close = float(parts[2])
        price = float(parts[3])
        if not finite(price) or not finite(prev_close) or price <= 0 or prev_close <= 0:
            return None
        pct = (price / prev_close - 1.0) * 100.0
        return {
            "market_id": "CN",
            "symbol": "000001.SS",
            "name_zh": "上证指数",
            "name_en": "SSE Composite",
            "value": round(price, 2),
            "pct": round(pct, 2),
        }
    except Exception:
        return None


def _fetch_single_index_info(market_id: str, symbol: str, name_zh: str, name_en: str) -> dict | None:
    try:
        info = yf.Ticker(symbol).info or {}
        price = info.get("regularMarketPrice")
        pct = info.get("regularMarketChangePercent")
        prev = info.get("regularMarketPreviousClose") or info.get("previousClose")
        if not finite(price) or float(price) <= 0:
            return None
        price_val = float(price)
        if finite(pct):
            pct_val = float(pct)
        elif finite(prev) and float(prev) > 0:
            pct_val = (price_val / float(prev) - 1.0) * 100.0
        else:
            return None
        return {
            "market_id": market_id,
            "symbol": symbol,
            "name_zh": name_zh,
            "name_en": name_en,
            "value": round(price_val, 2),
            "pct": round(pct_val, 2),
        }
    except Exception:
        return None


def refresh_indices() -> int:
    """Fetch real benchmark market indices for all markets and persist to SQLite."""
    rows: list[dict] = []
    found_markets: set[str] = set()

    cn_sina = _fetch_sina_sse_index()
    if cn_sina:
        rows.append(cn_sina)
        found_markets.add("CN")

    yf_items = [(m, *spec) for m, spec in BENCHMARK_INDICES.items() if m not in found_markets]
    tickers = [item[1] for item in yf_items]
    missing_for_info: list[tuple[str, str, str, str]] = []

    if tickers:
        try:
            df = yf.download(
                tickers,
                period="5d",
                interval="1d",
                group_by="ticker",
                progress=False,
                auto_adjust=False,
                threads=True,
                timeout=20,
            )
        except Exception:
            df = None

        for market_id, symbol, name_zh, name_en in yf_items:
            val = prev = None
            try:
                if df is not None and not df.empty:
                    series = (df["Close"] if len(tickers) == 1 else df[symbol]["Close"]).dropna()
                    if len(series) >= 2:
                        val = float(series.iloc[-1])
                        prev = float(series.iloc[-2])
            except (KeyError, IndexError, TypeError, ValueError):
                val = prev = None
            if val is not None and prev is not None and finite(val) and finite(prev) and val > 0 and prev > 0:
                rows.append(
                    {
                        "market_id": market_id,
                        "symbol": symbol,
                        "name_zh": name_zh,
                        "name_en": name_en,
                        "value": round(val, 2),
                        "pct": round((val / prev - 1.0) * 100.0, 2),
                    }
                )
                found_markets.add(market_id)
            else:
                missing_for_info.append((market_id, symbol, name_zh, name_en))

    if missing_for_info:
        with ThreadPoolExecutor(max_workers=min(5, len(missing_for_info))) as pool:
            for res in pool.map(lambda args: _fetch_single_index_info(*args), missing_for_info):
                if res:
                    rows.append(res)

    if not rows:
        return 0
    saved = store.save_indices(rows, now_iso())
    print(f"[quotes] benchmark indices updated: {saved}/{len(BENCHMARK_INDICES)} markets", flush=True)
    return saved


def enrich_hk_sectors() -> int:
    """Populate real GICS sectors for HK quotes already stored from AKShare."""
    cfg = MARKET_CONFIG["HK"]
    sector_map: dict[str, tuple[str, float]] = {}
    for sector in GICS_SECTORS:
        try:
            items = _fetch_screener_pages("HK", cfg, _exchange_query(["HKG"], sector), 400, sector)
            for row in items:
                code = normalize_hk_code(row["code"].split(".")[0])
                sector_map[code] = (sector, row["market_cap"])
        except Exception:
            continue
    return store.enrich_sectors("HK", sector_map)


def session_info(market_id, moment):
    """Trading calendar context only. This is not a per-trade timestamp."""
    import pandas as pd

    stamp = pd.Timestamp(moment)
    sessions = []
    openings = []
    for code in CALENDARS.get(market_id, ()):
        schedule = _calendar(code).schedule
        past = schedule[schedule["open"] <= stamp]
        future = schedule[schedule["open"] > stamp]
        if not past.empty:
            row = past.iloc[-1]
            start = row["open"]
            if pd.notna(row.get("break_end")) and stamp >= row["break_end"]:
                start = row["break_end"]
            sessions.append((row["open"], past.index[-1].date().isoformat(), row["close"], start))
            if pd.notna(row.get("break_start")) and row["break_start"] <= stamp < row["break_end"]:
                openings.append(row["break_end"])
        if not future.empty:
            openings.append(future.iloc[0]["open"])
    session = max(sessions) if sessions else None
    return {
        "sessionDate": session[1] if session else None,
        "sessionOpen": session[0].isoformat() if session else None,
        "sessionClose": session[2].isoformat() if session else None,
        "tradingSince": session[3].isoformat() if session else None,
        "nextOpen": min(openings).isoformat() if openings else None,
    }


sectors_ready = threading.Event()


def update_cn_sectors():
    # Do network I/O outside both the quote loop and the SQLite transaction.
    while True:
        try:
            if not store.get_market_meta().get("CN", {}).get("count"):
                time.sleep(60)
                continue
            matched = store.enrich_sectors("CN", cn_companies.sectors())
            print(f"[quotes] CN industries: {matched} matched", flush=True)
            sectors_ready.set()
            time.sleep(86400)
        except Exception as exc:
            print(f"[quotes] CN industries retained: {type(exc).__name__}", flush=True)
            time.sleep(3600)


def reload_snapshot() -> dict | None:
    global snapshot, last_error
    loaded = store.load_snapshot(MARKET_ORDER, open_markets(), SOURCE, now_iso())
    if loaded:
        moment = datetime.now(timezone.utc)
        for mid, meta in loaded["marketMeta"].items():
            meta["refreshSeconds"] = TIER_INTERVALS[MARKET_CONFIG[mid]["tier"]]["open"]
            if calendar_unknown(mid, moment):
                meta["calendarUnknown"] = mid not in loaded["openMarkets"]
                continue
            try:
                meta.update(session_info(mid, moment))
            except (KeyError, ValueError, TypeError, IndexError):
                meta["calendarUnknown"] = True
    with lock:
        snapshot = loaded
        if loaded is not None and not any(m["lastError"] for m in loaded["marketMeta"].values()):
            last_error = None
    return loaded


def refresh_market(market_id: str) -> bool:
    global last_error, last_attempt
    cfg = MARKET_CONFIG[market_id]
    attempt = now_iso()
    with lock:
        syncing_markets.add(market_id)
        last_attempt = attempt
    try:
        rows, src = fetch_market(market_id)
        saved = store.save_market_quotes(market_id, cfg["tier"], rows, src, now_iso())
        if saved > 0:
            print(f"[quotes] {market_id} ({cfg['tier']}): {saved} symbols saved ({src})", flush=True)
            if market_id == "CN" and store.count_missing_hq("CN") > 300:
                try:
                    enriched = enrich_cn_hq_and_mktcap()
                    if enriched:
                        print(f"[quotes] CN HQ & market-cap enriched: {enriched} symbols", flush=True)
                except Exception as err:  # noqa: BLE001
                    print(f"[quotes] CN HQ enrichment skipped: {err}", flush=True)
            return True
        store.record_error(market_id, cfg["tier"], attempt, "0 valid quotes returned")
        return False
    except Exception as error:  # noqa: BLE001
        msg = f"{market_id}: {error}"
        store.record_error(market_id, cfg["tier"], attempt, str(error))
        with lock:
            last_error = msg
        print(f"[quotes] {msg}", flush=True)
        return False
    finally:
        with lock:
            syncing_markets.discard(market_id)


def select_due_markets(
    meta: dict[str, dict],
    currently_open: set[str],
    now_ts: float,
    *,
    bootstrap_all: bool = False,
    max_idle: int = 2,
) -> tuple[list[str], list[str]]:
    """Return (urgent_markets, idle_markets) due for refresh."""
    unpopulated_major: list[str] = []
    unpopulated_other: list[str] = []
    due_open: list[tuple[int, float, str]] = []
    due_idle: list[tuple[int, float, str]] = []
    tier_rank = {"major": 0, "developed": 1, "regional": 2}

    for mid in MARKET_ORDER:
        cfg = MARKET_CONFIG[mid]
        info = meta.get(mid)
        count = info["count"] if info else 0
        last_upd = parse_iso(info["lastUpdated"]) if info else None
        last_att = parse_iso(info["lastAttempt"]) if info else None

        # Retry backoff (2 min) for failed empty markets so we don't hammer Yahoo in a tight loop.
        if count == 0:
            if last_att is not None and now_ts - last_att < 120:
                continue
            if cfg["tier"] == "major":
                unpopulated_major.append(mid)
            else:
                unpopulated_other.append(mid)
            continue

        is_open = mid in currently_open
        # A missing or expired calendar must not leave quotes on the overnight
        # schedule indefinitely. Probe without claiming that trading is open.
        moment = datetime.fromtimestamp(now_ts, timezone.utc)
        probe = (not is_open and calendar_unknown(mid, moment)
                 and (moment.weekday() < 5 or (mid == "EG" and moment.weekday() == 6)))
        interval = TIER_INTERVALS[cfg["tier"]]["open" if is_open or probe else "closed"]
        age = (now_ts - last_upd) if last_upd is not None else float("inf")
        needs_post_close = False
        if not is_open and last_upd is not None:
            close_ts = last_close_timestamp(mid)
            # If the latest stored quote was captured before the market's most recent
            # session close, force one post-close refresh to capture final closing prices.
            if close_ts is not None and now_ts >= close_ts + 120 and last_upd < close_ts + 120:
                needs_post_close = True
        if not needs_post_close and age < interval:
            continue
        if last_att is not None and now_ts - last_att < 120:
            continue

        entry = (tier_rank[cfg["tier"]], -age, mid)
        if is_open or needs_post_close:
            due_open.append(entry)
        else:
            due_idle.append(entry)

    due_open.sort()
    due_idle.sort()
    urgent = unpopulated_major + [mid for _, _, mid in due_open]
    # A missing market must never block refreshing an existing market.
    idle = [mid for _, _, mid in due_idle[:max(0, max_idle)]]
    if bootstrap_all:
        return urgent, unpopulated_other + idle
    return urgent, unpopulated_other[:3] or idle


def scheduler_loop() -> None:
    global last_error
    last_hk_enrich = 0.0
    last_index_refresh = 0.0
    publish_dir = os.environ.get("QUOTE_PUBLISH_DIR")
    published = None
    last_pulse = 0.0
    archive_versions = {}
    while True:
        try:
            meta = store.get_market_meta()
            currently_open = set(open_markets())
            now_ts = time.time()
            urgent, idle = select_due_markets(meta, currently_open, now_ts)

            # Failed refreshes also change metadata (lastError and staleMarkets).
            changed = bool(urgent or idle)
            if sectors_ready.is_set():
                sectors_ready.clear()
                changed = True
            if now_ts - last_index_refresh >= 300:
                try:
                    if refresh_indices() > 0:
                        changed = True
                except Exception as err:  # noqa: BLE001
                    print(f"[quotes] benchmark indices refresh skipped: {err}", flush=True)
                last_index_refresh = now_ts
            if urgent:
                with ThreadPoolExecutor(max_workers=min(3, len(urgent))) as pool:
                    list(pool.map(refresh_market, urgent))
            elif idle:
                for mid in idle:
                    refresh_market(mid)
                    time.sleep(0.6)
            elif now_ts - last_hk_enrich > 21600 and meta.get("HK", {}).get("count", 0) > 0:
                # Gently enrich HK GICS sectors during true idle windows (every 6h).
                try:
                    n = enrich_hk_sectors()
                    if n:
                        print(f"[quotes] HK idle sector enrichment updated {n} symbols", flush=True)
                        changed = True
                except Exception:
                    pass
                last_hk_enrich = now_ts

            if changed or snapshot is None or set(snapshot["openMarkets"]) != currently_open:
                reload_snapshot()
            if publish_dir and snapshot is not None:
                directory = Path(publish_dir)
                if published is not snapshot:
                    publish(directory, snapshot)
                    published = snapshot
                    last_pulse = 0
                if time.time() - last_pulse >= 30:
                    heartbeat(directory, now_iso())
                    last_pulse = time.time()
                    versions = {mid: info["lastUpdated"] for mid, info in snapshot["marketMeta"].items()}
                    if versions != archive_versions:
                        try:
                            count = capture(DB_PATH.with_name("archive.db"), snapshot)
                            archive_versions = versions
                            if count:
                                print(f"[archive] stored {count} market samples", flush=True)
                        except Exception as exc:
                            print(f"[archive] skipped: {exc}", flush=True)
        except Exception as error:  # noqa: BLE001
            with lock:
                last_error = str(error)
            print(f"[quotes] scheduler error: {error}", flush=True)
        time.sleep(10)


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
        if path == "/api/replay":
            query = parse_qs(urlparse(self.path).query, keep_blank_values=True)
            self.send_json(*replay_request(DB_PATH.with_name("archive.db"), MARKET_ORDER, query))
            return
        if path in ("/api/company", "/api/history"):
            query = parse_qs(urlparse(self.path).query)
            market = query.get("market", [""])[0]
            code = query.get("code", [""])[0]
            with lock:
                rows = snapshot["markets"].get(market, []) if snapshot else []
                meta = snapshot["marketMeta"].get(market, {}) if snapshot else {}
            row = next((item for item in rows if item["code"] == code), None)
            if row is None:
                self.send_json(404, {})
                return
            if path == "/api/history":
                self.send_json(*daily_history(store, market, code, row["currency"], SUBUNIT_CURRENCY,
                                              parse_iso(meta.get("sessionClose")), meta.get("sessionDate")))
            else:
                self.send_json(*company_profile(store, market, code))
            return
        if path == "/api/health":
            with lock:
                snap = snapshot
                syncing = sorted(syncing_markets)
                err = last_error
                attempt = last_attempt
            body = {
                "ok": True,
                "ready": snap is not None,
                "source": SOURCE,
                "dbPath": str(DB_PATH),
                "asOf": snap["asOf"] if snap else None,
                "rosterHash": snap["rosterHash"] if snap else None,
                "totalSymbols": sum(len(rows) for rows in snap["markets"].values()) if snap else 0,
                "populatedMarkets": snap["populatedMarkets"] if snap else 0,
                "totalMarkets": len(MARKET_ORDER),
                "openMarkets": snap["openMarkets"] if snap else open_markets(),
                "syncing": syncing,
                "lastAttempt": attempt,
                "lastError": err,
                "markets": {key: len(rows) for key, rows in snap["markets"].items()} if snap else {},
                "marketMeta": snap["marketMeta"] if snap else store.get_market_meta(),
            }
            self.send_json(200, body)
            return
        if path == "/api/snapshot":
            with lock:
                body = snapshot
                err = last_error
                attempt = last_attempt
                syncing = sorted(syncing_markets)
            if body is None:
                self.send_json(
                    503,
                    {
                        "error": err or "正在初始化全球真实行情库（首次同步主流市场中）",
                        "syncing": syncing,
                        "lastAttempt": attempt,
                    },
                )
            else:
                self.send_json(200, body)
            return
        self.send_json(404, {"error": "Not found. Use /api/snapshot or /api/health."})


def run_export(
    output_path: Path,
    max_idle: int = 4,
    bootstrap_all: bool = False,
    force_all: bool = False,
) -> dict:
    """Run one sync cycle and export a static snapshot JSON (for GitHub Pages / CI)."""
    meta = store.get_market_meta()
    currently_open = set(open_markets())
    now_ts = time.time()

    if force_all:
        targets = list(MARKET_ORDER)
    else:
        urgent, idle = select_due_markets(
            meta, currently_open, now_ts, bootstrap_all=bootstrap_all, max_idle=max_idle
        )
        targets = urgent + idle

    if targets:
        print(f"[quotes] export syncing {len(targets)} markets: {', '.join(targets)}", flush=True)
        with ThreadPoolExecutor(max_workers=min(4, len(targets))) as pool:
            list(pool.map(refresh_market, targets))
    else:
        print("[quotes] export: no markets due for refresh", flush=True)

    try:
        refresh_indices()
    except Exception as err:  # noqa: BLE001
        print(f"[quotes] benchmark indices refresh skipped: {err}", flush=True)

    # Ensure CN has real headquarters coordinates & total market caps even when CN
    # was already cached from an earlier run before HQ enrichment existed.
    if store.count_missing_hq("CN") > 300:
        try:
            enriched = enrich_cn_hq_and_mktcap()
            if enriched:
                print(f"[quotes] CN HQ & market-cap enriched: {enriched} symbols", flush=True)
        except Exception as err:  # noqa: BLE001
            print(f"[quotes] CN HQ enrichment skipped: {err}", flush=True)

    snap = reload_snapshot()
    if snap is None:
        raise RuntimeError("No market quotes available to export")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = output_path.with_suffix(output_path.suffix + ".tmp")
    tmp_path.write_text(
        json.dumps(snap, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    tmp_path.replace(output_path)
    total = sum(len(rows) for rows in snap["markets"].values())
    print(
        f"[quotes] exported {total} symbols across {snap['populatedMarkets']}/{snap['totalMarkets']} markets -> {output_path}",
        flush=True,
    )
    return snap


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Stock Planet SQLite quote relay & static exporter")
    parser.add_argument("--publisher", action="store_true", help="Run only the feed scheduler without an HTTP listener")
    parser.add_argument("--export", type=Path, default=None, help="Export static snapshot JSON and exit")
    parser.add_argument("--max-idle", type=int, default=4, help="Max closed/idle markets to refresh in export mode")
    parser.add_argument("--bootstrap-all", action="store_true", help="Populate all empty markets in export mode")
    parser.add_argument("--force-all", action="store_true", help="Force refresh all 36 markets in export mode")
    args = parser.parse_args()

    if args.export:
        run_export(
            args.export,
            max_idle=args.max_idle,
            bootstrap_all=args.bootstrap_all,
            force_all=args.force_all,
        )
    else:
        initial = reload_snapshot()
        if initial:
            total = sum(len(rows) for rows in initial["markets"].values())
            print(
                f"[quotes] loaded {total} persisted symbols across {initial['populatedMarkets']}/{len(MARKET_ORDER)} markets from {DB_PATH}",
                flush=True,
            )
        else:
            print(f"[quotes] {DB_PATH} is empty; bootstrapping major markets first...", flush=True)
        threading.Thread(target=update_cn_sectors, daemon=True).start()
        if args.publisher:
            if not os.environ.get("QUOTE_PUBLISH_DIR"):
                parser.error("--publisher requires QUOTE_PUBLISH_DIR")
            if initial:
                publish(Path(os.environ["QUOTE_PUBLISH_DIR"]), initial)
            if os.environ.get("QUOTE_DETAILS_PORT"):
                details = ThreadingHTTPServer(("127.0.0.1", int(os.environ["QUOTE_DETAILS_PORT"])), Handler)
                threading.Thread(target=details.serve_forever, daemon=True).start()
            scheduler_loop()
            raise SystemExit(1)
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
        threading.Thread(target=scheduler_loop, daemon=True).start()
        print(f"[quotes] http://127.0.0.1:{PORT}/api/snapshot ({SOURCE})", flush=True)
        server.serve_forever()
