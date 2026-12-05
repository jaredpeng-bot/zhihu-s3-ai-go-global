"""Tiny BM25 over data/knowledge.json.

No embeddings, no vector store. Chinese text is tokenized with character bigrams,
which is good enough for 20-200 evidence items and keeps deployment dependency-free.
"""

from __future__ import annotations

import itertools
import json
import math
import re
from collections import Counter
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from .config import KNOWLEDGE_PATH

_ALNUM = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._-]+")
_CJK = re.compile(r"[一-鿿]+")

_DOCS: list[dict[str, Any]] = []
_DF: dict[str, int] = {}
_AVGDL: float = 0.0


def _tokens(text: str) -> list[str]:
    lowered = (text or "").lower()
    out = _ALNUM.findall(lowered)
    for word in _CJK.findall(lowered):
        out.extend("".join(pair) for pair in itertools.pairwise(word))
    return out


def _doc_text(doc: dict[str, Any]) -> str:
    tags = doc.get("tags") or []
    if isinstance(tags, list):
        tags = " ".join(str(t) for t in tags)
    return " ".join(
        str(doc.get(k, "")) for k in ("title", "snippet", "query", "categoryId", "marketId")
    ) + f" {tags}"


def reload(path: Path | str | None = None) -> int:
    """Load and index knowledge.json. Invalid rows are skipped, never invented."""
    global _DOCS, _DF, _AVGDL
    target = Path(path or KNOWLEDGE_PATH)
    if not target.exists():
        _DOCS, _DF, _AVGDL = [], {}, 0.0
        return 0
    try:
        raw = json.loads(target.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        _DOCS, _DF, _AVGDL = [], {}, 0.0
        return 0
    docs: list[dict[str, Any]] = []
    for row in raw if isinstance(raw, list) else []:
        if not isinstance(row, dict):
            continue
        if not row.get("id") or not str(row.get("title") or "").strip():
            continue
        try:
            url = urlparse(str(row.get("url") or ""))
            valid_url = url.scheme in {"https", "http"} and bool(url.hostname)
        except ValueError:
            valid_url = False
        if not valid_url:
            continue
        normalized = dict(row)
        normalized["marketId"] = row.get("marketId") or row.get("market") or ""
        normalized["categoryId"] = row.get("categoryId") or row.get("category") or ""
        normalized["_tokens"] = _tokens(_doc_text(normalized))
        normalized["_tf"] = Counter(normalized["_tokens"])
        docs.append(normalized)
    df: dict[str, int] = {}
    total = 0
    for doc in docs:
        total += len(doc["_tokens"])
        for token in set(doc["_tokens"]):
            df[token] = df.get(token, 0) + 1
    _DOCS = docs
    _DF = df
    _AVGDL = (total / len(docs)) if docs else 0.0
    return len(docs)


def item_count() -> int:
    return len(_DOCS)


def search(
    query: str,
    market_id: str | None = None,
    category_id: str | None = None,
    top_k: int = 3,
) -> list[dict[str, Any]]:
    tokens = _tokens(query)
    if not tokens or not _DOCS or top_k <= 0:
        return []
    candidates = _DOCS
    if market_id:
        candidates = [d for d in candidates if d.get("marketId") == market_id]
    if category_id:
        candidates = [d for d in candidates if d.get("categoryId") == category_id]
    if not candidates:
        return []

    k1, b = 1.5, 0.75
    # DF and average length are global, so N must use that same corpus.
    n = len(_DOCS)
    scored: list[tuple[float, dict[str, Any]]] = []
    for doc in candidates:
        tf = doc["_tf"]
        dl = len(doc["_tokens"]) or 1
        score = 0.0
        for token in set(tokens):
            if token not in tf:
                continue
            df = _DF.get(token, 0)
            idf = math.log(1 + (n - df + 0.5) / (df + 0.5))
            freq = tf[token]
            denom = freq + k1 * (1 - b + b * dl / (_AVGDL or 1))
            score += idf * freq * (k1 + 1) / denom
        if score > 0:
            scored.append((score, doc))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    results: list[dict[str, Any]] = []
    for score, doc in scored[:min(top_k, 20)]:
        results.append(
            {
                "id": doc["id"],
                "title": doc["title"],
                "snippet": doc.get("snippet", ""),
                "url": doc["url"],
                "date": doc.get("date", ""),
                "grade": doc.get("grade", "C"),
                "score": round(score, 4),
            }
        )
    return results


reload()
