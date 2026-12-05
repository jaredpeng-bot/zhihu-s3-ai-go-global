"""POST /api/chat — 薄路由：知识检索 + runtime。

第 3 讲之后，prompt、工具循环、降级都在 app.agent.runtime。
本文件只做三件事：

  1. 从请求里取 marketId / categoryId（过滤知识库用）
  2. 用 BM25 检索 citations
  3. 调 run_chat(payload, citations)

不要再把 prompt / LLM 调用写回这里——那是 runtime 的职责。
"""

from __future__ import annotations

from fastapi import APIRouter

from ..agent.runtime import offline_chat, run_chat
from ..knowledge import search
from ..models import ChatRequest, ChatResponse, Citation

router = APIRouter(prefix="/api", tags=["chat"])


@router.post("/chat", response_model=ChatResponse)
def chat(payload: ChatRequest) -> ChatResponse:
    market_id = payload.state.get("marketId") or payload.facts.get("marketId")
    category_id = payload.state.get("categoryId") or payload.facts.get("categoryId")

    try:
        items = search(
            payload.message,
            market_id=market_id,
            category_id=category_id,
            top_k=3,
        )
        citations = [Citation(**item) for item in items]
    except Exception:  # noqa: BLE001 - 知识库坏了也不能让聊天 500
        citations = []

    try:
        return run_chat(payload, citations)
    except Exception:  # noqa: BLE001 - 最后一道兜底，聊天不能 500
        return offline_chat(payload, "对话服务异常，已回退到离线规则")
