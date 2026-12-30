"""SQLite persistence layer for Stock Planet real market data.

Stores every market's latest real quotes, sector metadata, and refresh timestamps
so restarts serve real persisted data immediately without any mock fallback, and
idle/off-peak refreshes can incrementally expand and maintain all 36 markets.
"""

from __future__ import annotations

from contextlib import contextmanager
import hashlib
import sqlite3
import threading
from pathlib import Path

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

    def _init_schema(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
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
                    rank INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (market_id, code)
                );

                CREATE INDEX IF NOT EXISTS idx_quotes_market_rank
                    ON quotes (market_id, rank, code);
                """
            )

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
            existing_meta: dict[str, tuple[str, float]] = {}
            if preserve_sector:
                for rec in conn.execute(
                    "SELECT code, sector, market_cap FROM quotes WHERE market_id = ?",
                    (market_id,),
                ):
                    if rec["sector"] or rec["market_cap"]:
                        existing_meta[rec["code"]] = (rec["sector"], float(rec["market_cap"] or 0.0))

            prepared = []
            seen: set[str] = set()
            for rank, row in enumerate(rows):
                code = str(row["code"]).strip()
                if not code or code in seen:
                    continue
                seen.add(code)
                prev_sector, prev_cap = existing_meta.get(code, ("", 0.0))
                sector = str(row.get("sector") or "").strip() or prev_sector
                market_cap = float(row.get("market_cap") or 0.0) or prev_cap
                prepared.append(
                    (
                        market_id,
                        code,
                        str(row.get("name") or code).strip(),
                        float(row["price"]),
                        float(row["pct"]),
                        float(row.get("turnover") or 0.0),
                        market_cap,
                        str(row.get("currency") or "USD"),
                        sector,
                        rank,
                        updated_at,
                    )
                )

            if not prepared:
                return 0

            conn.execute("DELETE FROM quotes WHERE market_id = ?", (market_id,))
            conn.executemany(
                """
                INSERT INTO quotes (
                    market_id, code, name, price, pct, turnover,
                    market_cap, currency, sector, rank, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                (market_id, tier, source, updated_at, updated_at, len(prepared)),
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
            quote_rows = conn.execute(
                """
                SELECT market_id, code, name, price, pct, turnover, market_cap, currency, sector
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
            grouped[mid].append(
                {
                    "code": row["code"],
                    "name": row["name"],
                    "price": row["price"],
                    "pct": row["pct"],
                    "turnover": row["turnover"],
                    "marketCap": row["market_cap"],
                    "currency": row["currency"],
                    "sector": row["sector"],
                }
            )

        # Remove markets that have not been populated yet from `markets` map,
        # while reporting full per-market status in `marketMeta`.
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
            if meta and meta["last_error"] and count > 0:
                stale_markets.append(mid)
            market_meta[mid] = {
                "tier": meta["tier"] if meta else "regional",
                "count": count,
                "lastUpdated": meta["last_updated"] if meta else None,
                "lastError": meta["last_error"] if meta else None,
            }
            if count:
                hasher.update(mid.encode("utf-8"))
                hasher.update(b":")
                hasher.update(str(count).encode("utf-8"))
                hasher.update(b";")
                for item in markets[mid]:
                    hasher.update(item["code"].encode("utf-8"))
                    hasher.update(b",")

        return {
            "source": source,
            "asOf": latest_updated or as_of_fallback,
            "rosterHash": hasher.hexdigest()[:16],
            "populatedMarkets": len(markets),
            "totalMarkets": len(market_order),
            "staleMarkets": stale_markets,
            "openMarkets": open_markets,
            "marketMeta": market_meta,
            "markets": markets,
        }
