"""Validate data/knowledge.json before submission.

Checks required fields, URL shape, ISO date, grade, and snippet length.
C owns the data; this script is the gate. Exit code 1 on any invalid row.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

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


def validate(path: Path, min_items: int) -> int:
    if not path.exists():
        print(f"missing: {path}")
        return 1
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"invalid json: {exc}")
        return 1
    if not isinstance(rows, list):
        print("root must be a list")
        return 1
    errors: list[str] = []
    ids: set[str] = set()
    for index, row in enumerate(rows, start=1):
        if not isinstance(row, dict):
            errors.append(f"row {index}: not an object")
            continue
        for key in REQUIRED:
            if key not in row or row[key] in ("", None, []):
                errors.append(f"row {index}: missing {key}")
        rid = row.get("id")
        if rid in ids:
            errors.append(f"row {index}: duplicate id {rid}")
        ids.add(rid)
        url = str(row.get("url", ""))
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            errors.append(f"row {index}: invalid url")
        try:
            date.fromisoformat(str(row.get("date", ""))[:10])
        except ValueError:
            errors.append(f"row {index}: invalid date")
        if row.get("grade") not in GRADES:
            errors.append(f"row {index}: grade must be A/B/C")
        snippet = str(row.get("snippet", ""))
        if not (20 <= len(snippet) <= 500):
            errors.append(f"row {index}: snippet length must be 20-500")
    if len(rows) < min_items:
        errors.append(f"only {len(rows)} items; need >= {min_items}")

    if errors:
        print("\n".join(f"- {e}" for e in errors))
        print(f"FAILED: {len(errors)} error(s)")
        return 1
    print(f"OK: {len(rows)} items")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", default="data/knowledge.json")
    parser.add_argument("--min-items", type=int, default=0)
    args = parser.parse_args()
    return validate(Path(args.input), args.min_items)


if __name__ == "__main__":
    sys.exit(main())
