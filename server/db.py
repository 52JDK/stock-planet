"""SQLite persistence layer for Stock Planet real market data.

Stores every market's latest real quotes, sector metadata, headquarters
coordinates, and refresh timestamps so restarts serve real persisted data
immediately without any mock fallback.
"""

from __future__ import annotations

from contextlib import contextmanager
import hashlib
import sqlite3
import threading
from pathlib import Path

from geo_hq import FX_TO_USD, resolve_hq, to_usd_cap

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "market.db"


class QuoteStore:
    def __init__(self, db_path: Path | str = DEFAULT_DB_PATH):
        self.db_path = Path(db_path)
        self._lock = threading.Lock()
        self._init_schema()

    @contextmanager
    def _connect(self):
        conn = sqlite3.connect(self.db_path, timeout=30.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            with conn:
                yield conn
        finally:
            conn.close()

    def read_profile(self, market, code):
        with self._connect() as conn:
            return conn.execute(
                "SELECT fetched, payload FROM company_profiles WHERE market_id=? AND code=?",
                (market, code),
            ).fetchone()

    def save_profile(self, market, code, fetched, payload):
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO company_profiles(market_id,code,fetched,payload) VALUES(?,?,?,?)",
                (market, code, fetched, payload),
            )

    def read_history(self, market, code):
        with self._connect() as conn:
            return conn.execute(
                "SELECT fetched, payload FROM daily_history WHERE market_id=? AND code=?",
                (market, code),
            ).fetchone()

    def save_history(self, market, code, fetched, payload):
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO daily_history(market_id,code,fetched,payload) VALUES(?,?,?,?)",
                (market, code, fetched, payload),
            )

    def _init_schema(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS company_profiles (
                    market_id TEXT NOT NULL,
                    code TEXT NOT NULL,
                    fetched REAL NOT NULL,
                    payload TEXT NOT NULL,
                    PRIMARY KEY (market_id, code)
                );

                CREATE TABLE IF NOT EXISTS daily_history (
                    market_id TEXT NOT NULL,
                    code TEXT NOT NULL,
                    fetched REAL NOT NULL,
                    payload TEXT NOT NULL,
                    PRIMARY KEY (market_id, code)
                );

                CREATE TABLE IF NOT EXISTS market_meta (
                    market_id TEXT PRIMARY KEY,
                    tier TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT '',
                    last_updated TEXT,
                    last_attempt TEXT,
                    last_error TEXT,
                    symbol_count INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS quotes (
                    market_id TEXT NOT NULL,
                    code TEXT NOT NULL,
                    name TEXT NOT NULL,
                    price REAL NOT NULL,
                    pct REAL NOT NULL,
                    turnover REAL NOT NULL,
                    market_cap REAL NOT NULL DEFAULT 0,
                    currency TEXT NOT NULL,
                    sector TEXT NOT NULL DEFAULT '',
                    hq_name TEXT NOT NULL DEFAULT '',
                    hq_lon REAL,
                    hq_lat REAL,
                    rank INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (market_id, code)
                );

                CREATE INDEX IF NOT EXISTS idx_quotes_market_rank
                    ON quotes (market_id, rank, code);

                CREATE TABLE IF NOT EXISTS market_indices (
                    market_id TEXT PRIMARY KEY,
                    symbol TEXT NOT NULL,
                    name_zh TEXT NOT NULL,
                    name_en TEXT NOT NULL,
                    value REAL NOT NULL,
                    pct REAL NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            # Seamless schema migration for cached DBs created before HQ columns existed.
            cols = {row["name"] for row in conn.execute("PRAGMA table_info(quotes)")}
            if "hq_name" not in cols:
                conn.execute("ALTER TABLE quotes ADD COLUMN hq_name TEXT NOT NULL DEFAULT ''")
            if "hq_lon" not in cols:
                conn.execute("ALTER TABLE quotes ADD COLUMN hq_lon REAL")
            if "hq_lat" not in cols:
                conn.execute("ALTER TABLE quotes ADD COLUMN hq_lat REAL")

    def save_market_quotes(
        self,
        market_id: str,
        tier: str,
        rows: list[dict],
        source: str,
        updated_at: str,
        preserve_sector: bool = True,
    ) -> int:
        if not rows:
            return 0
        with self._lock, self._connect() as conn:
            previous = dict(conn.execute(
                "SELECT code, name FROM quotes WHERE market_id = ?", (market_id,)
            ).fetchall())
            fallback = market_id in ("CN", "HK") and source.startswith("yfinance")
            existing_meta: dict[str, tuple[str, float, str, float | None, float | None]] = {}
            if preserve_sector:
                for rec in conn.execute(
                    "SELECT code, sector, market_cap, hq_name, hq_lon, hq_lat FROM quotes WHERE market_id = ?",
                    (market_id,),
                ):
                    existing_meta[rec["code"]] = (
                        rec["sector"] or "",
                        float(rec["market_cap"] or 0.0),
                        rec["hq_name"] or "",
                        rec["hq_lon"],
                        rec["hq_lat"],
                    )

            prepared = []
            seen: set[str] = set()
            for rank, row in enumerate(rows):
                code = str(row["code"]).strip()
                if not code or code in seen:
                    continue
                seen.add(code)
                prev_sector, prev_cap, prev_hq_name, prev_hq_lon, prev_hq_lat = existing_meta.get(
                    code, ("", 0.0, "", None, None)
                )
                sector = str(row.get("sector") or "").strip() or prev_sector
                if market_id == "CN" and prev_sector:
                    sector = prev_sector
                market_cap = float(row.get("market_cap") or 0.0) or prev_cap
                name = str(row.get("name") or code).strip()
                if fallback and code in previous and any("\u4e00" <= c <= "\u9fff" for c in previous[code]):
                    name = previous[code]
                row_hq_name = str(row.get("hq_name") or "").strip()
                row_hq_lon = row.get("hq_lon")
                row_hq_lat = row.get("hq_lat")
                if row_hq_lon is not None and row_hq_lat is not None:
                    hq_name, hq_lon, hq_lat = row_hq_name, float(row_hq_lon), float(row_hq_lat)
                else:
                    hq_name, hq_lon, hq_lat = resolve_hq(
                        market_id,
                        code,
                        name,
                        sector,
                        (prev_hq_name, prev_hq_lon, prev_hq_lat),
                    )
                prepared.append(
                    (
                        market_id,
                        code,
                        name,
                        float(row["price"]),
                        float(row["pct"]),
                        float(row.get("turnover") or 0.0),
                        market_cap,
                        str(row.get("currency") or "USD"),
                        sector,
                        hq_name,
                        hq_lon,
                        hq_lat,
                        rank,
                        updated_at,
                    )
                )

            if not prepared:
                return 0

            # A screener covers a different universe from an exchange-wide feed.
            # Keep the original timestamps for symbols missing from partial batches.
            partial = fallback or len(seen) < 0.9 * len(previous)
            if partial:
                conn.execute("UPDATE quotes SET rank = ? WHERE market_id = ?", (len(prepared), market_id))
            else:
                conn.execute("DELETE FROM quotes WHERE market_id = ?", (market_id,))
            total = len(seen | previous.keys()) if partial else len(seen)
            conn.executemany(
                """
                INSERT OR REPLACE INTO quotes (
                    market_id, code, name, price, pct, turnover,
                    market_cap, currency, sector, hq_name, hq_lon, hq_lat, rank, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                prepared,
            )
            conn.execute(
                """
                INSERT INTO market_meta (
                    market_id, tier, source, last_updated, last_attempt, last_error, symbol_count
                ) VALUES (?, ?, ?, ?, ?, NULL, ?)
                ON CONFLICT(market_id) DO UPDATE SET
                    tier = excluded.tier,
                    source = excluded.source,
                    last_updated = excluded.last_updated,
                    last_attempt = excluded.last_attempt,
                    last_error = NULL,
                    symbol_count = excluded.symbol_count
                """,
                (market_id, tier, source, updated_at, updated_at, total),
            )
            return len(prepared)

    def enrich_sectors(self, market_id: str, sector_by_code: dict[str, tuple[str, float]]) -> int:
        if not sector_by_code:
            return 0
        updated = 0
        with self._lock, self._connect() as conn:
            for code, (sector, market_cap) in sector_by_code.items():
                if not sector and not market_cap:
                    continue
                cur = conn.execute(
                    """
                    UPDATE quotes
                    SET sector = CASE WHEN ? != '' THEN ? ELSE sector END,
                        market_cap = CASE WHEN ? > 0 THEN ? ELSE market_cap END
                    WHERE market_id = ? AND code = ?
                    """,
                    (sector, sector, market_cap, market_cap, market_id, code),
                )
                updated += cur.rowcount
        return updated

    def enrich_hq_and_cap(
        self,
        market_id: str,
        enrichment: dict[str, tuple[str, float | None, float | None, float]],
    ) -> int:
        if not enrichment:
            return 0
        updated = 0
        with self._lock, self._connect() as conn:
            for code, (hq_name, hq_lon, hq_lat, market_cap) in enrichment.items():
                cur = conn.execute(
                    """
                    UPDATE quotes
                    SET hq_name = CASE WHEN ? != '' THEN ? ELSE hq_name END,
                        hq_lon = CASE WHEN ? IS NOT NULL THEN ? ELSE hq_lon END,
                        hq_lat = CASE WHEN ? IS NOT NULL THEN ? ELSE hq_lat END,
                        market_cap = CASE WHEN ? > 0 THEN ? ELSE market_cap END
                    WHERE market_id = ? AND code = ?
                    """,
                    (
                        hq_name,
                        hq_name,
                        hq_lon,
                        hq_lon,
                        hq_lat,
                        hq_lat,
                        market_cap,
                        market_cap,
                        market_id,
                        code,
                    ),
                )
                updated += cur.rowcount
        return updated

    def save_indices(self, rows: list[dict], updated_at: str) -> int:
        if not rows:
            return 0
        prepared = [
            (
                row["market_id"],
                row["symbol"],
                row["name_zh"],
                row["name_en"],
                float(row["value"]),
                float(row["pct"]),
                updated_at,
            )
            for row in rows
        ]
        with self._lock, self._connect() as conn:
            conn.executemany(
                """
                INSERT INTO market_indices (
                    market_id, symbol, name_zh, name_en, value, pct, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(market_id) DO UPDATE SET
                    symbol = excluded.symbol,
                    name_zh = excluded.name_zh,
                    name_en = excluded.name_en,
                    value = excluded.value,
                    pct = excluded.pct,
                    updated_at = excluded.updated_at
                """,
                prepared,
            )
        return len(prepared)

    def count_missing_hq(self, market_id: str) -> int:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT COUNT(*) AS n FROM quotes WHERE market_id = ? AND (hq_lon IS NULL OR market_cap <= 0)",
                (market_id,),
            ).fetchone()
            return int(row["n"]) if row else 0

    def record_error(self, market_id: str, tier: str, attempt_at: str, error: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO market_meta (
                    market_id, tier, source, last_updated, last_attempt, last_error, symbol_count
                ) VALUES (?, ?, '', NULL, ?, ?, 0)
                ON CONFLICT(market_id) DO UPDATE SET
                    tier = excluded.tier,
                    last_attempt = excluded.last_attempt,
                    last_error = excluded.last_error
                """,
                (market_id, tier, attempt_at, error),
            )

    def get_market_meta(self) -> dict[str, dict]:
        with self._lock, self._connect() as conn:
            rows = conn.execute("SELECT * FROM market_meta").fetchall()
        return {
            row["market_id"]: {
                "tier": row["tier"],
                "source": row["source"],
                "lastUpdated": row["last_updated"],
                "lastAttempt": row["last_attempt"],
                "lastError": row["last_error"],
                "count": int(row["symbol_count"] or 0),
            }
            for row in rows
        }

    def load_snapshot(
        self,
        market_order: list[str],
        open_markets: list[str],
        source: str,
        as_of_fallback: str,
    ) -> dict | None:
        with self._lock, self._connect() as conn:
            meta_rows = conn.execute("SELECT * FROM market_meta").fetchall()
            index_rows = conn.execute("SELECT * FROM market_indices").fetchall()
            quote_rows = conn.execute(
                """
                SELECT market_id, code, name, price, pct, turnover,
                       market_cap, currency, sector, hq_name, hq_lon, hq_lat, updated_at
                FROM quotes
                ORDER BY market_id ASC, rank ASC, code ASC
                """
            ).fetchall()

        if not quote_rows:
            return None

        meta_map = {row["market_id"]: row for row in meta_rows}
        grouped: dict[str, list[dict]] = {m: [] for m in market_order}
        for row in quote_rows:
            mid = row["market_id"]
            if mid not in grouped:
                grouped[mid] = []
            cap = float(row["market_cap"] or 0.0)
            currency = row["currency"]
            hq_name = row["hq_name"] or ""
            hq_lon = row["hq_lon"]
            hq_lat = row["hq_lat"]
            if hq_lon is None or hq_lat is None:
                hq_name, hq_lon, hq_lat = resolve_hq(
                    mid, row["code"], row["name"], row["sector"] or "", (hq_name, hq_lon, hq_lat)
                )
            item = {
                "code": row["code"],
                "name": row["name"],
                "price": row["price"],
                "pct": row["pct"],
                "turnover": row["turnover"],
                "marketCap": cap,
                "marketCapUsd": to_usd_cap(cap, currency),
                "currency": currency,
                "sector": row["sector"],
            }
            meta = meta_map.get(mid)
            if meta and row["updated_at"] != meta["last_updated"]:
                item["retainedAt"] = row["updated_at"]
            if hq_name:
                item["hq"] = hq_name
            if hq_lon is not None and hq_lat is not None:
                item["hqLon"] = round(float(hq_lon), 3)
                item["hqLat"] = round(float(hq_lat), 3)
            grouped[mid].append(item)

        markets = {mid: rows for mid, rows in grouped.items() if rows}
        if not markets:
            return None

        hasher = hashlib.sha1()
        latest_updated = ""
        stale_markets: list[str] = []
        market_meta: dict[str, dict] = {}
        for mid in market_order:
            meta = meta_map.get(mid)
            count = len(markets.get(mid, []))
            if meta and meta["last_updated"] and meta["last_updated"] > latest_updated:
                latest_updated = meta["last_updated"]
            retained = sum("retainedAt" in item for item in markets.get(mid, []))
            if retained or (meta and meta["last_error"] and count > 0):
                stale_markets.append(mid)
            market_meta[mid] = {
                "tier": meta["tier"] if meta else "regional",
                "source": meta["source"] if meta else "",
                "count": count,
                "retained": retained,
                "lastUpdated": meta["last_updated"] if meta else None,
                "lastError": meta["last_error"] if meta else None,
            }
            currencies = {q["currency"] for q in markets.get(mid, [])}
            if len(currencies) > 1:
                market_meta[mid]["fxToUsd"] = {c: FX_TO_USD[c] for c in currencies if c in FX_TO_USD}
            if count:
                hasher.update(mid.encode("utf-8"))
                hasher.update(b":")
                hasher.update(str(count).encode("utf-8"))
                hasher.update(b";")
                for item in markets[mid]:
                    hasher.update(item["code"].encode("utf-8"))
                    hasher.update(b",")

        indices = {
            row["market_id"]: {
                "symbol": row["symbol"],
                "nameZh": row["name_zh"],
                "nameEn": row["name_en"],
                "value": round(float(row["value"]), 2),
                "pct": round(float(row["pct"]), 2),
                "updatedAt": row["updated_at"],
            }
            for row in index_rows
        }

        return {
            "source": source,
            "asOf": latest_updated or as_of_fallback,
            "rosterHash": hasher.hexdigest()[:16],
            "populatedMarkets": len(markets),
            "totalMarkets": len(market_order),
            "staleMarkets": stale_markets,
            "openMarkets": open_markets,
            "marketMeta": market_meta,
            "indices": indices,
            "markets": markets,
        }
