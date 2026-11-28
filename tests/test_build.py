# Pipeline tests with made-up teams and titles (never real ones: see CLAUDE.md).
import os, sys, unittest
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
os.chdir(ROOT)
import build  # noqa: E402

CFG = {"season": 2026, "since": "2026-01-01", "timezone": "Europe/Amsterdam", "events": [
    {"key": "lec", "name": "LEC", "kind": "league", "slugs": ["lec"]},
    {"key": "msi", "name": "MSI", "kind": "international", "slugs": ["msi"], "fedBy": ["lec"]}]}


def ev(mid, start, a, b, state="unstarted", wins=(0, 0), block="Week 1", bo=3):
    res = lambda i: ({"outcome": "win" if wins[i] > wins[1 - i] else "loss", "gameWins": wins[i]} if state == "completed" else None)
    return {"type": "match", "startTime": start, "state": state, "blockName": block,
            "match": {"id": mid, "strategy": {"count": bo}, "teams": [{"code": a, "result": res(0)}, {"code": b, "result": res(1)}]}}


FETCHED = {
    "lec": {"tournaments": [{"id": "tw", "slug": "lec_split_1_2026", "startDate": "2026-01-15", "endDate": "2026-03-01"}],
            "events": [ev("m1", "2026-01-17T16:00:00Z", "AAA", "BBB", "completed", (2, 1)),
                       ev("m2", "2026-01-17T18:00:00Z", "CCC", "DDD", "completed", (0, 2)),
                       ev("m3", "2026-01-18T16:00:00Z", "AAA", "CCC", "completed", (2, 0)),
                       ev("m4", "2026-01-18T18:00:00Z", "BBB", "DDD")]},
    "msi": {"tournaments": [{"id": "tm", "slug": "msi_2026", "startDate": "2026-06-20", "endDate": "2026-07-12"}],
            "events": [ev("x1", "2026-06-21T10:00:00Z", "AAA", "EEE", bo=5, block="Bracket")]},
}


class BuildTest(unittest.TestCase):
    def setUp(self):
        self.ts, self.series = build.build(CFG, FETCHED)
        self.by = {s["id"]: s for s in self.series}

    def test_tournaments_and_names(self):
        names = {t["id"]: t["name"] for t in self.ts}
        self.assertEqual(names, {"tw": "Split 1", "tm": "MSI"})

    def test_feeders(self):
        t = {t["id"]: t for t in self.ts}
        self.assertEqual(t["tm"]["feeders"], ["tw"])
        self.assertEqual(t["tw"]["feeders"], [])

    def test_order_and_days(self):
        self.assertEqual([self.by[i]["order"] for i in ("m1", "m2", "m3", "m4")], [0, 1, 2, 3])
        self.assertEqual(self.by["m2"]["day"], "2026-01-17")
        self.assertEqual(self.by["m2"]["time"], "17:00")   # broadcast day start, Amsterdam time
        self.assertEqual(self.by["m2"]["at"], "19:00")     # the series itself

    def test_results(self):
        self.assertEqual((self.by["m1"]["winner"], self.by["m1"]["score"]), ("AAA", "2-1"))
        self.assertEqual((self.by["m2"]["winner"], self.by["m2"]["score"]), ("DDD", "0-2"))
        self.assertEqual((self.by["m4"]["played"], self.by["m4"]["winner"]), (False, ""))

    def test_matching(self):
        feed = [
            {"id": "v_m1_______", "title": "CAEDREL REACTS TO AAA VS BBB | LEC", "published": "2026-01-17T21:00:00Z"},
            {"id": "v_both_____", "title": "AAA AND CCC SHOWDOWN", "published": "2026-01-18T21:00:00Z"},
            {"id": "v_day______", "title": "LEC WINTER WEEK 1 DAY 2 PART 1", "published": "2026-01-18T22:00:00Z"},
            {"id": "v_tier_____", "title": "AAA BBB TIER LIST", "published": "2026-01-17T22:00:00Z"},
            {"id": "v_msi______", "title": "MSI: AAA VS EEE", "published": "2026-06-21T15:00:00Z"},
        ]
        build.match_videos(self.series, feed, {"players": {}, "names": {}})
        self.assertEqual(self.by["m1"]["videoId"], "v_m1_______")
        self.assertEqual(self.by["m2"]["videoId"], "")          # not named, not between two covered series
        self.assertEqual(self.by["m3"]["videoId"], "v_both_____")
        self.assertEqual(self.by["m4"]["dayVideos"], ["v_day______"])
        self.assertEqual(self.by["x1"]["videoId"], "v_msi______")

    def test_tag_limits_event(self):
        # An LCK-tagged title never lands on an LEC day, even when the teams match.
        feed = [{"id": "v_wrong____", "title": "LCK: AAA VS BBB", "published": "2026-01-17T21:00:00Z"}]
        build.match_videos(self.series, feed, {"players": {}, "names": {}})
        self.assertEqual(self.by["m1"]["videoId"], "")

    def test_player_names_anchor(self):
        feed = [{"id": "v_player___", "title": "ZEPHYRA IS UNREAL", "published": "2026-01-17T21:00:00Z"}]
        build.match_videos(self.series, feed, {"players": {"ZEPHYRA": "CCC"}, "names": {}})
        self.assertEqual(self.by["m2"]["videoId"], "v_player___")


if __name__ == "__main__":
    unittest.main()
