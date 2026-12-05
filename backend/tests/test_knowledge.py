import json

import pytest
from fastapi.testclient import TestClient

from app import knowledge
from app.main import app


@pytest.fixture(autouse=True)
def _restore_knowledge():
    """每个用例结束后恢复真实 knowledge.json，避免临时索引污染后续测试。"""
    yield
    knowledge.reload()


def test_empty_knowledge_returns_empty(tmp_path):
    empty = tmp_path / "empty.json"
    empty.write_text("[]", encoding="utf-8")

    with TestClient(app) as client:
        # lifespan 会先加载真实 data/knowledge.json；这里再换成空索引
        knowledge.reload(empty)
        response = client.post("/api/knowledge", json={"query": "德国 REACH"})

    assert response.status_code == 200
    assert response.json()["items"] == []


def test_bm25_hit_and_market_filter(tmp_path):
    rows = [
        {
            "id": "zh-1",
            "query": "德国 宠物用品 REACH",
            "title": "宠物用品出口德国需要哪些认证",
            "snippet": "德国宠物用品需要满足 REACH 等合规要求，具体以官方为准。",
            "url": "https://www.zhihu.com/question/1",
            "source": "zhihu",
            "date": "2026-11-20",
            "grade": "B",
            "marketId": "DE",
            "categoryId": "pet-leash",
            "tags": ["合规", "REACH"],
            "fetchedAt": "2026-12-04T10:00:00+08:00",
        }
    ]
    path = tmp_path / "knowledge.json"
    path.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    knowledge.reload(path)

    hits = knowledge.search("德国 REACH 认证", market_id="DE", top_k=3)
    assert hits and hits[0]["id"] == "zh-1"
    assert knowledge.search("德国 REACH", market_id="US") == []
