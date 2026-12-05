from fastapi.testclient import TestClient

from app.main import app


def test_health():
    with TestClient(app) as client:
        response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["ok"] is True
    assert data["db"] == "ok"
    assert data["llm"] in ("online", "offline")
    assert isinstance(data["llm_configured"], bool)
