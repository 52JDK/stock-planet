import json
import os
import tempfile
import unittest
from pathlib import Path

from db import QuoteStore
from publish import heartbeat, publish


class PublishTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.store = QuoteStore(self.dir / "test.db")
        self.rows = [{"code": "000001", "name": "平安银行", "price": 20, "pct": 1},
                     {"code": "000002", "name": "万科A", "price": 5, "pct": 0}]
        self.first = "2026-12-31T01:30:00Z"
        self.next = "2026-12-31T01:35:00Z"
        self.store.save_market_quotes("CN", "major", self.rows, "AKShare", self.first)

    def data(self):
        return self.store.load_snapshot(["CN", "US"], ["CN"], "test", self.first)

    def test_partial_keeps_original_timestamp_and_chinese_name_until_recovered(self):
        fresh = dict(self.rows[0], name="Ping An", price=23)
        self.store.save_market_quotes("CN", "major", [fresh, fresh], "yfinance", self.next)
        data = self.data()
        self.assertEqual(data["marketMeta"]["CN"]["retained"], 1)
        self.assertEqual(data["staleMarkets"], ["CN"])
        self.assertEqual(self.store.get_market_meta()["CN"]["count"], 2)
        updated, retained = data["markets"]["CN"]
        self.assertEqual((updated["price"], updated["name"]), (23, "平安银行"))
        self.assertNotIn("retainedAt", updated)
        self.assertEqual(retained["retainedAt"], self.first)
        self.store.save_market_quotes("CN", "major", self.rows, "AKShare", self.next)
        self.assertEqual(self.data()["staleMarkets"], [])
        self.assertEqual(self.data()["marketMeta"]["CN"]["retained"], 0)

    def test_truncated_primary_batch_and_empty_response(self):
        self.store.save_market_quotes("CN", "major", self.rows[:1], "AKShare", self.next)
        self.store.save_market_quotes("CN", "major", [], "AKShare", self.next)
        self.assertEqual(len(self.data()["markets"]["CN"]), 2)

    def test_heartbeat_never_advances_quote_time_or_revision(self):
        publish(self.dir, self.data())
        full = self.dir / "snapshot.json"
        old = json.loads(full.read_bytes())
        os.utime(full, (1, 1))
        heartbeat(self.dir, self.next)
        publish(self.dir, self.data())
        manifest = json.loads((self.dir / "manifest.json").read_bytes())
        self.assertEqual(full.stat().st_mtime, 1)
        self.assertEqual(manifest["heartbeatAt"], self.next)
        for key in ("asOf", "revision", "versions"):
            self.assertEqual(manifest[key], old[key])

    def test_chunks_reused_and_manifest_matches_snapshot(self):
        publish(self.dir, self.data())
        manifest = self.dir / "manifest.json"
        old = json.loads(manifest.read_bytes())
        chunk = self.dir / "markets" / f"CN-{old['versions']['CN']}.json"
        os.utime(chunk, (1, 1))
        self.store.record_error("US", "major", self.next, "private detail")
        publish(self.dir, self.data())
        self.assertNotIn("private detail", manifest.read_text(encoding="utf8"))
        self.store.save_market_quotes("US", "major", self.rows, "test", self.next)
        publish(self.dir, self.data())
        revised = json.loads(manifest.read_bytes())
        self.assertNotIn("markets", revised)
        self.assertNotEqual(old["revision"], revised["revision"])
        self.assertEqual(chunk.stat().st_mtime, 1)
        combined = json.loads((self.dir / "snapshot.json").read_bytes())
        self.assertEqual(revised["revision"], combined["revision"])
        for key, version in revised["versions"].items():
            path = self.dir / "markets" / f"{key}-{version}.json"
            self.assertEqual(json.loads(path.read_bytes()), combined["markets"][key])
