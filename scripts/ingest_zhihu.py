"""Collect auditable evidence through the official zhihu-cli.

The script keeps raw CLI responses under data/raw/ (gitignored), deduplicates by
canonical URL, and never invents missing dates or sources. Community results are
grade C by default; only known official domains can be grade A.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

ROOT = Path(__file__).resolve().parents[1]
CN_TZ = timezone(timedelta(hours=8))
TRACKING_KEYS = {"spm", "from", "source", "ref", "referrer"}

MARKETS = [
    ("DE", "德国", "Germany"),
    ("US", "美国", "United States"),
    ("VN", "越南", "Vietnam"),
    ("SA", "沙特", "Saudi Arabia"),
    ("ID", "印尼", "Indonesia"),
]
CATEGORIES = [
    ("pet-leash", "宠物牵引绳", "pet leash"),
    ("fabric-box", "布艺收纳箱", "fabric storage box"),
    ("silicone-mat", "硅胶烘焙垫", "silicone baking mat"),
    ("toy-blocks", "塑料积木玩具", "plastic building blocks toys"),
    ("earbuds", "蓝牙耳机", "Bluetooth earbuds"),
    ("perfume", "车载香薰", "car diffuser fragrance"),
    ("glass-jar", "玻璃储物罐", "glass storage jar"),
    ("furniture", "户外折叠桌椅", "outdoor folding furniture"),
    ("phone-case", "手机壳", "phone case"),
    ("hand-tools", "五金工具套装", "hand tool set"),
]
GLOBAL_CATEGORIES = {"silicone-mat", "toy-blocks", "earbuds", "perfume"}
OFFICIAL_DOMAINS = {
    "europa.eu",
    "ec.europa.eu",
    "echa.europa.eu",
    "zoll.de",
    "cbp.gov",
    "cpsc.gov",
    "fcc.gov",
    "fda.gov",
    "customs.gov.vn",
    "moit.gov.vn",
    "saber.sa",
    "saso.gov.sa",
    "zatca.gov.sa",
    "beacukai.go.id",
    "bsn.go.id",
    "kemendag.go.id",
}


@dataclass(frozen=True)
class SearchSpec:
    query: str
    source: str
    market_id: str
    category_id: str
    market_name: str
    category_name: str
    host: str = ""
    extra: bool = False


def official_specs() -> list[SearchSpec]:
    rows = [
        ("DE", "德国", "pet-leash", "宠物牵引绳", "echa.europa.eu", "REACH articles supplier obligations"),
        ("DE", "德国", "toy-blocks", "塑料积木玩具", "europa.eu", "toy safety CE EN 71"),
        ("DE", "德国", "silicone-mat", "硅胶烘焙垫", "europa.eu", "food contact materials regulation"),
        ("US", "美国", "earbuds", "蓝牙耳机", "fcc.gov", "Bluetooth equipment authorization"),
        ("US", "美国", "toy-blocks", "塑料积木玩具", "cpsc.gov", "toy safety ASTM F963 certificate"),
        ("US", "美国", "silicone-mat", "硅胶烘焙垫", "fda.gov", "food contact substances"),
        ("SA", "沙特", "pet-leash", "宠物牵引绳", "saber.sa", "product shipment certificate"),
        ("SA", "沙特", "perfume", "车载香薰", "saso.gov.sa", "SABER product certificate"),
        ("VN", "越南", "hand-tools", "五金工具套装", "customs.gov.vn", "import customs declaration"),
        ("ID", "印尼", "toy-blocks", "塑料积木玩具", "bsn.go.id", "SNI toys"),
    ]
    return [
        SearchSpec(q, "global", m, c, mn, cn, host=h, extra=True)
        for m, mn, c, cn, h, q in rows
    ]


def pair_specs() -> list[SearchSpec]:
    specs: list[SearchSpec] = []
    for market_id, market_cn, market_en in MARKETS:
        for category_id, category_cn, category_en in CATEGORIES:
            source = "global" if category_id in GLOBAL_CATEGORIES else "zhihu"
            query = (
                f"{market_en} {category_en} import compliance"
                if source == "global"
                else f"{market_cn} {category_cn} 外贸 出口 避坑"
            )
            specs.append(
                SearchSpec(query, source, market_id, category_id, market_cn, category_cn)
            )
    return specs


def fallback_spec(spec: SearchSpec) -> SearchSpec:
    market = next(m for m in MARKETS if m[0] == spec.market_id)
    category = next(c for c in CATEGORIES if c[0] == spec.category_id)
    source = "zhihu" if spec.source == "global" else "global"
    query = (
        f"{market[1]} {category[1]} 出口"
        if source == "zhihu"
        else f"{market[2]} {category[2]} export requirements"
    )
    return SearchSpec(query, source, spec.market_id, spec.category_id, spec.market_name, spec.category_name)


def canonical_url(value: str) -> str:
    parsed = urlparse(value.strip())
    query = [
        (key, val)
        for key, val in parse_qsl(parsed.query, keep_blank_values=True)
        if not key.lower().startswith("utm_") and key.lower() not in TRACKING_KEYS
    ]
    return urlunparse((parsed.scheme, parsed.netloc, parsed.path, "", urlencode(query), ""))


def host_matches(hostname: str, domain: str) -> bool:
    host = hostname.lower().split(":")[0]
    domain = domain.lower()
    return host == domain or host.endswith("." + domain)


def plain_text(value: Any) -> str:
    text = re.sub(r"<[^>]*>", "", str(value or ""))
    return re.sub(r"\s+", " ", text).strip()


def evidence_date(item: dict[str, Any]) -> tuple[str, str]:
    for key in ("CreateTime", "EditTime", "PublishTime", "PublishedAt", "Date"):
        value = item.get(key)
        if value in (None, "", 0):
            continue
        try:
            if isinstance(value, (int, float)) or str(value).isdigit():
                dt = datetime.fromtimestamp(int(value), tz=CN_TZ)
            else:
                dt = datetime.fromisoformat(str(value))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=CN_TZ)
                dt = dt.astimezone(CN_TZ)
            return dt.date().isoformat(), key
        except (ValueError, OverflowError, OSError):
            continue
    return "", ""


def grade_for(item: dict[str, Any], source: str, hostname: str) -> tuple[str, str]:
    if any(host_matches(hostname, domain) for domain in OFFICIAL_DOMAINS):
        return "A", "官方机构域名"
    votes = item.get("VoteUpCount") or 0
    author = plain_text(item.get("AuthorName"))
    if source == "zhihu" and author and votes >= 50:
        return "B", "知乎社区内容，点赞数达到 50；仍需阅读全文核验"
    return "C", "搜索证据已回源，内容与作者仍待人工核验"


def normalize(item: dict[str, Any], spec: SearchSpec, fetched_at: str) -> dict[str, Any] | None:
    url = canonical_url(str(item.get("Url") or item.get("URL") or ""))
    title = plain_text(item.get("Title") or item.get("Headline"))
    title = re.sub(r"\s*-\s*知乎$", "", title)
    snippet = plain_text(item.get("ContentText") or item.get("Summary") or item.get("Snippet"))[:500]
    date_value, date_source = evidence_date(item)
    if not url or not title or not date_value or not (20 <= len(snippet) <= 500):
        return None
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    is_zhihu_host = host_matches(parsed.hostname or "", "zhihu.com")
    if (spec.source == "zhihu") != is_zhihu_host:
        return None
    if spec.host and not host_matches(parsed.hostname or "", spec.host):
        return None
    grade, grade_reason = grade_for(item, spec.source, parsed.hostname or "")
    source_name = "zhihu" if spec.source == "zhihu" else (parsed.hostname or "")
    row = {
        "id": "",
        "query": spec.query,
        "title": title,
        "snippet": snippet,
        "url": url,
        "source": source_name,
        "date": date_value,
        "grade": grade,
        "marketId": spec.market_id,
        "categoryId": spec.category_id,
        "tags": ["外贸", spec.market_name, spec.category_name, "官方" if grade == "A" else "待核验"],
        "fetchedAt": fetched_at,
        "sourceType": "zhihu_search" if spec.source == "zhihu" else "global_search",
        "dateSource": date_source,
        "gradeReason": grade_reason,
    }
    if item.get("AuthorName"):
        row["author"] = plain_text(item.get("AuthorName"))
    if item.get("VoteUpCount") is not None:
        row["voteUpCount"] = item.get("VoteUpCount")
    return row


class Collector:
    def __init__(self, args: argparse.Namespace, raw_dir: Path) -> None:
        self.args = args
        self.raw_dir = raw_dir
        self.sequence = 0
        self.rows: list[dict[str, Any]] = []
        self.urls: set[str] = set()
        self.failures: list[str] = []

    def load_existing(self) -> None:
        path = self.args.output
        if not path.exists():
            return
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, list):
            for row in data:
                if isinstance(row, dict) and row.get("url"):
                    self.rows.append(row)
                    self.urls.add(canonical_url(str(row["url"])))

    def next_id(self, source: str) -> str:
        prefix = "zh" if source == "zhihu" else "web"
        used = {str(row.get("id", "")) for row in self.rows}
        number = 1
        while f"{prefix}-{number:04d}" in used:
            number += 1
        return f"{prefix}-{number:04d}"

    def run_search(self, spec: SearchSpec) -> list[dict[str, Any]]:
        count = 10 if spec.source == "zhihu" else 20
        command = [
            self.args.cli,
            "search",
            spec.source,
            "--query",
            spec.query,
            "--count",
            str(count),
            "--timeout",
            f"{self.args.timeout}s",
        ]
        if spec.host:
            command.extend(["--filter", f'host=="{spec.host}"'])
        self.sequence += 1
        digest = hashlib.sha1(f"{spec.source}:{spec.query}".encode()).hexdigest()[:10]
        for attempt in range(self.args.retries + 1):
            started = datetime.now(CN_TZ).isoformat(timespec="seconds")
            try:
                proc = subprocess.run(
                    command,
                    check=False,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=self.args.timeout + 10,
                )
                stdout = proc.stdout.strip()
                if stdout:
                    raw_path = self.raw_dir / f"{self.sequence:03d}_{spec.source}_{digest}_a{attempt}.json"
                    raw_path.write_text(stdout, encoding="utf-8")
                    self.append_manifest(raw_path, spec, started, attempt)
                payload = json.loads(stdout) if stdout else {}
                code = payload.get("Code", proc.returncode)
                message = str(payload.get("Message") or proc.stderr or "")
                if proc.returncode == 0 and code == 0:
                    time.sleep(self.args.sleep)
                    return list((payload.get("Data") or {}).get("Items") or [])
                if re.search(r"quota|rate.?limit|too many|额度|频率", message, re.IGNORECASE):
                    raise RuntimeError(f"rate/quota limit: {message}")
                raise RuntimeError(message or f"exit {proc.returncode}")
            except (subprocess.TimeoutExpired, json.JSONDecodeError, RuntimeError) as exc:
                if "rate/quota limit" in str(exc):
                    raise
                if attempt >= self.args.retries:
                    self.failures.append(f"{spec.query}: {exc}")
                    print(f"WARN search failed: {spec.query}: {exc}", file=sys.stderr)
                    return []
                time.sleep(2 ** (attempt + 1))
        return []

    def append_manifest(self, path: Path, spec: SearchSpec, started: str, attempt: int) -> None:
        record = {
            "file": path.name,
            "query": spec.query,
            "source": spec.source,
            "host": spec.host,
            "fetchedAt": started,
            "attempt": attempt,
        }
        with (self.raw_dir / "manifest.jsonl").open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")

    def collect(self, spec: SearchSpec, needed: int) -> int:
        existing_query = sum(
            1
            for row in self.rows
            if row.get("query") == spec.query
            and row.get("sourceType") == ("zhihu_search" if spec.source == "zhihu" else "global_search")
        )
        if existing_query >= needed:
            return 0
        items = self.run_search(spec)
        accepted = 0
        fetched_at = datetime.now(CN_TZ).isoformat(timespec="seconds")
        for item in items:
            if accepted >= needed or len(self.rows) >= self.args.limit:
                break
            row = normalize(item, spec, fetched_at)
            if not row or row["url"] in self.urls:
                continue
            row["id"] = self.next_id(spec.source)
            self.rows.append(row)
            self.urls.add(row["url"])
            accepted += 1
        print(f"{spec.source} | {spec.market_id}/{spec.category_id} | +{accepted} | {spec.query}")
        return accepted


def write_report(rows: list[dict[str, Any]], failures: list[str], path: Path) -> None:
    markets = Counter(str(row.get("marketId", "")) for row in rows)
    categories = Counter(str(row.get("categoryId", "")) for row in rows)
    grades = Counter(str(row.get("grade", "")) for row in rows)
    sources = Counter(str(row.get("sourceType", "unknown")) for row in rows)
    pairs = Counter((str(row.get("marketId", "")), str(row.get("categoryId", ""))) for row in rows)
    missing = [f"{m}/{c}" for m, _, _ in MARKETS for c, _, _ in CATEGORIES if pairs[(m, c)] == 0]
    lines = [
        "# 知识库证据覆盖报告",
        "",
        f"生成时间：{datetime.now(CN_TZ).isoformat(timespec='seconds')}",
        "",
        f"- 有效条目：**{len(rows)}**",
        f"- 来源：{dict(sources)}",
        f"- 等级：{dict(grades)}",
        "- 等级含义：A=官方机构域名；B=达到公开点赞阈值的社区内容；C=已回源但待人工核验。等级不是内容正确性的保证。",
        "- 摘要仅做空白清理与长度截断，不改写事实；原始返回位于被 Git 忽略的 `data/raw/`。",
        "",
        "## 市场覆盖",
        "",
        "| 市场 | 条数 |",
        "|---|---:|",
    ]
    lines += [f"| {market} | {markets[market]} |" for market, _, _ in MARKETS]
    lines += ["", "## 品类覆盖", "", "| 品类 | 条数 |", "|---|---:|"]
    lines += [f"| {category} | {categories[category]} |" for category, _, _ in CATEGORIES]
    lines += ["", "## 市场 × 品类", "", "| 市场 | 品类 | 条数 |", "|---|---|---:|"]
    lines += [
        f"| {market} | {category} | {pairs[(market, category)]} |"
        for market, _, _ in MARKETS
        for category, _, _ in CATEGORIES
    ]
    lines += ["", "## 缺口与失败", "", f"- 无证据组合：{', '.join(missing) if missing else '无'}"]
    lines += [f"- {failure}" for failure in failures] or ["- 无 CLI 调用失败"]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cli", default=os.environ.get("ZHIHU_CLI", "zhihu-cli"))
    parser.add_argument("--query", help="Run one custom query instead of the coverage plan")
    parser.add_argument("--source", choices=["zhihu", "global"], default="zhihu")
    parser.add_argument("--market-id", default="")
    parser.add_argument("--category-id", default="")
    parser.add_argument("--host", default="", help="Optional exact host filter for global search")
    parser.add_argument("--limit", type=int, default=120, help="Target total items; custom query caps accepted items")
    parser.add_argument("--min-items", type=int, default=100)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "knowledge.json")
    parser.add_argument("--report", type=Path, default=ROOT / "data" / "knowledge_report.md")
    parser.add_argument("--raw-dir", type=Path, default=ROOT / "data" / "raw" / datetime.now(CN_TZ).strftime("%Y%m%d"))
    parser.add_argument("--timeout", type=int, default=45)
    parser.add_argument("--sleep", type=float, default=0.4)
    parser.add_argument("--retries", type=int, default=2)
    args = parser.parse_args()
    if args.limit < 1 or args.min_items < 0:
        parser.error("limit must be positive and min-items non-negative")
    if args.query and (not args.market_id or not args.category_id):
        parser.error("custom --query requires --market-id and --category-id")
    return args


def main() -> int:
    args = parse_args()
    if args.query:
        specs = [SearchSpec(args.query, args.source, args.market_id, args.category_id, args.market_id, args.category_id, args.host, True)]
    else:
        specs = pair_specs() + official_specs()
    if args.dry_run:
        print(json.dumps({"queries": len(specs), "limit": args.limit, "plan": [s.__dict__ for s in specs]}, ensure_ascii=False, indent=2))
        return 0

    args.raw_dir.mkdir(parents=True, exist_ok=True)
    collector = Collector(args, args.raw_dir)
    collector.load_existing()
    try:
        pairs = pair_specs() if not args.query else specs
        for spec in pairs:
            if len(collector.rows) >= args.limit:
                break
            pair_count = sum(
                1 for row in collector.rows
                if row.get("marketId") == spec.market_id and row.get("categoryId") == spec.category_id
            )
            needed = max(0, 2 - pair_count) if not args.query else args.limit - len(collector.rows)
            if needed:
                collector.collect(spec, needed)
            pair_count = sum(
                1 for row in collector.rows
                if row.get("marketId") == spec.market_id and row.get("categoryId") == spec.category_id
            )
            if not args.query and pair_count < 2 and len(collector.rows) < args.limit:
                collector.collect(fallback_spec(spec), 2 - pair_count)
        if not args.query:
            for spec in official_specs():
                if len(collector.rows) >= args.limit:
                    break
                collector.collect(spec, 2)
    except RuntimeError as exc:
        collector.failures.append(f"采集中断：{exc}")
        print(f"STOP: {exc}", file=sys.stderr)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(collector.rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_report(collector.rows, collector.failures, args.report)
    print(f"DONE: {len(collector.rows)} items -> {args.output}")
    if len(collector.rows) < min(args.min_items, args.limit):
        print(f"FAILED: only {len(collector.rows)} items", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
