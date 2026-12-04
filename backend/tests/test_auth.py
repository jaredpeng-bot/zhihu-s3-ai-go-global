from fastapi.testclient import TestClient

from app.main import app


def test_oauth_disabled_by_default():
    with TestClient(app) as client:
        me = client.get("/api/auth/me")
        assert me.status_code == 200
        assert me.json()["oauth_enabled"] is False
        assert me.json()["user"] is None
        start = client.get("/api/auth/zhihu/start", follow_redirects=False)
        assert start.status_code == 503
