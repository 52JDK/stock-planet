from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import archive


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.path = Path(self.enterContext(TemporaryDirectory())) / "samples.db"
        self.enterContext(patch.object(archive, "RESERVE", 0))
        self.start = "2027-01-04T01:30:00Z"
        self.now = datetime.fromisoformat(self.start).timestamp()
        self.meta = {"lastUpdated": self.start, "sessionOpen": self.start, "sessionDate": "2027-01-04"}
        self.row = {"code": "000001", "price": 11.4, "currency": "CNY", "turnover": 0.001}
        self.snap = {"marketMeta": {"CN": self.meta}, "markets": {"CN": [
            self.row, {"code": "OLD", "retainedAt": self.start}, {"code": "NA", "missing": True}]}}

    def test_replay_and_rotation(self):
        self.assertEqual(archive.capture(self.path, self.snap, self.now), 1)
        self.assertEqual(archive.capture(self.path, self.snap, self.now), 0)
        self.meta["lastUpdated"] = "2027-01-04T01:33:00Z"
        self.assertEqual(archive.capture(self.path, self.snap, self.now + 180), 0)
        self.row["price"] = 13
        self.assertEqual(archive.capture(self.path, self.snap, self.now + 180), 1)
        first = archive.replay(self.path, "CN", self.start)
        self.assertEqual(first["session"], "2027-01-04")
        self.assertEqual([q["price"] for q in first["quotes"]], [11.4])
        latest = self.meta["lastUpdated"]
        archive.capture(self.path, self.snap, self.now + 8 * archive.DAY)
        self.assertIsNone(archive.replay(self.path, "CN", self.start))
        self.assertEqual(archive.replay(self.path, "CN", latest)["quotes"][0]["price"], 13)
        archive.capture(self.path, self.snap, self.now + 91 * archive.DAY)
        self.assertIsNone(archive.replay(self.path, "CN", latest))

    def test_failures_and_unverified_dates(self):
        self.meta["lastError"] = "offline"
        self.assertEqual(archive.capture(self.path, self.snap, self.now), 0)
        self.meta.update(lastError=None, sessionOpen="2027-01-05T01:30:00Z")
        self.assertEqual(archive.capture(self.path, self.snap, self.now), 1)
        self.assertIsNone(archive.replay(self.path, "CN", self.start)["session"])
        with patch.object(archive, "RESERVE", 10**20), self.assertRaises(OSError):
            archive.capture(self.path, self.snap, self.now)
