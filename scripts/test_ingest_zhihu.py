from __future__ import annotations

import argparse
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ingest_zhihu import (
    Collector,
    SearchSpec,
    canonical_url,
    load_rejected_urls,
    normalize,
    save_validated,
)

NOW = "2026-12-05T16:00:00+08:00"
GLOBAL_SPEC = SearchSpec(
    "United States toy safety requirements",
    "global",
    "US",
    "toy-blocks",
    "美国",
    "塑料积木玩具",
)
ZHIHU_SPEC = SearchSpec(
    "外贸新手 怎么开始",
    "zhihu",
    "DE",
    "pet-leash",
    "德国",
    "宠物牵引绳",
)


def item(**changes):
    value = {
        "Title": "A real source title",
        "ContentText": "A real source excerpt that is long enough to retain as evidence.",
        "Url": "https://www.cpsc.gov/example?utm_source=test",
        "CreateTime": "2026-12-01T10:00:00+08:00",
    }
    value.update(changes)
    return value


class IngestTests(unittest.TestCase):
    def test_canonical_url_removes_tracking_and_fragment(self):
        self.assertEqual(
            canonical_url("https://example.com/path?utm_source=x&id=7#part"),
            "https://example.com/path?id=7",
        )

    def test_official_global_result_is_grade_a(self):
        row = normalize(item(), GLOBAL_SPEC, NOW)
        self.assertIsNotNone(row)
        self.assertEqual(row["grade"], "A")
        self.assertEqual(row["source"], "www.cpsc.gov")
        self.assertEqual(row["url"], "https://www.cpsc.gov/example")

    def test_global_zhihu_result_is_rejected(self):
        result = item(
            Url="https://www.zhihu.com/question/123",
            ContentText="This Zhihu excerpt came from global search and must not be mislabeled.",
        )
        self.assertIsNone(normalize(result, GLOBAL_SPEC, NOW))

    def test_zhihu_external_result_is_rejected(self):
        result = item(ContentText="This external result must not be labeled as Zhihu community evidence.")
        self.assertIsNone(normalize(result, ZHIHU_SPEC, NOW))

    def test_missing_date_is_rejected(self):
        result = item(CreateTime="")
        self.assertIsNone(normalize(result, GLOBAL_SPEC, NOW))

    def test_replay_preserves_rows_and_never_calls_search(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            output = root / "knowledge.json"
            existing = normalize(
                item(
                    Title="Existing Zhihu evidence",
                    Url="https://www.zhihu.com/question/existing",
                ),
                ZHIHU_SPEC,
                NOW,
            )
            existing["id"] = "zh-0001"
            output.write_text(json.dumps([existing]), encoding="utf-8")
            cached_at = "2026-12-05T15:42:59+08:00"
            payload = {
                "Code": 0,
                "Data": {
                    "Items": [
                        item(
                            Title="Duplicate with tracking",
                            Url="https://www.zhihu.com/question/existing?utm_source=cache",
                        ),
                        item(
                            Title="Previously rejected broken link",
                            Url="https://www.zhihu.com/question/broken",
                        ),
                        item(
                            Title="New cached Zhihu evidence",
                            Url="https://www.zhihu.com/question/new?utm_source=cache",
                        ),
                        item(
                            Title="Missing dates stay rejected",
                            Url="https://www.zhihu.com/question/no-date",
                            CreateTime="",
                        ),
                    ]
                },
            }
            (root / "001.json").write_text(json.dumps(payload), encoding="utf-8")
            (root / "manifest.jsonl").write_text(
                json.dumps(
                    {
                        "file": "001.json",
                        "query": ZHIHU_SPEC.query,
                        "source": ZHIHU_SPEC.source,
                        "host": "",
                        "fetchedAt": cached_at,
                    }
                )
                + "\n",
                encoding="utf-8",
            )
            rejected = root / "rejected"
            rejected.mkdir()
            (rejected / "broken.json").write_text(
                json.dumps([{"url": "https://www.zhihu.com/question/broken"}]),
                encoding="utf-8",
            )
            args = argparse.Namespace(output=output, limit=20)
            collector = Collector(args, root, load_rejected_urls(rejected))
            collector.load_existing()
            with patch.object(collector, "run_search", side_effect=AssertionError("network used")):
                accepted = collector.replay(root, [ZHIHU_SPEC])

            self.assertEqual(accepted, 1)
            self.assertEqual([row["id"] for row in collector.rows], ["zh-0001", "zh-0002"])
            self.assertEqual(collector.rows[1]["fetchedAt"], cached_at)
            self.assertEqual(collector.rows[1]["url"], "https://www.zhihu.com/question/new")
            self.assertEqual(collector.replay_stats["duplicate"], 1)
            self.assertEqual(collector.replay_stats["rejected_link"], 1)
            self.assertEqual(collector.replay_stats["invalid"], 1)

    def test_replay_reports_unmapped_manifest_queries(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "manifest.jsonl").write_text(
                json.dumps({"file": "missing.json", "query": "unknown", "source": "zhihu"})
                + "\n",
                encoding="utf-8",
            )
            args = argparse.Namespace(output=root / "new.json", limit=20)
            collector = Collector(args, root)
            self.assertEqual(collector.replay(root, [ZHIHU_SPEC]), 0)
            self.assertEqual(collector.replay_stats["unmapped"], 1)
            self.assertIn("unknown", collector.failures[0])

    def test_validation_failure_does_not_replace_formal_files(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            output = root / "knowledge.json"
            report = root / "knowledge_report.md"
            output.write_text("original", encoding="utf-8")
            invalid = normalize(item(), GLOBAL_SPEC, NOW)
            errors = save_validated([invalid, invalid], output, report, [])
            self.assertTrue(errors)
            self.assertEqual(output.read_text(encoding="utf-8"), "original")
            self.assertFalse(report.exists())


if __name__ == "__main__":
    unittest.main()
