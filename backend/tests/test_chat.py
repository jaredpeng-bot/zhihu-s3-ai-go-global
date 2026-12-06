"""POST /api/chat 的接线测试。

验证三件事：
  1. 路由是薄的：prompt / LLM 调用不在 chat.py；
  2. 知识检索结果真的传进了 runtime；
  3. 离线模式返回 200 + mode=offline，不 500。
"""

from fastapi.testclient import TestClient

from app.main import app
from app.models import ChatResponse


def _payload():
    return {
        "role": "planner",
        "step": 1,
        "message": "我预算 5 万，兼职做",
        "state": {},
        "facts": {},
        "history": [],
    }


def test_chat_offline_returns_template():
    with TestClient(app) as client:
        response = client.post("/api/chat", json=_payload())

    assert response.status_code == 200
    data = response.json()
    assert data["mode"] == "offline"
    assert data["mode_reason"] == "not_configured"
    assert data["reply"]
    assert data["state_patch"] == {}
    assert data["actions"] == []
    assert isinstance(data["warnings"], list)


def test_chat_passes_citations_to_runtime(monkeypatch):
    captured = {}

    def fake_run_chat(payload, citations):
        captured["citations"] = citations
        return ChatResponse(reply="ok", mode="offline")

    def fake_search(*args, **kwargs):
        return [
            {
                "id": "zh-001",
                "title": "德国宠物用品合规",
                "snippet": "……",
                "url": "https://www.zhihu.com/question/1",
                "date": "2026-11-20",
                "grade": "B",
                "score": 0.82,
            }
        ]

    monkeypatch.setattr("app.api.chat.run_chat", fake_run_chat)
    monkeypatch.setattr("app.api.chat.search", fake_search)

    with TestClient(app) as client:
        response = client.post("/api/chat", json=_payload())

    assert response.status_code == 200
    assert len(captured["citations"]) == 1
    citation = captured["citations"][0]
    assert citation.id == "zh-001"
    assert citation.url == "https://www.zhihu.com/question/1"


def test_chat_unexpected_error_falls_back_offline(monkeypatch):
    def boom(*args, **kwargs):
        raise RuntimeError("boom")

    monkeypatch.setattr("app.api.chat.run_chat", boom)

    with TestClient(app) as client:
        response = client.post("/api/chat", json=_payload())

    assert response.status_code == 200
    data = response.json()
    assert data["mode"] == "offline"
    assert data["warnings"]
