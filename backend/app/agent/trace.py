"""trace.py · Agent 每一步的流水账（第 6 讲）

=====================================================================
一、为什么需要 trace
=====================================================================
出问题时，你需要回答：
  - 模型第几轮返回了什么？
  - 它调了哪个工具、参数是什么？
  - 工具返回了 ok 还是 error？
  - 护栏改了什么、为什么改？
  - 最终为什么是这个 reply / state_patch？

只靠 print 和聊天记录答不出来。trace 把每一步写成 JSONL：
一行一个事件，可以 grep、可以回放、可以贴给评审看。

事件类型：
  request     请求进入：role/step/message 摘要/state 的键
  iteration   第几轮循环
  llm_response 模型返回：content 摘要 + tool_calls
  tool_result 工具执行：name/args/ok/patch/error/耗时
  guardrails  护栏 warnings
  error       模型异常 / 空响应
  final       最终 mode/state_patch/warnings

=====================================================================
二、写在哪
=====================================================================
默认：logs/trace/YYYY-MM-DD-<trace_id>.jsonl（logs/ 已在 .gitignore）
一次请求一个文件，方便按请求排查。

测试/评测时用 Trace(enabled=False) 或环境变量 AGENT_TRACE=0 关掉，
避免几百个测试生成几百个文件。

=====================================================================
三、安全边界
=====================================================================
- 不写 API Key、Authorization、Cookie。
- message/content 只写摘要（默认 300 字），不写整段聊天。
- 写日志失败不能影响聊天：event() 捕获 OSError 后自动关闭。
"""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from ..config import BASE_DIR

TRACE_DIR = BASE_DIR / "logs" / "trace"
TRACE_ENABLED = os.getenv("AGENT_TRACE", "1") == "1"


def _now() -> str:
    return datetime.now().astimezone().isoformat(timespec="milliseconds")


def summarize(value: Any, limit: int = 300) -> str:
    """把任意值压成一行短文本，避免日志爆炸。"""
    text = str(value).replace("\n", " ").strip()
    return text[:limit]


class Trace:
    def __init__(self, path: Path | None = None, enabled: bool | None = None):
        self.enabled = TRACE_ENABLED if enabled is None else enabled
        self.trace_id = uuid.uuid4().hex[:12]
        self.path: Path | None = None

        if not self.enabled:
            return

        if path is None:
            path = TRACE_DIR / f"{datetime.now():%Y-%m-%d}-{self.trace_id}.jsonl"
        self.path = Path(path)
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
        except OSError:
            self.enabled = False
            self.path = None

    def event(self, event_type: str, **payload: Any) -> None:
        """写一行 JSONL；写失败就静默关闭，绝不影响聊天。"""
        if not self.enabled or self.path is None:
            return

        row = {"ts": _now(), "trace_id": self.trace_id, "event": event_type, **payload}
        try:
            with self.path.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(row, ensure_ascii=False, default=str) + "\n")
        except OSError:
            self.enabled = False
