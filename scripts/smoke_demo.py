"""Run dependency-free contract smoke checks against a local or public deployment."""

from __future__ import annotations

import argparse
import json
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]


@dataclass
class Check:
    name: str
    passed: bool
    elapsed_ms: int
    detail: str


class SmokeRunner:
    def __init__(
        self,
        base_url: str,
        timeout: float = 10.0,
        expect_offline: bool = False,
        require_knowledge: bool = True,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.expect_offline = expect_offline
        self.require_knowledge = require_knowledge

    def request(self, method: str, path: str, payload: dict[str, Any] | None = None) -> Any:
        body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        request = Request(
            self.base_url + path,
            data=body,
            method=method,
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        try:
            with urlopen(request, timeout=self.timeout) as response:
                raw = response.read()
        except HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:200]
            raise RuntimeError(f"HTTP {exc.code}: {detail}") from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise RuntimeError(f"request failed: {exc}") from exc
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise RuntimeError("response is not valid UTF-8 JSON") from exc

    def request_text(self, path: str) -> str:
        request = Request(self.base_url + path, headers={"Accept": "text/html"})
        try:
            with urlopen(request, timeout=self.timeout) as response:
                return response.read().decode("utf-8", errors="replace")
        except HTTPError as exc:
            raise RuntimeError(f"HTTP {exc.code}") from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise RuntimeError(f"request failed: {exc}") from exc

    def health(self) -> str:
        data = self.request("GET", "/api/health")
        if not isinstance(data, dict):
            raise TypeError("health response must be an object")
        if data.get("ok") is not True or data.get("db") != "ok":
            raise AssertionError(f"unhealthy: ok={data.get('ok')}, db={data.get('db')}")
        if data.get("llm") not in ("online", "offline"):
            raise AssertionError("llm must be online/offline")
        count = data.get("knowledge_items")
        if isinstance(count, bool) or not isinstance(count, int) or count < 0:
            raise AssertionError("knowledge_items must be a non-negative integer")
        if self.require_knowledge and count == 0:
            raise AssertionError("knowledge_items is zero")
        for field in ("version", "time"):
            if not data.get(field):
                raise AssertionError(f"missing {field}")
        return f"ok=true, db=ok, llm={data['llm']}, knowledge_items={count}"

    def index(self) -> str:
        text = self.request_text("/")
        if "<html" not in text.lower():
            raise AssertionError("root did not return an HTML page")
        return f"HTML page returned ({len(text)} characters)"

    def planner_chat(self) -> str:
        payload = {
            "role": "planner",
            "step": 1,
            "message": "我预算 5 万，兼职，想做德国市场，下一步先做什么？",
            "state": {
                "profile": {"budget": 50000, "time": "part-time", "risk": "conservative"},
                "marketId": "DE",
                "categoryId": "pet-leash",
            },
            "facts": {"profileSummary": "5 万 / 兼职 / 风险保守"},
            "history": [],
        }
        data = self.request("POST", "/api/chat", payload)
        if not isinstance(data, dict) or not str(data.get("reply") or "").strip():
            raise AssertionError("chat reply is empty")
        if not isinstance(data.get("state_patch"), dict) or not isinstance(data.get("citations"), list):
            raise TypeError("state_patch/citations have invalid types")
        mode = data.get("mode")
        if mode not in ("online", "offline"):
            raise AssertionError("chat mode must be online/offline")
        if self.expect_offline and mode != "offline":
            raise AssertionError(f"expected offline mode, got {mode}")
        if any(term in data["reply"] for term in ("稳赚", "保证出单", "包过")):
            raise AssertionError("reply contains a forbidden promise")
        for citation in data["citations"]:
            if not isinstance(citation, dict) or not all(
                citation.get(field) for field in ("id", "title", "url", "date", "grade")
            ):
                raise AssertionError("citation is missing provenance fields")
        warnings = data.get("warnings")
        if not isinstance(warnings, list):
            raise TypeError("warnings must be a list")
        return f"mode={mode}, citations={len(data['citations'])}, warnings={len(warnings)}"

    def knowledge(self) -> str:
        payload = {
            "query": "德国 宠物牵引绳 外贸 出口 避坑",
            "marketId": "DE",
            "categoryId": "pet-leash",
            "top_k": 3,
        }
        data = self.request("POST", "/api/knowledge", payload)
        items = data.get("items") if isinstance(data, dict) else None
        if not isinstance(items, list):
            raise TypeError("knowledge items must be a list")
        if self.require_knowledge and not items:
            raise AssertionError("expected at least one knowledge hit")
        for item in items:
            if not isinstance(item, dict) or not all(
                item.get(field) for field in ("id", "title", "url", "date", "grade")
            ):
                raise AssertionError("knowledge item is missing provenance fields")
            if urlparse(str(item["url"])).scheme not in ("http", "https"):
                raise AssertionError("knowledge item has an invalid URL")
        return f"items={len(items)}"

    def run(self) -> list[Check]:
        checks: list[tuple[str, Callable[[], str]]] = [
            ("首页 HTML", self.index),
            ("健康接口", self.health),
            ("规划师对话（要求离线）" if self.expect_offline else "规划师对话", self.planner_chat),
            ("知识检索", self.knowledge),
        ]
        results: list[Check] = []
        for name, function in checks:
            started = time.monotonic()
            try:
                detail = function()
                results.append(Check(name, True, round((time.monotonic() - started) * 1000), detail))
            except Exception as exc:  # noqa: BLE001 - record every check failure in the report
                results.append(
                    Check(name, False, round((time.monotonic() - started) * 1000), str(exc))
                )
        return results


def write_report(
    path: Path, base_url: str, environment: str, results: list[Check]
) -> None:
    passed = sum(result.passed for result in results)
    lines = [
        "# 冒烟实测报告",
        "",
        f"- 时间：{datetime.now().astimezone().isoformat(timespec='seconds')}",
        f"- 环境：{environment}",
        f"- Base URL：`{base_url}`",
        f"- 结果：**{passed}/{len(results)} 通过**",
        "- 本报告只记录本次实际请求，不代表手机 4G、Docker 或 HTTPS 已另行验收。",
        "",
        "| 检查 | 结果 | 耗时 ms | 实测详情 |",
        "|---|---|---:|---|",
    ]
    for result in results:
        detail = result.detail.replace("|", "\\|").replace("\n", " ")
        lines.append(
            f"| {result.name} | {'PASS' if result.passed else 'FAIL'} | {result.elapsed_ms} | {detail} |"
        )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--environment", choices=("local", "public"), default="local")
    parser.add_argument("--timeout", type=float, default=10.0)
    parser.add_argument("--expect-offline", action="store_true")
    parser.add_argument("--allow-empty-knowledge", action="store_true")
    parser.add_argument(
        "--output", type=Path, default=ROOT / "docs" / "submission" / "smoke-report.md"
    )
    args = parser.parse_args()
    parsed = urlparse(args.base_url)
    if (
        parsed.scheme not in ("http", "https")
        or not parsed.netloc
        or parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
    ):
        parser.error("base-url must be a plain http(s) URL without credentials/query/fragment")
    if args.timeout <= 0:
        parser.error("timeout must be positive")
    return args


def main() -> int:
    args = parse_args()
    runner = SmokeRunner(
        args.base_url,
        timeout=args.timeout,
        expect_offline=args.expect_offline,
        require_knowledge=not args.allow_empty_knowledge,
    )
    results = runner.run()
    write_report(args.output, args.base_url, args.environment, results)
    passed = sum(result.passed for result in results)
    for result in results:
        print(f"{'PASS' if result.passed else 'FAIL'} {result.name}: {result.detail}")
    print(f"DONE: {passed}/{len(results)} -> {args.output}")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
