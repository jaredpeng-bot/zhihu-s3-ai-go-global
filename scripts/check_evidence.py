"""Validate data/knowledge.json before submission.

Structural errors, duplicate evidence, missing provenance, broken links and DNS
failures return exit code 1. Access restrictions and transient server failures
are warnings because they do not prove that a source link is broken.
"""

from __future__ import annotations

import argparse
import json
import re
import socket
import ssl
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from ingest_zhihu import (
    CATEGORIES,
    MARKETS,
    OFFICIAL_DOMAINS,
    canonical_url,
    host_matches,
)

GRADES = {"A", "B", "C"}
REQUIRED = (
    "id",
    "query",
    "title",
    "snippet",
    "url",
    "source",
    "date",
    "grade",
    "marketId",
    "categoryId",
    "tags",
    "fetchedAt",
)
SOURCE_TYPES = {"zhihu_search", "global_search"}
HTML_TAG = re.compile(r"</?[A-Za-z][^>]*>")
ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
USER_AGENT = "zhihu-s3-evidence-link-check/1.0"


def missing(value: Any) -> bool:
    return value is None or value == [] or (isinstance(value, str) and not value.strip())


def valid_iso_datetime(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    try:
        parsed = datetime.fromisoformat(value)
        return parsed.tzinfo is not None and parsed.utcoffset() is not None
    except ValueError:
        return False


def validate_rows(
    rows: list[Any],
    min_items: int = 0,
    min_per_market: int = 0,
    min_per_category: int = 0,
    require_all_pairs: bool = False,
) -> list[str]:
    errors: list[str] = []
    ids: set[str] = set()
    urls: dict[str, int] = {}

    for index, row in enumerate(rows, start=1):
        if not isinstance(row, dict):
            errors.append(f"row {index}: not an object")
            continue
        for key in REQUIRED:
            if key not in row or missing(row[key]):
                errors.append(f"row {index}: missing {key}")

        rid = row.get("id")
        if not missing(rid):
            rid = str(rid)
            if rid in ids:
                errors.append(f"row {index}: duplicate id {rid}")
            ids.add(rid)

        url = str(row.get("url") or "").strip()
        valid_url = False
        host = ""
        try:
            parsed = urlparse(url)
            host = (parsed.hostname or "").lower().rstrip(".")
            valid_url = parsed.scheme in ("http", "https") and bool(parsed.netloc) and bool(host)
        except ValueError:
            parsed = None
        if not valid_url:
            errors.append(f"row {index}: invalid url")
        else:
            canonical = canonical_url(url)
            if canonical in urls:
                errors.append(f"row {index}: duplicate url (also row {urls[canonical]})")
            else:
                urls[canonical] = index
            if canonical != url:
                errors.append(f"row {index}: url must be canonical; remove fragments/tracking parameters")

        date_value = row.get("date")
        if not missing(date_value):
            if not isinstance(date_value, str) or not ISO_DATE.fullmatch(date_value):
                errors.append(f"row {index}: invalid date; expected YYYY-MM-DD")
            else:
                try:
                    date.fromisoformat(date_value)
                except ValueError:
                    errors.append(f"row {index}: invalid date; expected YYYY-MM-DD")
        if not missing(row.get("fetchedAt")) and not valid_iso_datetime(row.get("fetchedAt")):
            errors.append(f"row {index}: fetchedAt must be an ISO datetime with timezone")

        grade = row.get("grade")
        if grade not in GRADES:
            errors.append(f"row {index}: grade must be A/B/C")
        snippet = str(row.get("snippet") or "")
        if not (20 <= len(snippet) <= 500):
            errors.append(f"row {index}: snippet length must be 20-500")
        if HTML_TAG.search(snippet):
            errors.append(f"row {index}: snippet must not contain HTML tags")
        tags = row.get("tags")
        if not isinstance(tags, list) or any(not isinstance(tag, str) or not tag.strip() for tag in tags):
            errors.append(f"row {index}: tags must be a list of non-empty strings")

        market_id = row.get("marketId")
        if market_id not in {market[0] for market in MARKETS}:
            errors.append(f"row {index}: unknown marketId {market_id!r}")
        category_id = row.get("categoryId")
        if category_id not in {category[0] for category in CATEGORIES}:
            errors.append(f"row {index}: unknown categoryId {category_id!r}")

        source = str(row.get("source") or "").strip().lower().rstrip(".")
        source_type = row.get("sourceType")
        is_zhihu_host = bool(host) and host_matches(host, "zhihu.com")
        if source_type not in SOURCE_TYPES:
            errors.append(f"row {index}: sourceType must be zhihu_search/global_search")
        elif valid_url and source_type == "zhihu_search":
            if source != "zhihu" or not is_zhihu_host:
                errors.append(f"row {index}: Zhihu search requires source=zhihu and a zhihu.com URL")
        elif valid_url and source_type == "global_search":
            if is_zhihu_host:
                errors.append(f"row {index}: global search must not use a Zhihu URL")
            if source != host:
                errors.append(f"row {index}: global search source must equal the URL hostname")

        if grade == "A" and (
            not valid_url or not any(host_matches(host, domain) for domain in OFFICIAL_DOMAINS)
        ):
            errors.append(f"row {index}: grade A requires an approved official institution domain")
        if grade == "B":
            votes = row.get("voteUpCount")
            if source_type != "zhihu_search" or missing(row.get("author")):
                errors.append(f"row {index}: grade B requires a verifiable Zhihu author")
            if isinstance(votes, bool) or not isinstance(votes, int) or votes < 50:
                errors.append(f"row {index}: grade B requires voteUpCount >= 50")
        if "voteUpCount" in row:
            votes = row.get("voteUpCount")
            if isinstance(votes, bool) or not isinstance(votes, int) or votes < 0:
                errors.append(f"row {index}: voteUpCount must be a non-negative integer")

    if len(rows) < min_items:
        errors.append(f"only {len(rows)} items; need >= {min_items}")

    market_counts = Counter(
        str(row.get("marketId", "")) for row in rows if isinstance(row, dict)
    )
    category_counts = Counter(
        str(row.get("categoryId", "")) for row in rows if isinstance(row, dict)
    )
    for market, _, _ in MARKETS:
        if market_counts[market] < min_per_market:
            errors.append(
                f"market {market}: {market_counts[market]} items; need >= {min_per_market}"
            )
    for category, _, _ in CATEGORIES:
        if category_counts[category] < min_per_category:
            errors.append(
                f"category {category}: {category_counts[category]} items; need >= {min_per_category}"
            )
    if require_all_pairs:
        pairs = Counter(
            (str(row.get("marketId", "")), str(row.get("categoryId", "")))
            for row in rows
            if isinstance(row, dict)
        )
        for market, _, _ in MARKETS:
            for category, _, _ in CATEGORIES:
                if pairs[(market, category)] == 0:
                    errors.append(f"missing market/category pair {market}/{category}")
    return errors


def coverage_report(rows: list[Any]) -> str:
    counts = Counter(
        (
            str(row.get("marketId", "")),
            str(row.get("categoryId", "")),
            str(row.get("grade", "")),
        )
        for row in rows
        if isinstance(row, dict)
    )
    lines = [
        "COVERAGE: market × category × grade",
        "| Market | Category | A | B | C | Total |",
        "|---|---|---:|---:|---:|---:|",
    ]
    for market, _, _ in MARKETS:
        for category, _, _ in CATEGORIES:
            grades = {grade: counts[(market, category, grade)] for grade in sorted(GRADES)}
            total = sum(grades.values())
            lines.append(
                f"| {market} | {category} | {grades['A']} | {grades['B']} | {grades['C']} | {total} |"
            )
    return "\n".join(lines)


def classify_http(index: int, url: str, status: int) -> tuple[str, str] | None:
    if status < 400:
        return None
    if status in (404, 410):
        return "error", f"row {index}: broken link HTTP {status}: {url}"
    if status in (401, 403, 405, 408, 425, 429, 451):
        return "warning", f"row {index}: link access restricted HTTP {status}: {url}"
    if 400 <= status < 500:
        return "error", f"row {index}: broken link HTTP {status}: {url}"
    return "warning", f"row {index}: link temporarily unavailable HTTP {status}: {url}"


def classify_url_error(index: int, url: str, exc: URLError) -> tuple[str, str]:
    reason = exc.reason
    if isinstance(reason, socket.gaierror):
        return "error", f"row {index}: DNS resolution failed: {url}: {reason}"
    if isinstance(reason, ssl.SSLError):
        return "error", f"row {index}: TLS validation failed: {url}: {reason}"
    if isinstance(reason, (TimeoutError, socket.timeout)):
        return "warning", f"row {index}: link check timed out: {url}"
    return "warning", f"row {index}: link could not be reached: {url}: {reason}"


def check_one_link(index: int, url: str, timeout: float) -> tuple[str, str] | None:
    for method in ("HEAD", "GET"):
        request = Request(
            url,
            method=method,
            headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8"},
        )
        try:
            with urlopen(request, timeout=timeout) as response:
                status = getattr(response, "status", 200) or 200
            return classify_http(index, url, status)
        except HTTPError as exc:
            if exc.code == 405 and method == "HEAD":
                continue
            return classify_http(index, url, exc.code)
        except URLError as exc:
            return classify_url_error(index, url, exc)
        except TimeoutError:
            return "warning", f"row {index}: link check timed out: {url}"
        except socket.gaierror as exc:
            return "error", f"row {index}: DNS resolution failed: {url}: {exc}"
        except ssl.SSLError as exc:
            return "error", f"row {index}: TLS validation failed: {url}: {exc}"
        except OSError as exc:
            return "warning", f"row {index}: link could not be reached: {url}: {exc}"
    return None


def check_links(
    rows: list[dict[str, Any]], timeout: float = 8.0, workers: int = 4
) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    targets = [(index, str(row.get("url", ""))) for index, row in enumerate(rows, start=1)]
    with ThreadPoolExecutor(max_workers=max(1, workers)) as executor:
        futures = [executor.submit(check_one_link, index, url, timeout) for index, url in targets]
        for future in futures:
            result = future.result()
            if not result:
                continue
            severity, message = result
            (errors if severity == "error" else warnings).append(message)
    return errors, warnings


def validate(
    path: Path,
    min_items: int,
    min_per_market: int = 0,
    min_per_category: int = 0,
    require_all_pairs: bool = False,
    check_urls: bool = False,
    link_timeout: float = 8.0,
    link_workers: int = 4,
) -> int:
    if not path.exists():
        print(f"missing: {path}")
        return 1
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError, OSError) as exc:
        print(f"invalid json: {exc}")
        return 1
    if not isinstance(rows, list):
        print("root must be a list")
        return 1

    errors = validate_rows(
        rows,
        min_items=min_items,
        min_per_market=min_per_market,
        min_per_category=min_per_category,
        require_all_pairs=require_all_pairs,
    )
    warnings: list[str] = []
    if check_urls and not errors:
        link_errors, warnings = check_links(rows, timeout=link_timeout, workers=link_workers)
        errors.extend(link_errors)
    elif check_urls:
        warnings.append("link checks skipped until structural/coverage errors are fixed")

    print(coverage_report(rows))
    for warning in warnings:
        print(f"WARNING: {warning}")
    if errors:
        print("\n".join(f"- {error}" for error in errors))
        print(f"FAILED: {len(errors)} error(s), {len(warnings)} warning(s)")
        return 1
    link_status = f"{len(warnings)} link warning(s)" if check_urls else "link checks not run"
    print(f"OK: {len(rows)} items; {link_status}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", default="data/knowledge.json")
    parser.add_argument("--min-items", type=int, default=0)
    parser.add_argument("--min-per-market", type=int, default=0)
    parser.add_argument("--min-per-category", type=int, default=0)
    parser.add_argument("--require-all-pairs", action="store_true")
    parser.add_argument("--check-links", action="store_true", help="Make real HTTP link checks")
    parser.add_argument("--link-timeout", type=float, default=8.0)
    parser.add_argument("--link-workers", type=int, default=4)
    args = parser.parse_args()
    numeric = (args.min_items, args.min_per_market, args.min_per_category)
    if any(value < 0 for value in numeric) or args.link_timeout <= 0 or args.link_workers < 1:
        parser.error("counts/workers must be positive or zero as applicable; timeout must be positive")
    return validate(
        Path(args.input),
        args.min_items,
        min_per_market=args.min_per_market,
        min_per_category=args.min_per_category,
        require_all_pairs=args.require_all_pairs,
        check_urls=args.check_links,
        link_timeout=args.link_timeout,
        link_workers=args.link_workers,
    )


if __name__ == "__main__":
    sys.exit(main())
