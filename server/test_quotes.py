"""Offline regression tests for the HTTP scheduler and Pages export."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

# Importing the relay initializes its store. Never touch the developer's database.
with tempfile.TemporaryDirectory() as folder, patch.dict(
    os.environ, QUOTE_DB_PATH=str(Path(folder) / "init.db")
):
    import quotes


class QuoteTests(unittest.TestCase):
    def setUp(self):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.output = folder / "snapshot.json"
        self.store = quotes.QuoteStore(folder / "test.db")
        self.enterContext(patch.multiple(
            quotes, store=self.store, snapshot=None, last_error=None, last_attempt=None,
            MARKET_ORDER=["US", "VN", "JP"], open_markets=lambda: ["US"],
            last_close_timestamp=lambda mid: None,
            refresh_indices=lambda: 0,
        ))
        self.row = {"code": "TEST", "price": 12, "pct": 1}
        self.store.save_market_quotes("US", "major", [self.row], "yfinance", "2025-01-01T00:00:00Z")

    def test_break_and_holiday_session_context(self):
        from datetime import datetime

        at = lambda text: quotes.session_info("CN", datetime.fromisoformat(text))
        holiday = at("2027-01-01T04:12:00Z")
        self.assertEqual(holiday["sessionDate"], "2026-12-31")
        self.assertEqual(holiday["sessionClose"], "2026-12-31T07:00:00+00:00")
        self.assertEqual(at("2027-01-04T05:10:00Z")["tradingSince"], "2027-01-04T05:00:00+00:00")
        self.assertEqual(holiday["nextOpen"], "2027-01-04T01:30:00+00:00")
        self.assertEqual(at("2027-01-04T04:00:00Z")["nextOpen"], "2027-01-04T05:00:00+00:00")

    def test_cn_details_and_industry_preservation(self):
        import cn_companies as cn
        import profiles

        self.assertEqual(cn.security("920001"), "920001.BJ")
        self.assertEqual(cn.security("301698"), "301698.SZ")
        self.assertIsNone(cn.security("bad"))
        company = {"SECUCODE": "600519.SH", "ORG_NAME": "Company", "EM2016": "Food-Wine",
                   "ORG_WEB": "javascript:bad"}
        with patch.object(cn, "query", return_value={"data": [company]}) as fetch:
            self.assertIsNone(cn.profile("301698"))
            for _ in range(2):
                status, profile = profiles.company_profile(self.store, "CN", "600519")
                self.assertEqual((status, profile["industry"], profile["website"]), (200, "Wine", ""))
            self.assertEqual(fetch.call_count, 2)
        row = {**self.row, "code": "600519", "sector": "Wine"}
        self.store.save_market_quotes("CN", "major", [row], "AKShare", quotes.now_iso())
        self.store.save_market_quotes("CN", "major", [{**row, "sector": "Consumer"}], "yfinance", quotes.now_iso())
        data = self.store.load_snapshot(["CN"], [], "test", quotes.now_iso())
        self.assertEqual(data["markets"]["CN"][0]["sector"], "Wine")

    def test_completed_daily_closes(self):
        import pandas as pd
        import price_history

        index = pd.date_range("2025-01-01", periods=5, tz="Asia/Hong_Kong")
        series = pd.Series([1234, float("nan"), 0, float("inf"), 4500], index=index)
        end = index[-1] + pd.Timedelta(hours=16)
        for now, expected in [(end.timestamp()-1, [("2025-01-01", 12.34)]),
                              (end.timestamp()+1, [("2025-01-01", 12.34), ("2025-01-05", 45)])]:
            self.assertEqual(price_history.completed_closes(series, end, now, 0.01), expected)
        self.assertEqual(price_history.completed_closes(series, None, end.timestamp(), 1),
                         [("2025-01-01", 1234)])

    def test_single_close_for_new_listing(self):
        import pandas as pd
        import price_history

        with patch.object(price_history.yf, "Ticker") as ticker:
            ticker.return_value.history.return_value = pd.DataFrame(
                {"Close": [13.5]}, index=pd.date_range("2025-01-06", periods=1, tz="Asia/Shanghai"))
            ticker.return_value.history_metadata = {"currency": "CNY", "symbol": "301698.SZ"}
            data = price_history.fetch_history("301698.SZ", "CNY", {})
            self.assertEqual(data["points"], [("2025-01-06", 13.5)])

    def test_history_cache_and_stale_fallback(self):
        import price_history

        data = {"points": [["2025-01-01", 10], ["2025-01-02", 11]], "currency": "USD"}
        args = (self.store, "US", "TEST", "USD", quotes.SUBUNIT_CURRENCY)
        with patch.object(price_history, "fetch_history", return_value=data) as fetch:
            for _ in range(2):
                self.assertEqual(price_history.daily_history(*args), (200, data))
            fetch.assert_called_once()
            self.assertNotIn("points", str(quotes.reload_snapshot()))
            fetch.return_value = None
            with patch.object(price_history.time, "time", return_value=price_history.time.time()+price_history.TTL+1):
                self.assertEqual(price_history.daily_history(*args), (200, {**data, "stale": True}))
                self.assertEqual(fetch.call_count, 2)
                self.assertEqual(price_history.daily_history(self.store, "US", "NEW", "USD", {}),
                                 (503, {}))

    def test_post_close_bypasses_intraday_cache_and_limits_retries(self):
        import price_history

        old = {"points": [["2025-01-02", 11]], "currency": "USD"}
        new = {**old, "points": old["points"] + [["2025-01-03", 12]]}
        args = (self.store, "US", "TEST", "USD", {}, 10000, "2025-01-03")
        with patch.object(price_history, "fetch_history", side_effect=[old, old, new]) as fetch, \
                patch.object(price_history.time, "time") as now:
            now.return_value = 9900
            self.assertEqual(price_history.daily_history(*args), (200, old))
            now.return_value = 10119
            self.assertEqual(price_history.daily_history(*args), (200, old))
            now.return_value = 10120
            self.assertTrue(price_history.daily_history(*args)[1]["stale"])
            now.return_value = 10200
            self.assertTrue(price_history.daily_history(*args)[1]["stale"])
            self.assertEqual(fetch.call_count, 2)
            now.return_value = 10421
            self.assertEqual(price_history.daily_history(*args), (200, new))

    def test_company_cache(self):
        import profiles
        self.assertEqual(profiles.yahoo_symbol("CN", "300750"), "300750.SZ")
        self.assertEqual(profiles.yahoo_symbol("CN", "600519"), "600519.SS")
        with patch.object(profiles, "fetch_profile", return_value={"name": "Test"}) as fetch:
            for _ in range(2):
                self.assertEqual(profiles.company_profile(self.store, "US", "TEST"), (200, {"name": "Test"}))
            fetch.assert_called_once_with("TEST")
            fetch.return_value = None
            with patch.object(profiles.time, "time", return_value=profiles.time.time() + profiles.TTL + 1):
                self.assertEqual(profiles.company_profile(self.store, "US", "TEST"),
                                 (200, {"name": "Test", "stale": True}))
                self.assertEqual(fetch.call_count, 2)

    def test_shanghai_2027_sessions(self):
        from datetime import datetime

        for stamp, expected in [
            ("2027-01-01T02:00:00Z", False),
            ("2027-01-04T02:00:00Z", True),
            ("2027-01-04T04:00:00Z", False),
            ("2027-01-04T06:00:00Z", True),
            ("2027-02-08T06:00:00Z", False),
            ("2027-02-15T06:00:00Z", True),
            ("2027-10-07T06:00:00Z", False),
            ("2027-10-08T06:00:00Z", True),
        ]:
            with patch.object(quotes, "datetime") as clock:
                clock.now.return_value = datetime.fromisoformat(stamp)
                self.assertEqual(quotes.market_open("CN"), expected, stamp)
        self.assertFalse(quotes.calendar_unknown("CN", datetime.fromisoformat("2027-01-04T02:00:00Z")))

    def test_missing_calendar_still_schedules_probes(self):
        now = quotes.parse_iso("2027-01-04T03:00:00Z")
        meta = {"VN": {"count": 1, "lastUpdated": "2027-01-04T02:25:00Z", "lastAttempt": None}}
        with patch.object(quotes, "MARKET_ORDER", ["VN"]):
            self.assertEqual(quotes.select_due_markets(meta, set(), now), ([], ["VN"]))

    def test_bootstrap_keeps_due_markets_and_respects_retry_backoff(self):
        def fetch(mid):
            if mid == "VN":
                raise TimeoutError("timeout")
            return [self.row], "yfinance"

        with patch.object(quotes, "fetch_market", side_effect=fetch) as mock:
            snap = quotes.run_export(self.output, bootstrap_all=True)
            self.assertCountEqual([c.args[0] for c in mock.call_args_list], ["US", "VN", "JP"])
            self.assertEqual(snap["populatedMarkets"], 2)
            self.assertEqual(snap["marketMeta"]["VN"]["lastError"], "timeout")
            mock.reset_mock()
            quotes.run_export(self.output, bootstrap_all=True)
            mock.assert_not_called()

    def test_failed_cycle_publishes_stale_state_and_preserves_source(self):
        quotes.reload_snapshot()
        with patch.object(quotes, "fetch_market", side_effect=TimeoutError("timeout")), \
             patch.object(quotes.time, "sleep", side_effect=SystemExit), self.assertRaises(SystemExit):
            quotes.scheduler_loop()
        self.assertEqual(quotes.snapshot["staleMarkets"], ["US"])
        self.assertEqual(quotes.snapshot["marketMeta"]["US"]["source"], "yfinance")
        self.assertEqual(quotes.snapshot["markets"]["US"][0]["price"], 12)
        with patch.object(quotes, "fetch_market", return_value=([self.row], "fresh")):
            quotes.refresh_market("US")
        self.assertEqual(quotes.reload_snapshot()["staleMarkets"], [])
        self.assertIsNone(quotes.last_error)

    def test_idle_cap_and_post_close_priority(self):
        meta = {mid: {"count": 1, "lastUpdated": "2025-01-01T00:00:00Z", "lastAttempt": None}
                for mid in quotes.MARKET_ORDER}
        now = quotes.parse_iso("2025-01-03T00:00:00Z")
        with patch.object(quotes, "last_close_timestamp", side_effect=lambda mid: now - 121 if mid == "JP" else None):
            self.assertEqual(quotes.select_due_markets(meta, set(), now, max_idle=0), (["JP"], []))
            self.assertEqual(quotes.select_due_markets(meta, set(), now, max_idle=1), (["JP"], ["US"]))

    def test_benchmark_indices_persist_in_snapshot(self):
        saved = self.store.save_indices(
            [{"market_id": "CN", "symbol": "000001.SS", "name_zh": "上证指数", "name_en": "SSE Composite", "value": 3583.57, "pct": 0.59}],
            "2026-12-30T07:00:00Z",
        )
        self.assertEqual(saved, 1)
        snap = quotes.reload_snapshot()
        self.assertEqual(snap["indices"]["CN"]["value"], 3583.57)
        self.assertEqual(snap["indices"]["CN"]["pct"], 0.59)


if __name__ == "__main__":
    unittest.main()
