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

    def test_replay_endpoint_is_read_only_and_never_looks_ahead(self):
        def request(**params):
            return archive.replay_request(self.path, ["CN", "HK"], params)

        self.assertEqual(request(), (200, {"events": []}))
        self.assertFalse(self.path.exists())
        archive.capture(self.path, self.snap, self.now)
        first = archive.utc(self.start)
        self.meta["lastUpdated"] = "2027-01-04T01:33:00Z"
        self.row["price"] = 15
        self.snap["markets"]["HK"] = [self.row]
        self.snap["marketMeta"]["HK"] = self.meta
        archive.capture(self.path, self.snap, self.now + 180)
        events = request()[1]["events"]
        self.assertEqual(len(events), 3)
        self.assertEqual(events[0], (first, "CN"))
        self.assertEqual(request(at=[first], markets=["HK"])[0], 404)
        sample = request(at=[first], markets=["CN"])[1]["samples"][0]
        self.assertEqual(sample["rows"][0][sample["fields"].index("price")], 11.4)
        result = request(at=[events[-1][0]], markets=["CN,HK"])[1]["samples"]
        self.assertEqual([sample["market"] for sample in result], ["CN", "HK"])
        for ids in ("CN,CN", "other", "", "CN,HK,CN"):
            self.assertEqual(request(at=[first], markets=[ids])[0], 400)
        self.assertEqual(request(at=["bad"], markets=["CN"])[0], 400)
        self.assertEqual(request(at=[first, first], markets=["CN"])[0], 400)
        self.assertEqual(request(at=["2027-01-04T01:31:00.000Z"], markets=["CN"])[0], 404)

    def test_failures_and_unverified_dates(self):
        self.meta["lastError"] = "offline"
        self.assertEqual(archive.capture(self.path, self.snap, self.now), 0)
        self.meta.update(lastError=None, sessionOpen="2027-01-05T01:30:00Z")
        self.assertEqual(archive.capture(self.path, self.snap, self.now), 1)
        self.assertIsNone(archive.replay(self.path, "CN", self.start)["session"])
        with patch.object(archive, "RESERVE", 10**20), self.assertRaises(OSError):
            archive.capture(self.path, self.snap, self.now)
