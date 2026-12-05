"""eval_runner.py · 10–20 条产品级 case 的确定性评测。

它和 pytest 单测的区别：
  - 单测测函数（update_profile 的参数校验）；
  - eval 测整条链路（输入 → /api/chat 的运行时 → 回复/补丁/warnings）。

offline 模式用 ScriptedLLM，不需要 key、不花钱、CI 可跑；
live 模式用真模型，只建议 --case 单条跑，观察真实措辞和工具选择。

case 文件：eval/cases.json（JSON，避免引入 PyYAML）。
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ..models import ChatRequest, Citation
from .runtime import _live_enabled, run_chat

CASES_PATH = Path(__file__).resolve().parents[3] / "eval" / "cases.json"


@dataclass
class CaseResult:
    case_id: str
    title: str
    mode: str
    passed: bool
    failures: list[str] = field(default_factory=list)
    reply: str = ""
    state_patch: dict[str, Any] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    elapsed: float = 0.0


def load_cases(path: Path | None = None) -> list[dict[str, Any]]:
    target = path or CASES_PATH
    return json.loads(target.read_text(encoding="utf-8"))


class ScriptedLLM:
    """按 case.script 依次返回模型响应；记录每次收到的 messages。"""

    def __init__(self, script: list[dict[str, Any]]):
        self.responses = [_to_response(item) for item in script]
        self.calls: list[dict[str, Any]] = []

    def __call__(self, messages, tools):
        self.calls.append({"messages": list(messages), "tools": tools})
        if not self.responses:
            raise AssertionError("script 用完了")
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def _to_response(item: dict[str, Any]) -> dict[str, Any] | Exception:
    kind = item.get("type")

    if kind == "exception":
        return RuntimeError(item.get("message") or "scripted error")

    if kind == "text":
        return {
            "choices": [
                {
                    "finish_reason": "stop",
                    "message": {
                        "role": "assistant",
                        "content": item.get("content", ""),
                    },
                }
            ]
        }

    if kind == "tool":
        calls = [
            {
                "name": item["name"],
                "args": item.get("args", {}),
                "call_id": item.get("call_id", "call_1"),
            }
        ]
    elif kind == "tool_calls":
        calls = item.get("calls", [])
    else:
        raise ValueError(f"unknown script type: {kind}")

    tool_calls = [
        {
            "id": call.get("call_id", f"call_{index}"),
            "type": "function",
            "function": {
                "name": call["name"],
                "arguments": json.dumps(call.get("args", {}), ensure_ascii=False),
            },
        }
        for index, call in enumerate(calls, 1)
    ]
    return {
        "choices": [
            {
                "finish_reason": "tool_calls",
                "message": {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": tool_calls,
                },
            }
        ]
    }


def _tool_text(llm: ScriptedLLM | None) -> str:
    """最后一次模型调用前收到的所有 tool 消息，用于断言工具报错。"""
    if llm is None or not llm.calls:
        return ""
    return "\n".join(
        str(message.get("content", ""))
        for message in llm.calls[-1]["messages"]
        if message.get("role") == "tool"
    )


def _is_subset(expected: Any, actual: Any) -> bool:
    if isinstance(expected, dict):
        if not isinstance(actual, dict):
            return False
        return all(
            key in actual and _is_subset(value, actual[key])
            for key, value in expected.items()
        )
    return expected == actual


def _check(
    expect: dict[str, Any],
    result,
    tool_text: str,
) -> list[str]:
    failures: list[str] = []

    expected_mode = expect.get("mode")
    if expected_mode and result.mode != expected_mode:
        failures.append(f"mode: expected {expected_mode}, got {result.mode}")

    expected_patch = expect.get("state_patch")
    if expected_patch is not None and not _is_subset(expected_patch, result.state_patch):
        failures.append(
            f"state_patch: expected {expected_patch}, got {result.state_patch}"
        )

    for needle in expect.get("tool_errors_contain", []):
        if needle not in tool_text:
            failures.append(f"tool error missing: {needle}")

    for needle in expect.get("reply_contains", []):
        if needle not in result.reply:
            failures.append(f"reply missing: {needle}")

    for needle in expect.get("reply_not_contains", []):
        if needle in result.reply:
            failures.append(f"reply contains forbidden: {needle}")

    joined_warnings = "\n".join(result.warnings)
    for needle in expect.get("warnings_contains", []):
        if needle not in joined_warnings:
            failures.append(f"warnings missing: {needle}")

    return failures


def run_case(case: dict[str, Any], mode: str = "offline") -> CaseResult:
    """跑一条 case。offline 用 script；live 用真模型（观察用，不做 pass/fail）。"""
    case_id = str(case.get("id", "?"))
    title = str(case.get("title", ""))

    if mode == "live" and not _live_enabled():
        return CaseResult(
            case_id=case_id,
            title=title,
            mode=mode,
            passed=False,
            failures=["live mode disabled: AGENT_MODE 或 key 未配置"],
        )

    payload = ChatRequest(
        role=case.get("role", "planner"),
        step=case.get("step"),
        message=case.get("message", ""),
        state=case.get("state", {}),
        facts=case.get("facts", {}),
        history=case.get("history", []),
    )
    llm = ScriptedLLM(case.get("script", [])) if mode == "offline" else None
    citations = [Citation(**item) for item in case.get("citations", [])]

    started = time.monotonic()
    result = run_chat(payload, citations, llm=llm)
    elapsed = time.monotonic() - started

    if mode == "live":
        # live 是观察模式：真模型措辞不可控，先不做 pass/fail；
        # 后面单独做 LLM-as-judge 时再加评分。
        return CaseResult(
            case_id=case_id,
            title=title,
            mode=mode,
            passed=True,
            reply=result.reply,
            state_patch=result.state_patch,
            warnings=result.warnings,
            elapsed=elapsed,
        )

    failures = _check(case.get("expect", {}), result, _tool_text(llm))
    return CaseResult(
        case_id=case_id,
        title=title,
        mode=mode,
        passed=not failures,
        failures=failures,
        reply=result.reply,
        state_patch=result.state_patch,
        warnings=result.warnings,
        elapsed=elapsed,
    )
