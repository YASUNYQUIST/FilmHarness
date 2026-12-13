import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from filmharness.__main__ import main
from filmharness.review import evaluate, propose, validate

SAMPLE = Path(__file__).resolve().parents[1] / "examples/handoff.json"


class ReviewTest(unittest.TestCase):
    def setUp(self):
        self.p = json.loads(SAMPLE.read_text(encoding="utf-8"))
        validate(self.p)
        self.base, self.good, self.muted = self.p["cuts"]

    def test_cases(self):
        for cut in self.p["cuts"]:
            expected = cut.pop("expected")
            self.assertEqual(evaluate(self.p, cut)["verdict"], expected)
        self.assertIn("缺少必留事件 code", evaluate(self.p, self.muted)["errors"])
        times = {e["event"]: e["timeline"] for e in evaluate(self.p, self.good)["events"]}
        self.assertEqual(times, dict(contact=[84,108], signal=[24,48],
                                     leave=[120,144], code=[36,60]))

    def test_one_frame(self):
        a, b, _ = self.good["clips"]
        for k, issue in [(71, "持有人错误"), (73, "芯片复制")]:
            a["range"][1], b["range"][0], b["start"] = k, k-24, k
            validate(self.p)
            r = evaluate(self.p, self.good)
            self.assertEqual(r["verdict"], "reject")
            self.assertEqual(r["defects"][0]["issue"], issue)
            self.assertEqual(r["defects"][0]["timeline"], [min(72,k), max(72,k)])

    def test_search_without_answers(self):
        self.p["cuts"] = [self.base]
        self.base.pop("expected")
        trial = propose(self.p, self.base, "take2", 24)
        self.assertEqual(trial["clips"][1]["start"], 72)
        self.assertEqual(trial["clips"][2], self.base["clips"][1])
        self.assertEqual(self.base["clips"][0]["range"], [0,144])
        self.p["complete"] = False
        self.assertIsNone(propose(self.p, self.base, "take2", 24))

    def test_partial_or_candidate(self):
        self.p["evidence"][1]["range"][0] = 47
        self.p["evidence"][0]["status"] = "candidate"
        r = evaluate(self.p, self.good)
        self.assertEqual(len(r["pending"]), 2)
        self.assertEqual(r["errors"], [])

    def test_unknown_not_absent(self):
        del self.p["complete"]
        self.assertEqual(evaluate(self.p, self.muted)["verdict"], "review")

    def test_candidate_defect(self):
        self.p["defects"].append(dict(self.p["defects"][0], range=[70,80], status="candidate"))
        r = evaluate(self.p, self.good)
        self.assertTrue(r["pending"])
        self.assertFalse(r["errors"])

    def test_order(self):
        self.p["before"] = [["leave", "signal"]]
        self.assertIn("顺序冲突", evaluate(self.p, self.good)["errors"][0])
        self.p["before"].append(["signal","leave"])
        self.assertRaises(ValueError, validate, self.p)

    def test_bad_tracks_and_ranges(self):
        c = self.good["clips"][1]
        for key, value in [("start",71), ("range",[48,193]), ("start",73),
                           ("asset","voice"), ("range",[-1,71])]:
            with self.subTest(key=key, value=value):
                old = c[key]
                c[key] = value
                self.assertRaises(ValueError, validate, self.p)
                c[key] = old

    def test_cli(self):
        with TemporaryDirectory() as tmp, patch("sys.stdout"), patch("sys.stderr"):
            out = Path(tmp) / "报告"
            argv = ["repair", str(SAMPLE), "--base", "C0", "--asset", "take2",
                    "--offset", "24", "-o", str(out)]
            self.assertEqual(main(argv), 0)
            validate(json.loads((out / "project.json").read_text(encoding="utf-8")))
            self.assertTrue((out / "evaluation_report.md").exists())
            self.assertEqual(main(argv), 2)
