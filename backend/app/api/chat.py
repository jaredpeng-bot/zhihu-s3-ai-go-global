"""POST /api/chat.

MVP: one LLM call + knowledge citations; no tool loop yet. The response shape is
stable so B can integrate now, and A can add tools/guardrails behind the same API.
When no key / AGENT_MODE=offline, return a template and mark mode=offline.
"""

from __future__ import annotations

import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from fastapi import APIRouter

from ..config import AGENT_MODE, LLM_API_KEY, LLM_BASE_URL, LLM_MODEL
from ..knowledge import search
from ..models import ChatRequest, ChatResponse, Citation

router = APIRouter(prefix="/api", tags=["chat"])

ROLE_NAMES = {
    "planner": "规划师",
    "boss": "总管",
    "sales": "业务员",
    "ops": "运营",
}

SYSTEM_PROMPT = """你是外贸新手工作台里的{role}。
要求：
1. 中文、短句；最多给 3 个下一步动作。
2. 只引用用户 facts / state 里已有的数字；没有就说“需核验”，绝不编价格、关税、认证费用、市场规模。
3. 不承诺出单、不保证通过认证、不说“最低价/包过/100%”。
4. 需要知乎证据时，只使用系统提供的 citations；没有引用就不要说“知乎说”。
5. 用户信息不完整时，先问一个最关键的问题，不要一次问五个。
"""

OFFLINE_REPLY = {
    "planner": "我先按你已填的信息记下。当前是离线规则模式：请补充预算、可投入时间和风险偏好，我再给你排下一步。",
    "boss": "当前是离线规则模式。你可以先看“今日关键”里的三件事；需要我判断时，把具体问题发我。",
    "sales": "当前是离线规则模式。先确认供应商的 MOQ、样品价和交期；报价数字需你核验后再用。",
    "ops": "当前是离线规则模式。先锁定目标市场与品类，再决定发什么内容；未核实的信息不外发。",
}


def _offline(payload: ChatRequest) -> ChatResponse:
    return ChatResponse(
        reply=OFFLINE_REPLY.get(payload.role, OFFLINE_REPLY["planner"]),
        state_patch={},
        citations=[],
        finish_step=None,
        warnings=["当前为离线规则模式，未调用模型"],
        mode="offline",
    )


def _live(payload: ChatRequest, citations: list[Citation]) -> ChatResponse | None:
    if AGENT_MODE != "live" or not LLM_API_KEY or not LLM_BASE_URL or not LLM_MODEL:
        return None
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
    body = json.dumps(
        {
            "model": LLM_MODEL,
            "temperature": 0.3,
            "max_tokens": 600,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT.format(role=ROLE_NAMES[payload.role])},
                {"role": "user", "content": user_content},
            ],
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
    try:
        with urlopen(request, timeout=45) as response:
            data = json.loads(response.read().decode("utf-8"))
        reply = (data.get("choices") or [{}])[0].get("message", {}).get("content", "").strip()
    except (HTTPError, URLError, TimeoutError, ValueError, KeyError):
        return None
    if not reply:
        return None
    return ChatResponse(
        reply=reply,
        state_patch={},
        citations=citations,
        finish_step=None,
        warnings=[],
        mode="online",
    )


@router.post("/chat", response_model=ChatResponse)
def chat(payload: ChatRequest) -> ChatResponse:
    market_id = payload.state.get("marketId") or payload.facts.get("marketId")
    category_id = payload.state.get("categoryId") or payload.facts.get("categoryId")
    items = search(
        payload.message,
        market_id=market_id,
        category_id=category_id,
        top_k=3,
    )
    citations = [Citation(**item) for item in items]
    live = _live(payload, citations)
    return live if live else _offline(payload)
