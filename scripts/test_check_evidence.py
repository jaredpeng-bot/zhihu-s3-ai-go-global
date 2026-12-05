from __future__ import annotations

import copy
import socket
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

sys.path.insert(0, str(Path(__file__).resolve().parent))

import check_evidence

VALID_ROW = {
    "id": "web-0001",
    "query": "United States toy safety requirements",
    "title": "Toy safety business guidance",
    "snippet": "This is a sufficiently long source excerpt for evidence validation.",
    "url": "https://www.cpsc.gov/example",
    "source": "www.cpsc.gov",
    "date": "2026-12-01",
    "grade": "A",
    "marketId": "US",
    "categoryId": "toy-blocks",
    "tags": ["外贸", "美国", "塑料积木玩具", "官方"],
    "fetchedAt": "2026-12-05T15:42:29+08:00",
    "sourceType": "global_search",
    "dateSource": "Date",
    "gradeReason": "官方机构域名",
}


def row(**changes):
    result = copy.deepcopy(VALID_ROW)
    result.update(changes)
    return result


class FakeResponse:
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class EvidenceValidationTests(unittest.TestCase):
    def test_valid_row_passes(self):
        self.assertEqual(check_evidence.validate_rows([VALID_ROW]), [])

    def test_missing_date_and_source_fail(self):
        errors = check_evidence.validate_rows([row(date="", source="")])
        self.assertIn("row 1: missing date", errors)
        self.assertIn("row 1: missing source", errors)

    def test_bad_url_fails(self):
        errors = check_evidence.validate_rows([row(url="file:///tmp/evidence")])
        self.assertIn("row 1: invalid url", errors)

    def test_duplicate_id_and_canonical_url_fail(self):
        first = row()
        second = row(url="https://www.cpsc.gov/example?utm_source=newsletter")
        errors = check_evidence.validate_rows([first, second])
        self.assertIn("row 2: duplicate id web-0001", errors)
        self.assertTrue(any("duplicate url" in error for error in errors))

    def test_dates_are_strict_and_fetched_at_needs_timezone(self):
        errors = check_evidence.validate_rows(
            [row(date="2026-12-01T10:00:00", fetchedAt="2026-12-05T15:42:29")]
        )
        self.assertIn("row 1: invalid date; expected YYYY-MM-DD", errors)
        self.assertIn("row 1: fetchedAt must be an ISO datetime with timezone", errors)

    def test_html_snippet_fails(self):
        errors = check_evidence.validate_rows(
            [row(snippet="<p>This excerpt is long enough but contains markup.</p>")]
        )
        self.assertIn("row 1: snippet must not contain HTML tags", errors)

    def test_coverage_thresholds_fail_closed(self):
        errors = check_evidence.validate_rows(
            [VALID_ROW], min_per_market=1, min_per_category=5, require_all_pairs=True
        )
        self.assertTrue(any("market DE" in error for error in errors))
        self.assertTrue(any("category toy-blocks" in error for error in errors))
        self.assertTrue(any("missing market/category pair DE/pet-leash" in error for error in errors))

    def test_source_and_grade_cannot_be_mislabeled(self):
        zhihu_a = row(
            url="https://www.zhihu.com/question/123",
            source="zhihu",
            sourceType="zhihu_search",
            grade="A",
        )
        global_zhihu = row(
            url="https://www.zhihu.com/question/123",
            source="www.zhihu.com",
            sourceType="global_search",
        )
        self.assertTrue(
            any("grade A requires" in error for error in check_evidence.validate_rows([zhihu_a]))
        )
        self.assertTrue(
            any("global search must not use a Zhihu URL" in error for error in check_evidence.validate_rows([global_zhihu]))
        )

    def test_link_404_fails(self):
        error = HTTPError(VALID_ROW["url"], 404, "Not Found", {}, None)
        with patch.object(check_evidence, "urlopen", side_effect=error):
            errors, warnings = check_evidence.check_links([VALID_ROW])
        self.assertTrue(any("404" in item for item in errors))
        self.assertEqual(warnings, [])

    def test_link_403_is_access_restricted_warning(self):
        error = HTTPError(VALID_ROW["url"], 403, "Forbidden", {}, None)
        with patch.object(check_evidence, "urlopen", side_effect=error):
            errors, warnings = check_evidence.check_links([VALID_ROW])
        self.assertEqual(errors, [])
        self.assertTrue(any("403" in item for item in warnings))

    def test_dns_failure_fails(self):
        error = URLError(socket.gaierror(-2, "Name or service not known"))
        with patch.object(check_evidence, "urlopen", side_effect=error):
            errors, warnings = check_evidence.check_links([VALID_ROW])
        self.assertTrue(any("DNS" in item for item in errors))
        self.assertEqual(warnings, [])

    def test_head_405_retries_with_get(self):
        error = HTTPError(VALID_ROW["url"], 405, "Method Not Allowed", {}, None)
        with patch.object(
            check_evidence, "urlopen", side_effect=[error, FakeResponse()]
        ) as mocked:
            errors, warnings = check_evidence.check_links([VALID_ROW])
        self.assertEqual(errors, [])
        self.assertEqual(warnings, [])
        self.assertEqual(
            [call.args[0].get_method() for call in mocked.call_args_list], ["HEAD", "GET"]
        )


if __name__ == "__main__":
    unittest.main()
