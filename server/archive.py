"""Private, bounded history of observed quotes, separate from the serving database."""
from __future__ import annotations

import json
import shutil
import sqlite3
import time
import threading
import zlib
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from publish import encode

DAY = 86400
RESERVE = 2 * 1024**3
MAX_BYTES = 1024**3
FIELDS = ("code", "currency", "price", "pct", "turnover", "marketCap", "marketCapUsd")


def utc(stamp: str) -> str:
    dt = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("A timezone is required")
    return dt.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def capture(path: Path, snapshot: dict, now: float | None = None) -> int:
    """Save each successful market sample once. Only a confirmed session gets a date."""
    if shutil.disk_usage(path.parent).free < RESERVE:
        raise OSError("Less than 2 GiB free, skipping quote archive")
    now = time.time() if now is None else now
    cutoff = utc(datetime.fromtimestamp(now - 90 * DAY, timezone.utc).isoformat())
    with closing(sqlite3.connect(path, timeout=1)) as db, db:
        page_size = db.execute("PRAGMA page_size").fetchone()[0]
        db.execute(f"PRAGMA max_page_count={MAX_BYTES // page_size}")
        db.execute("""CREATE TABLE IF NOT EXISTS samples (
            market TEXT NOT NULL, captured TEXT NOT NULL, session TEXT,
            source TEXT, count INTEGER NOT NULL, payload BLOB NOT NULL,
            PRIMARY KEY (market, captured))""")
        db.execute("CREATE INDEX IF NOT EXISTS by_time ON samples(captured)")
        # Keep the most recent sample per known session. Unknown calendars use
        # a UTC sampling day for retention only, never as an exchange date.
        db.execute("""DELETE FROM samples WHERE unixepoch(captured) < ? OR
            (unixepoch(captured) < ? AND rowid NOT IN (
                SELECT max(rowid) FROM samples
                GROUP BY market, coalesce(session, substr(captured, 1, 10))))""",
                   (now - 90 * DAY, now - 7 * DAY))
        latest = dict(db.execute("SELECT market, max(captured) FROM samples GROUP BY market"))
        added = 0
        for market, quotes in snapshot["markets"].items():
            meta = snapshot["marketMeta"][market]
            stamp = meta.get("lastUpdated")
            if not stamp or meta.get("lastError"):
                continue
            stamp = utc(stamp)
            if stamp <= latest.get(market, "") or stamp < cutoff:
                continue
            rows = [[q.get(k) for k in FIELDS] for q in quotes
                    if not q.get("retainedAt") and not q.get("missing")]
            if not rows:
                continue
            session = meta.get("sessionDate")
            opened = meta.get("sessionOpen")
            if meta.get("calendarUnknown") or not opened or stamp < utc(opened):
                session = None
            payload = zlib.compress(encode({"fields": FIELDS, "rows": rows}), level=3)
            # A holiday probe with unchanged quotes adds no new information.
            last = db.execute("""SELECT session, payload FROM samples
                WHERE market=? ORDER BY captured DESC LIMIT 1""", (market,)).fetchone()
            if last == (session, payload):
                continue
            db.execute("INSERT INTO samples VALUES (?, ?, ?, ?, ?, ?)",
                       (market, stamp, session, meta.get("source"), len(rows), payload))
            added += 1
        # Reserve headroom for the next batch. SQLite reuses the freed pages.
        def used():
            pages = db.execute("PRAGMA page_count").fetchone()[0]
            free = db.execute("PRAGMA freelist_count").fetchone()[0]
            return (pages - free) * page_size

        while used() > MAX_BYTES * 0.95:
            removed = db.execute("""DELETE FROM samples WHERE rowid IN
                (SELECT rowid FROM samples ORDER BY captured LIMIT 100)""")
            if not removed.rowcount:
                break
        return added


def replay(path: Path, market: str, at: str) -> dict | None:
    """Read the latest observation at or before a UTC ISO timestamp."""
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        item = _sample(db, market, utc(at))
    if not item:
        return None
    fields, rows = item.pop("fields"), item.pop("rows")
    return {**item, "quotes": [dict(zip(fields, row)) for row in rows]}


def _sample(db, market, at):
    result = db.execute("""SELECT captured, session, source, payload FROM samples
        WHERE market = ? AND captured <= ? ORDER BY captured DESC LIMIT 1""",
                        (market, at)).fetchone()
    if not result:
        return None
    stamp, session, source, payload = result
    return {"market": market, "captured": stamp, "session": session, "source": source,
            **json.loads(zlib.decompress(payload))}


_slots = threading.BoundedSemaphore(3)


def replay_request(path, allowed, query):
    """Return the small time index, or only the requested markets at a real observation."""
    if query:
        if set(query) != {"at", "markets"} or any(len(v) != 1 for v in query.values()):
            return 400, {}
        at = query["at"][0]
        markets = query["markets"][0].split(",")
        if (len(markets) > len(allowed) or len(markets) != len(set(markets))
                or not set(markets).issubset(allowed)):
            return 400, {}
        try:
            if len(at) != 24 or at != utc(at):
                return 400, {}
        except (ValueError, OverflowError):
            return 400, {}
    if not path.exists():
        return (404, {}) if query else (200, {"events": []})
    if not _slots.acquire(False):
        return 503, {}
    try:
        with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=2)) as db:
            db.execute("BEGIN")
            if not query:
                rows = db.execute("SELECT captured, market FROM samples ORDER BY captured")
                return 200, {"events": [(t, m) for t, m in rows if m in allowed]}
            if not db.execute("SELECT 1 FROM samples WHERE captured=? LIMIT 1", (at,)).fetchone():
                return 404, {}
            samples = [_sample(db, mid, at) for mid in markets]
            if None in samples:
                return 404, {}
            return 200, {"samples": samples}
    except (sqlite3.Error, ValueError, zlib.error, OSError) as exc:
        print(f"[replay] {type(exc).__name__}", flush=True)
        return 503, {}
    finally:
        _slots.release()
