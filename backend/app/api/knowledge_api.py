"""POST /api/knowledge — BM25 evidence retrieval."""

from __future__ import annotations

from fastapi import APIRouter

from ..knowledge import search
from ..models import KnowledgeItem, KnowledgeRequest, KnowledgeResponse

router = APIRouter(prefix="/api", tags=["knowledge"])


@router.post("/knowledge", response_model=KnowledgeResponse)
def knowledge(payload: KnowledgeRequest) -> KnowledgeResponse:
    items = search(
        payload.query,
        market_id=payload.marketId,
        category_id=payload.categoryId,
        top_k=payload.top_k,
    )
    return KnowledgeResponse(items=[KnowledgeItem(**item) for item in items])
