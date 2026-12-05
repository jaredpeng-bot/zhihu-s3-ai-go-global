from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ingest_zhihu import SearchSpec, canonical_url, normalize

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


if __name__ == "__main__":
    unittest.main()
