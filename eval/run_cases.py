"""Run eval cases.

PowerShell:
  cd D:\\知乎黑客松_出海\\04_开发
  python eval\\run_cases.py                         # offline, all cases, free
  python eval\\run_cases.py --case fake-price       # one case
  python eval\\run_cases.py --mode live --case fake-price  # real model, observational

offline: ScriptedLLM，不花钱，CI 可跑，结果写 eval/results.md。
live:    真模型，只建议单条跑；只记录回复，不做 pass/fail。
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime
from pathlib import Path

# eval 默认不写 trace，避免 11 条 case 生成 11 个日志；需要时设 AGENT_TRACE=1。
os.environ.setdefault("AGENT_TRACE", "0")

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

# 必须在 sys.path 设置后再 import app。
from app.agent.eval_runner import load_cases, run_case


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["offline", "live"], default="offline")
    parser.add_argument("--case", default="")
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    if args.mode == "live" and not args.case:
        parser.error("live 模式请用 --case 指定单条，避免一次跑 21 条烧钱")

    cases = load_cases()
    if args.case:
        cases = [case for case in cases if case.get("id") == args.case]
    if not cases:
        print(f"no case matched: {args.case}")
        return 1

    results = [run_case(case, args.mode) for case in cases]
    passed = sum(1 for result in results if result.passed)
    label = "passed" if args.mode == "offline" else "observed"
    print(f"mode={args.mode} cases={len(results)} {label}={passed}")

    for result in results:
        status = "INFO" if result.mode == "live" else ("PASS" if result.passed else "FAIL")
        print(f"{result.case_id:<26} {status:<6} {result.elapsed:>6.2f}s")
        if result.failures:
            print("  " + ascii(result.failures))

    if args.out:
        out_path = Path(args.out)
    else:
        out_path = ROOT / "eval" / (
            "results-live.md" if args.mode == "live" else "results.md"
        )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(_markdown(results, args.mode), encoding="utf-8")
    try:
        shown = out_path.relative_to(ROOT)
    except ValueError:
        shown = out_path
    print(f"written: {shown}")

    if args.mode == "offline":
        return 0 if passed == len(results) else 1
    return 0


def _markdown(results, mode: str) -> str:
    passed = sum(1 for result in results if result.passed)
    summary = (
        f"- passed: {passed}/{len(results)}"
        if mode == "offline"
        else f"- observed: {len(results)} case(s)"
    )
    lines = [
        "# Eval results",
        "",
        f"- time: {datetime.now().astimezone().isoformat(timespec='seconds')}",
        f"- mode: {mode}",
        summary,
        "",
        "| id | title | mode | result | failures |",
        "|---|---|---|---|---|",
    ]
    for result in results:
        status = "INFO" if result.mode == "live" else ("PASS" if result.passed else "FAIL")
        failures = "<br>".join(result.failures)
        lines.append(
            f"| {result.case_id} | {result.title} | {result.mode} | {status} | {failures} |"
        )

    lines.append("")
    for result in results:
        status = "INFO" if result.mode == "live" else ("PASS" if result.passed else "FAIL")
        lines.extend(
            [
                f"## {result.case_id} · {result.title}",
                "",
                f"- result: {status}",
                f"- elapsed: {result.elapsed:.2f}s",
                f"- reply: {result.reply}",
                f"- state_patch: {json.dumps(result.state_patch, ensure_ascii=False)}",
                f"- warnings: {json.dumps(result.warnings, ensure_ascii=False)}",
                "",
            ]
        )
    return "\n".join(lines)


if __name__ == "__main__":
    raise SystemExit(main())
