"""runtime.py · Agent 编排层（第 3 讲：把工具接进模型循环）

=====================================================================
一、这一步在整条开发的哪里
=====================================================================
前两讲写好了工具：

    tools.py            update_profile
    tools_selection.py  select_market / select_category / mark_step_done

但工具不会自己跑。runtime 是那个“把模型和工具串起来”的循环：

    前端 /api/chat
      ▼
    api/chat.py            ← 接口层（第 7 讲才改成薄的）
      ▼
    runtime.py             ←【本文件】编排层
      ├─ build_messages    组 system + facts + state + 历史 + 引用
      ├─ llm(messages, tools)  调模型
      ├─ 解析 tool_calls   模型说“要调哪个工具、参数是什么”
      ├─ TOOLS[name](args, state)  真正执行工具
      ├─ 把 ToolResult 转成 role:"tool" 消息回喂模型
      └─ 循环，直到模型不再要工具 / 超步数 / 超时
      ▼
    ChatResponse { reply, state_patch, citations, finish_step, warnings, mode }

第 3 讲只写 runtime，不接 chat.py；chat.py 的旧 MVP 还能跑，
第 7 讲再把它换成“薄路由 + runtime”。

=====================================================================
二、一次 run_chat 的六步（和你之前手推的一样）
=====================================================================
  1. 组 messages：system 提示词 + 用户消息 + facts/state/历史/引用
  2. 调模型，同时把 ALL_SCHEMAS（工具菜单）发过去
  3. 模型返回：
       - 没有 tool_calls → 这就是最终回复，退出循环
       - 有 tool_calls   → 继续第 4 步
  4. 解析每个 tool_call：name + json.loads(arguments)
  5. 查 TOOLS 字典分发，执行工具，拿到 ToolResult
  6. 把 ToolResult 转成 role:"tool" 消息，追加到 messages，
     回到第 2 步再问模型

停止条件：
  - 模型不再要工具（正常结束）
  - 达到 MAX_STEPS（默认 6 轮）
  - 超过 TIMEOUT_SECONDS（默认 10 秒）
  - 模型调用异常 / 返回空（降级到离线模板）

=====================================================================
三、本讲最重要的三个设计
=====================================================================
1. 工具按依赖排序（TOOL_ORDER）
   模型可能在一次回复里同时调 select_market 和 select_category。
   我们不靠模型自觉，也不靠调用顺序碰运气：
       update_profile → select_market → select_category → mark_step_done
   先执行上游，再执行下游。这样 select_category 一定能看到 marketId。

2. 补丁先合并到“本地 state”，再累积到 state_patch
   同一个回合里，工具 A 改了 marketId，工具 B 要能看见。
   所以 runtime 维护一份 state 副本：
       result = TOOLS[name](args, state)
       _merge_patch(state, patch, result.patch)
   下一次工具调用拿到的 state 已经包含上一次的修改。
   最终返回给前端的只有 patch（增量），不是整份 state。

3. 两层校验：白名单 + 异常兜底
   模型可能返回未知工具、坏 JSON、非对象参数。
   runtime 不 500，而是把错误包装成 ToolResult(ok=False) 回喂模型，
   让模型自己纠正。这就是“工具报错也是上下文”的 agent 做法。

=====================================================================
四、本文件不做什么
=====================================================================
  - 不检数字有没有来源 / 有没有禁语（第 5 讲 guardrails）
  - 不写 trace 流水账（第 6 讲 trace）
  - 不处理 /api/chat 的 HTTP、Cookie、6 秒前端超时（第 7 讲）
  - 不做知识检索（chat.py 调 knowledge.search，再把 citations 传进来）

=====================================================================
五、怎么用这个文件
=====================================================================
  1. 先读常量、TOOLS、build_messages、_parse_call、_merge_patch。
  2. run_chat 已实现；对照第 4 节的注释读一遍，重点看：
       排序（_tool_order）、合并（_merge_patch）、降级（_offline）。
  3. 跑：
       cd D:\\知乎黑客松_出海\\04_开发\\backend
       python -m pytest tests/test_runtime.py -q
     应该是 12 passed；全量 103 passed；eval 21/21。
  4. 下一讲：第 4 讲「上下文与记忆」（pending vs confirmed、history 截断）；
     第 5 讲才写 guardrails.py（数字溯源 / 禁语 / 引用）。
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable
from dataclasses import asdict
from typing import Any
from urllib.request import Request, urlopen

from ..config import AGENT_MODE, BASE_DIR, LLM_API_KEY, LLM_BASE_URL, LLM_MODEL
from ..models import ChatRequest, ChatResponse, Citation
from .guardrails import check_reply, is_sourced, sourced_numbers
from .tools import UPDATE_PROFILE_SCHEMA, ToolResult, update_profile
from .tools_selection import (
    MARK_STEP_DONE_SCHEMA,
    SELECT_CATEGORY_SCHEMA,
    SELECT_MARKET_SCHEMA,
    mark_step_done,
    select_category,
    select_market,
)
from .trace import Trace, summarize

# 模型适配器的签名：给 messages + tools，返回 OpenAI 兼容的原始 JSON。
# 单测用 FakeLLM 实现同样的签名，所以不需要真 key。
LLMFunction = Callable[[list[dict[str, Any]], list[dict[str, Any]]], dict[str, Any]]

MAX_STEPS = 6
TIMEOUT_SECONDS = 10.0
LLM_TIMEOUT_SECONDS = 8.0

# 契约允许写进 state_patch 的顶层字段（docs/02_CONTRACTS.md）。
PATCH_KEYS = {
    "profile",
    "facts",
    "pending",
    "decisions",
    "marketId",
    "categoryId",
    "step",
}

# 工具执行顺序：上游在前，下游在后。
TOOL_ORDER = {
    "update_profile": 0,
    "select_market": 1,
    "select_category": 2,
    "mark_step_done": 3,
}

# 四个工具 + 四份 schema。schema 是给模型看的菜单，TOOLS 是后厨。
TOOLS = {
    "update_profile": update_profile,
    "select_market": select_market,
    "select_category": select_category,
    "mark_step_done": mark_step_done,
}

ALL_SCHEMAS = [
    UPDATE_PROFILE_SCHEMA,
    SELECT_MARKET_SCHEMA,
    SELECT_CATEGORY_SCHEMA,
    MARK_STEP_DONE_SCHEMA,
]

ROLE_NAMES = {
    "planner": "规划师",
    "boss": "总管",
    "sales": "业务员",
    "ops": "运营",
}

# B 的角色 prompt 放在 backend/agent/prompts/；planner 暂时仍用内置 prompt。
PROMPT_DIR = BASE_DIR / "backend" / "agent" / "prompts"
PROMPT_FILES = {
    "boss": "boss.md",
    "sales": "sales_growth.md",
    "ops": "ops.md",
}

SYSTEM_PROMPT = """你是外贸新手工作台里的{role}。
要求：
1. 中文、短句；最多给 3 个下一步动作。
2. 只引用用户 facts / state 里已有的数字；没有就说“需核验”，绝不编价格、关税、认证费用、市场规模。
3. 不承诺出单、不保证通过认证、不说“最低价/包过/100%”。
4. 需要知乎证据时，只使用系统提供的 citations；没有引用就不要说“知乎说”。
5. 用户信息不完整时，先问一个最关键的问题，不要一次问五个。
6. 用户明确拍板时才调用选择类工具；只是在比较、提问时不要调用。
7. 不要使用 Markdown 星号或标题符号；用短句和数字列表。
"""

OFFLINE_REPLY = {
    "planner": "我先按你已填的信息记下。当前是离线规则模式：请补充预算、可投入时间和风险偏好，我再给你排下一步。",
    "boss": "当前是离线规则模式。你可以先看“今日关键”里的三件事；需要我判断时，把具体问题发我。",
    "sales": "当前是离线规则模式。先确认供应商的 MOQ、样品价和交期；报价数字需你核验后再用。",
    "ops": "当前是离线规则模式。先锁定目标市场与品类，再决定发什么内容；未核实的信息不外发。",
}


# =====================================================================
# 第 1 节 · 组上下文（已写好，读懂即可）
# =====================================================================
# 模型看不到数据库，也看不到前端页面。它只能看到这里拼出来的文本：
#   system  → 角色 + 硬规则
#   user    → 用户这句话 + facts + state + 历史摘要 + 引用
#
# 注意截断：facts 2000 字、state 3000 字、历史 10 条、每条 160 字。
# 不要把整段聊天记录塞进去；历史和状态是两回事。
def _role_prompt(role: str) -> str:
    """优先读 B 的角色 prompt 文件；缺失/为空时回退到内置 prompt。"""
    filename = PROMPT_FILES.get(role)
    if filename:
        path = PROMPT_DIR / filename
        try:
            text = path.read_text(encoding="utf-8").strip()
            if text:
                return text
        except OSError:
            pass
    return SYSTEM_PROMPT.format(role=ROLE_NAMES.get(role, ROLE_NAMES["planner"]))


def build_messages(
    payload: ChatRequest,
    citations: list[Citation],
) -> list[dict[str, Any]]:
    facts = json.dumps(payload.facts, ensure_ascii=False)[:2000]
    state = json.dumps(payload.state, ensure_ascii=False)[:3000]
    history = "\n".join(
        f"- {item.get('role', 'user')}: {str(item.get('summary', ''))[:160]}"
        for item in payload.history[-10:]
    )
    evidence = "\n".join(
        f"[{c.grade}] {c.title} | {c.date} | {c.url}" for c in citations
    ) or "（无）"
    user_content = (
        f"用户消息：{payload.message}\n"
        f"当前步骤：{payload.step}\n"
        f"facts：{facts}\n"
        f"state：{state}\n"
        f"最近历史：\n{history or '（无）'}\n"
        f"可用引用：\n{evidence}"
    )
    return [
        {
            "role": "system",
            "content": _role_prompt(payload.role),
        },
        {"role": "user", "content": user_content},
    ]


# =====================================================================
# 第 2 节 · 模型适配器与降级（已写好，读懂即可）
# =====================================================================
def live_enabled() -> bool:
    """只有显式 live + 三个配置齐全，才调真模型。"""
    return AGENT_MODE == "live" and bool(LLM_API_KEY and LLM_BASE_URL and LLM_MODEL)


def _call_llm(
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]],
) -> dict[str, Any]:
    """OpenAI 兼容的 /chat/completions 调用。失败时抛异常，由 run_chat 降级。"""
    body = json.dumps(
        {
            "model": LLM_MODEL,
            "temperature": 0.3,
            "max_tokens": 600,
            "messages": messages,
            "tools": tools,
            "tool_choice": "auto",
        }
    ).encode()
    request = Request(
        f"{LLM_BASE_URL.rstrip('/')}/chat/completions",
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {LLM_API_KEY}",
        },
    )
    with urlopen(request, timeout=LLM_TIMEOUT_SECONDS) as response:
        return json.loads(response.read().decode("utf-8"))


def _offline_reply(payload: ChatRequest) -> str:
    return OFFLINE_REPLY.get(payload.role, OFFLINE_REPLY["planner"])


def _offline(
    payload: ChatRequest,
    warning: str = "当前为离线规则模式，未调用模型",
) -> ChatResponse:
    return ChatResponse(
        reply=_offline_reply(payload),
        state_patch={},
        citations=[],
        finish_step=None,
        warnings=[warning],
        mode="offline",
    )


def offline_chat(
    payload: ChatRequest,
    warning: str = "当前为离线规则模式，未调用模型",
) -> ChatResponse:
    """给路由层用的公开降级出口：意外异常也能返回 200 + offline。"""
    return _offline(payload, warning)


def _fallback_reply() -> str:
    """达到最大轮次/超时时的兜底：不装成功，只说按已知信息推进。"""
    return "我先按你已确认的信息推进；还缺的字段我会继续问你。"


# =====================================================================
# 第 3 节 · 解析与合并（已写好，读懂即可）
# =====================================================================
def _extract_message(raw: dict[str, Any]) -> dict[str, Any] | None:
    """从 OpenAI 兼容响应里取出 choices[0].message；结构不对返回 None。"""
    try:
        choices = raw.get("choices") or []
        message = choices[0].get("message")
        return message if isinstance(message, dict) else None
    except (AttributeError, IndexError, TypeError):
        return None


def _parse_call(
    call: dict[str, Any],
) -> tuple[str, dict[str, Any], str, str | None]:
    """把一次 tool_call 拆成 (name, args, call_id, error)。

    error 不为 None 时，args 一律为空字典；调用方把它包成 ToolResult 回喂模型。
    """
    if not isinstance(call, dict):
        return "", {}, "", "tool_call 格式错误"

    call_id = str(call.get("id") or "")
    function = call.get("function") or {}
    if not isinstance(function, dict):
        return "", {}, call_id, "tool_call.function 格式错误"

    name = str(function.get("name") or "")
    raw_args = function.get("arguments") or "{}"
    if not isinstance(raw_args, str):
        return name, {}, call_id, "arguments 必须是 JSON 字符串"

    try:
        args = json.loads(raw_args)
    except json.JSONDecodeError:
        return name, {}, call_id, "arguments 不是合法 JSON"

    if not isinstance(args, dict):
        return name, {}, call_id, "arguments 必须是 JSON 对象"

    return name, args, call_id, None


def _merge_patch(
    state: dict[str, Any],
    patch: dict[str, Any],
    new: dict[str, Any],
) -> None:
    """把工具返回的 patch 合并进“本地 state”和“累计 patch”。

    - profile / facts / pending 是字典：深度一层合并。
    - decisions 是列表：追加。
    - marketId / categoryId / step：直接覆盖。
    - 不在 PATCH_KEYS 里的字段：忽略（白名单）。
    """
    for key, value in new.items():
        if key not in PATCH_KEYS:
            continue

        if key in {"profile", "facts", "pending"} and isinstance(value, dict):
            current = state.get(key)
            if not isinstance(current, dict):
                current = {}
            state[key] = {**current, **value}

            existing = patch.get(key)
            if not isinstance(existing, dict):
                existing = {}
            patch[key] = {**existing, **value}
        elif key == "decisions" and isinstance(value, list):
            current = state.get("decisions")
            if not isinstance(current, list):
                current = []
            state["decisions"] = current + value
            patch["decisions"] = state["decisions"]
        else:
            state[key] = value
            patch[key] = value


def _tool_order(call: dict[str, Any]) -> int:
    """按 TOOL_ORDER 排序；未知工具排最后（它会拿到“未知工具”错误）。"""
    function = call.get("function") if isinstance(call, dict) else None
    name = str((function or {}).get("name") or "")
    return TOOL_ORDER.get(name, 99)


def _call_summary(call: Any) -> dict[str, Any]:
    """trace 用：把一次 tool_call 压成可读摘要。"""
    if not isinstance(call, dict):
        return {"raw": summarize(call, 100)}
    function = call.get("function")
    if not isinstance(function, dict):
        function = {}
    return {
        "id": call.get("id"),
        "name": function.get("name") or "",
        "args": summarize(function.get("arguments") or "", 200),
    }


def _guarded_response(
    payload: ChatRequest,
    state: dict[str, Any],
    reply: str,
    citations: list[Citation],
    patch: dict[str, Any],
    warnings: list[str],
    trace: Trace | None = None,
    finish_step: int | None = None,
) -> ChatResponse:
    """在线回复的统一出口：先过护栏，再组 ChatResponse。

    注意 state 传的是 runtime 合并后的本地 state，不是 payload.state：
    上一轮工具刚写入的预算/市场，也要算“有来源”。
    """
    checked = check_reply(
        reply,
        facts=payload.facts,
        state=state,
        message=payload.message,
        citations=citations,
    )
    if trace is not None:
        trace.event("guardrails", warnings=checked.warnings)

    response = ChatResponse(
        reply=checked.reply,
        state_patch=patch,
        citations=citations,
        finish_step=finish_step,
        warnings=[*warnings, *checked.warnings],
        mode="online",
    )
    if trace is not None:
        trace.event(
            "final",
            mode=response.mode,
            state_patch=response.state_patch,
            warnings=response.warnings,
        )
    return response


# =====================================================================
# 第 4 节 · run_chat：工具循环（你来写）
# =====================================================================
# 【输入】
#   payload   = ChatRequest（role/step/message/state/facts/history）
#   citations = 知识检索结果（本讲可以为空）
#   llm       = 模型适配器；None 时走真模型或离线
#   max_steps = 最多调几次模型（默认 6）
#   timeout   = 最多跑多少秒（默认 60）
#
# 【输出】
#   ChatResponse：reply / state_patch / citations / finish_step / warnings / mode
#
# 【手算一遍】
#   模型第 1 次返回 tool_calls: [select_market({"marketId":"DE"})]
#     → 执行工具 → ToolResult(ok=True, patch={"marketId":"DE"})
#     → 合并进 state 和 patch
#     → 追加 role:"tool" 消息
#   模型第 2 次返回 content:"好，德国。"
#     → 没有 tool_calls → 返回 ChatResponse(reply="好，德国。", state_patch={"marketId":"DE"})
#
# 【完整代码（照抄进下面的函数体，注意缩进 4 空格）】-------------------
#
#     citations = citations or []
#
#     if llm is None:
#         if not live_enabled():
#             return _offline(payload)
#         llm = _call_llm
#
#     state = dict(payload.state or {})
#     messages = build_messages(payload, citations)
#     patch: dict[str, Any] = {}
#     warnings: list[str] = []
#     started = time.monotonic()
#
#     for _ in range(max_steps):
#         if time.monotonic() - started > timeout:
#             warnings.append("工具循环超时，已按当前结果返回")
#             break
#
#         try:
#             raw = llm(messages, ALL_SCHEMAS)
#         except Exception:  # 模型失败必须降级，不能 500
#             return _offline(payload, "模型调用失败，已回退到离线规则")
#
#         message = _extract_message(raw)
#         if message is None:
#             return _offline(payload, "模型返回为空，已回退到离线规则")
#
#         tool_calls = message.get("tool_calls") or []
#         if not tool_calls:
#             reply = str(message.get("content") or "").strip()
#             return ChatResponse(
#                 reply=reply or _offline_reply(payload),
#                 state_patch=patch,
#                 citations=citations,
#                 finish_step=None,
#                 warnings=warnings,
#                 mode="online",
#             )
#
#         messages.append(message)
#
#         ordered = sorted(tool_calls, key=_tool_order)
#         for call in ordered:
#             name, args, call_id, parse_error = _parse_call(call)
#
#             if parse_error:
#                 result = ToolResult(ok=False, error=parse_error)
#             elif name not in TOOLS:
#                 result = ToolResult(ok=False, error=f"未知工具：{name}")
#             else:
#                 try:
#                     result = TOOLS[name](args, state)
#                 except Exception:  # 单个工具坏了不能拖垮整轮
#                     result = ToolResult(ok=False, error=f"工具执行失败：{name}")
#
#             if result.ok:
#                 _merge_patch(state, patch, result.patch)
#
#             messages.append(
#                 {
#                     "role": "tool",
#                     "tool_call_id": call_id,
#                     "content": json.dumps(asdict(result), ensure_ascii=False),
#                 }
#             )
#
#     warnings.append("达到最大工具轮次，已按当前结果返回")
#     return ChatResponse(
#         reply=_fallback_reply(payload),
#         state_patch=patch,
#         citations=citations,
#         finish_step=None,
#         warnings=warnings,
#         mode="online",
#     )

def run_chat(
    payload: ChatRequest,
    citations: list[Citation] | None = None,
    llm: LLMFunction | None = None,
    *,
    max_steps: int = MAX_STEPS,
    timeout: float = TIMEOUT_SECONDS,
    trace: Trace | None = None,
) -> ChatResponse:
    """跑一次带工具循环的对话。

    没有真 key / AGENT_MODE=offline 时直接返回离线模板；
    否则循环：模型 → tool_calls → 工具 → tool 消息 → 模型，直到结束。
    """
    citations = citations or []
    trace = trace or Trace()
    trace.event(
        "request",
        role=payload.role,
        step=payload.step,
        message=summarize(payload.message),
        state_keys=sorted(payload.state.keys()),
        history_count=len(payload.history),
    )

    if llm is None:
        if not live_enabled():
            result = _offline(payload)
            trace.event(
                "final",
                mode=result.mode,
                state_patch=result.state_patch,
                warnings=result.warnings,
            )
            return result
        llm = _call_llm

    state = dict(payload.state or {})
    messages = build_messages(payload, citations)
    patch: dict[str, Any] = {}
    warnings: list[str] = []
    finish_step: int | None = None
    started = time.monotonic()

    for index in range(max_steps):
        trace.event(
            "iteration",
            index=index + 1,
            elapsed=round(time.monotonic() - started, 3),
        )
        if time.monotonic() - started > timeout:
            warnings.append("工具循环超时，已按当前结果返回")
            trace.event("error", kind="timeout")
            break

        try:
            raw = llm(messages, ALL_SCHEMAS)
        except Exception as exc:  # noqa: BLE001 - 模型失败必须降级，不能 500
            trace.event("error", kind="llm_exception")
            status = getattr(exc, "code", None)
            if status == 429:
                warning = "模型限流，请稍后重试；本次已回退离线规则"
            elif status in (401, 403):
                warning = "模型鉴权失败，请检查服务端密钥；本次已回退离线规则"
            elif isinstance(status, int) and status >= 500:
                warning = "模型服务异常，本次已回退离线规则"
            else:
                warning = "模型调用失败，已回退到离线规则"
            result = _offline(payload, warning)
            trace.event(
                "final",
                mode=result.mode,
                state_patch=result.state_patch,
                warnings=result.warnings,
            )
            return result

        message = _extract_message(raw)
        if message is None:
            trace.event("error", kind="empty_response")
            result = _offline(payload, "模型返回为空，已回退到离线规则")
            trace.event(
                "final",
                mode=result.mode,
                state_patch=result.state_patch,
                warnings=result.warnings,
            )
            return result

        tool_calls = message.get("tool_calls") or []
        trace.event(
            "llm_response",
            index=index + 1,
            content=summarize(message.get("content") or ""),
            tool_calls=[_call_summary(call) for call in tool_calls],
        )

        if not tool_calls:
            reply = str(message.get("content") or "").strip()
            return _guarded_response(
                payload,
                state,
                reply or _offline_reply(payload),
                citations,
                patch,
                warnings,
                trace=trace,
                finish_step=finish_step,
            )

        messages.append(message)

        ordered = sorted(tool_calls, key=_tool_order)
        for call in ordered:
            name, args, call_id, parse_error = _parse_call(call)
            tool_started = time.monotonic()

            if parse_error:
                result = ToolResult(ok=False, error=parse_error)
            elif name not in TOOLS:
                result = ToolResult(ok=False, error=f"未知工具：{name}")
            else:
                try:
                    result = TOOLS[name](args, state)
                except Exception:  # noqa: BLE001 - 单个工具坏了不能拖垮整轮
                    result = ToolResult(ok=False, error=f"工具执行失败：{name}")

            # 数字来源闸：模型可以把用户说过的数字整理成候选，但不能凭空
            # 给预算。用户消息、facts、已确认 state 里都没有的预算，直接拦掉。
            if result.ok and name == "update_profile":
                profile_patch = result.patch.get("profile")
                if isinstance(profile_patch, dict) and "budget" in profile_patch:
                    allowed = sourced_numbers(payload.facts, state, payload.message)
                    if not is_sourced(profile_patch["budget"], allowed):
                        rest = {
                            key: value
                            for key, value in profile_patch.items()
                            if key != "budget"
                        }
                        warnings.append("拦截未溯源预算候选：预算没有出现在用户消息或已确认资料里")
                        result = (
                            ToolResult(ok=True, patch={"profile": rest})
                            if rest
                            else ToolResult(ok=False, error="预算缺少来源，未写入候选")
                        )

            trace.event(
                "tool_result",
                name=name,
                args=args,
                ok=result.ok,
                patch=result.patch,
                pending=result.pending,
                error=result.error,
                elapsed=round(time.monotonic() - tool_started, 3),
            )

            if result.ok:
                _merge_patch(state, patch, result.patch)
                # finish_step 表示“刚完成的是第几步”，不是下一步编号。
                # 前端只在 finish_step == 当前 step 时前进一步，避免跳步。
                if name == "mark_step_done":
                    finished = args.get("step")
                    if isinstance(finished, int) and not isinstance(finished, bool):
                        finish_step = finished

            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": call_id,
                    "content": json.dumps(asdict(result), ensure_ascii=False),
                }
            )

    warnings.append("达到最大工具轮次，已按当前结果返回")
    return _guarded_response(
        payload,
        state,
        _fallback_reply(),
        citations,
        patch,
        warnings,
        trace=trace,
        finish_step=finish_step,
    )

# =====================================================================
# 第 5 节 · 自检（闭卷）
# =====================================================================
# 1. 为什么 messages.append(message) 不能省？省了下一次请求会发生什么？
# 2. 为什么工具要按 TOOL_ORDER 排序，而不是相信模型按顺序返回？
# 3. 为什么工具失败要包成 ToolResult 回喂模型，而不是直接抛 500？
# 4. 为什么 state 要拷贝一份，不能直接改 payload.state？
# 5. 达到 max_steps 时，为什么还要把 patch 一起返回？
#
# 先自己写一遍，答案见第 3 讲讲解。
