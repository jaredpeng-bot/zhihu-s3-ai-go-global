from datetime import datetime, timedelta
from http.cookies import SimpleCookie
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from app.api import auth
from app.db import db_session
from app.main import app


def _enable_oauth(monkeypatch: pytest.MonkeyPatch, *, secure: bool = False) -> None:
    monkeypatch.setattr(auth, "OAUTH_ENABLED", True)
    monkeypatch.setattr(auth, "SECURE_COOKIES", secure)
    monkeypatch.setattr(auth, "ZHIHU_APP_ID", "test-app-id")
    monkeypatch.setattr(auth, "ZHIHU_APP_KEY", "test-app-key")
    monkeypatch.setattr(
        auth,
        "ZHIHU_REDIRECT_URI",
        "https://app.example.com/api/auth/zhihu/callback",
    )


def _mock_provider(monkeypatch: pytest.MonkeyPatch, *, uid: str = "zhihu-user-1") -> None:
    monkeypatch.setattr(auth, "_exchange_code", lambda code: ("server-only-token", 3600))
    monkeypatch.setattr(
        auth,
        "_fetch_user",
        lambda token: {
            "uid": uid,
            "hash_id": "test-hash",
            "fullname": "测试用户",
            "avatar_path": "https://example.com/avatar.jpg",
        },
    )


def _start(client: TestClient):
    response = client.get("/api/auth/zhihu/start", follow_redirects=False)
    assert response.status_code == 302
    return response


def _callback(client: TestClient):
    return client.get(
        "/api/auth/zhihu/callback?code=test-authorization-code",
        follow_redirects=False,
    )


def test_oauth_disabled_by_default():
    with TestClient(app) as client:
        me = client.get("/api/auth/me")
        assert me.status_code == 200
        assert me.json()["oauth_enabled"] is False
        assert me.json()["user"] is None
        start = client.get("/api/auth/zhihu/start", follow_redirects=False)
        assert start.status_code == 503


def test_oauth_start_sets_transaction_cookie_on_actual_redirect(monkeypatch):
    _enable_oauth(monkeypatch, secure=True)
    with TestClient(app) as client:
        response = _start(client)

    location = urlparse(response.headers["location"])
    assert location.scheme == "https"
    assert location.netloc == "openapi.zhihu.com"
    assert location.path == "/authorize"
    assert parse_qs(location.query) == {
        "redirect_uri": ["https://app.example.com/api/auth/zhihu/callback"],
        "app_id": ["test-app-id"],
        "response_type": ["code"],
    }

    cookie = SimpleCookie()
    cookie.load(response.headers["set-cookie"])
    transaction = cookie[auth.OAUTH_TX_COOKIE]
    assert transaction.value
    assert transaction["httponly"]
    assert transaction["secure"]
    assert transaction["samesite"].lower() == "lax"
    assert transaction["path"] == "/"
    assert transaction["max-age"] == str(auth.OAUTH_TX_MAX_AGE)
    with db_session() as conn:
        assert conn.execute(
            "SELECT 1 FROM oauth_state WHERE state = ?", (transaction.value,)
        ).fetchone()


def test_oauth_callback_confirm_me_and_logout(monkeypatch):
    _enable_oauth(monkeypatch)
    _mock_provider(monkeypatch)
    with TestClient(app) as client:
        transaction = _start(client).cookies[auth.OAUTH_TX_COOKIE]
        callback = _callback(client)
        assert callback.status_code == 302
        assert callback.headers["location"] == "/?oauth=confirm"
        assert "server-only-token" not in callback.text

        pending = client.get("/api/auth/me")
        assert pending.status_code == 200
        assert pending.json()["user"] is None
        assert pending.json()["pending"]["zhihuUid"] == "zhihu-user-1"

        confirmed = client.post("/api/auth/zhihu/confirm", json={"action": "link_current"})
        assert confirmed.status_code == 200
        assert confirmed.json()["user"]["name"] == "测试用户"
        assert confirmed.json()["project"]["ownerType"] == "user"
        assert "server-only-token" not in confirmed.text
        assert client.cookies[auth.SESSION_COOKIE]
        assert client.cookies["project_id"] == confirmed.json()["project"]["id"]
        assert auth.OAUTH_TX_COOKIE not in client.cookies

        me = client.get("/api/auth/me")
        assert me.json()["user"]["zhihuUid"] == "zhihu-user-1"
        assert me.json()["pending"] is None
        assert me.json()["project"]["id"] == confirmed.json()["project"]["id"]

        replay = client.get(
            "/api/auth/zhihu/callback?code=test-authorization-code",
            headers={"Cookie": f"{auth.OAUTH_TX_COOKIE}={transaction}"},
            follow_redirects=False,
        )
        assert replay.status_code == 400
        assert replay.json()["detail"]["code"] == "OAUTH_STATE_INVALID"

        logout = client.post("/api/auth/logout")
        assert logout.status_code == 200
        assert auth.SESSION_COOKIE not in client.cookies
        assert client.get("/api/auth/me").json()["user"] is None

        _start(client)
        assert _callback(client).status_code == 302
        restored = client.post(
            "/api/auth/zhihu/confirm", json={"action": "load_existing"}
        )
        assert restored.status_code == 200
        assert restored.json()["project"]["id"] == confirmed.json()["project"]["id"]
        assert client.post("/api/auth/logout").status_code == 200

    with db_session() as conn:
        user = conn.execute(
            "SELECT id FROM users WHERE zhihu_uid = 'zhihu-user-1'"
        ).fetchone()
        assert user
        assert conn.execute(
            "SELECT COUNT(*) FROM sessions WHERE user_id = ?", (user["id"],)
        ).fetchone()[0] == 0


def test_oauth_cancel_discards_pending_session(monkeypatch):
    _enable_oauth(monkeypatch)
    _mock_provider(monkeypatch, uid="zhihu-user-cancel")
    with TestClient(app) as client:
        _start(client)
        assert _callback(client).status_code == 302
        cancelled = client.post("/api/auth/zhihu/confirm", json={"action": "cancel"})
        assert cancelled.status_code == 200
        assert cancelled.json() == {"ok": True}
        assert auth.OAUTH_TX_COOKIE not in client.cookies
        assert auth.SESSION_COOKIE not in client.cookies
        assert client.get("/api/auth/me").json()["pending"] is None

    with db_session() as conn:
        user = conn.execute(
            "SELECT id FROM users WHERE zhihu_uid = 'zhihu-user-cancel'"
        ).fetchone()
        assert user
        assert conn.execute(
            "SELECT COUNT(*) FROM sessions WHERE user_id = ?", (user["id"],)
        ).fetchone()[0] == 0


def test_oauth_expired_transaction_never_calls_provider(monkeypatch):
    _enable_oauth(monkeypatch)
    monkeypatch.setattr(
        auth,
        "_exchange_code",
        lambda code: pytest.fail("expired transaction must not call the provider"),
    )
    with TestClient(app) as client:
        _start(client)
        transaction = client.cookies[auth.OAUTH_TX_COOKIE]
        expired = (datetime.now().astimezone() - timedelta(minutes=11)).isoformat(
            timespec="seconds"
        )
        with db_session() as conn:
            conn.execute(
                "UPDATE oauth_state SET created_at = ? WHERE state = ?",
                (expired, transaction),
            )
            conn.commit()
        callback = _callback(client)
        assert callback.status_code == 400
        assert callback.json()["detail"]["code"] == "OAUTH_STATE_EXPIRED"


def test_oauth_callback_requires_code_and_transaction(monkeypatch):
    _enable_oauth(monkeypatch)
    with TestClient(app) as client:
        missing_code = client.get("/api/auth/zhihu/callback", follow_redirects=False)
        assert missing_code.status_code == 400
        assert missing_code.json()["detail"]["code"] == "OAUTH_CALLBACK_INVALID"

        _start(client)
        del client.cookies[auth.OAUTH_TX_COOKIE]
        missing_transaction = client.get(
            "/api/auth/zhihu/callback?code=test-authorization-code",
            follow_redirects=False,
        )
        assert missing_transaction.status_code == 400
        assert missing_transaction.json()["detail"]["code"] == "OAUTH_CALLBACK_INVALID"


# =====================================================================
# C01 · 绑定/载入前后，完整项目内容必须保持
# =====================================================================


RICH_STATE = {
    "version": 2,
    "profile": {"budget": 50000, "time": "part", "risk": "low"},
    "memory": {
        "dialogue_history": [
            {"actor": "user", "text": f"脱敏对话 {index}"}
            for index in range(1, 7)
        ],
        "known": ["budget", "time"],
    },
    "rooms": [
        {
            "id": "planner",
            "messages": [
                {"actor": "user", "text": "先看看德国"},
                {"actor": "planner", "text": "德国可以，但要先核验认证。"},
            ],
        }
    ],
    "logs": [
        {"date": "2026-12-06", "actor": "测试用户", "action": f"脱敏日志 {index}"}
        for index in range(1, 7)
    ],
    "ideas": {"raw": "想法1\n想法2\n想法3\n想法4", "tags": ["脱敏"]},
    "orders": [
        {
            "id": "ORD-TEST-01",
            "customerId": "c1",
            "supplierId": "s1",
            "buyer": "脱敏客户",
            "quote": {"price": 4.65, "qty": 500, "fx": 7.2},
            "sample": True,
        }
    ],
    "uiV2": {
        "onboarding": {
            "entryAnswered": True,
            "experience": "new",
            "status": "in_progress",
            "completedAt": None,
        },
        "notificationMeta": {
            "profile-missing:c1": {
                "readAt": "2026-12-06T18:00:00+08:00",
                "manualDoneAt": None,
                "manualDoneReason": "",
            }
        },
    },
}


def test_link_current_preserves_full_project_state(monkeypatch):
    _enable_oauth(monkeypatch)
    _mock_provider(monkeypatch)
    assert len(RICH_STATE["memory"]["dialogue_history"]) == 6
    assert len(RICH_STATE["logs"]) == 6
    assert len(RICH_STATE["ideas"]["raw"].splitlines()) == 4
    assert len(RICH_STATE["orders"]) == 1

    with TestClient(app) as client:
        created = client.post("/api/projects", json={"state": RICH_STATE})
        assert created.status_code == 200
        project = created.json()
        original_version = project["version"]
        with db_session() as conn:
            before_row = conn.execute(
                "SELECT state_json FROM projects WHERE id = ?", (project["id"],)
            ).fetchone()
        before_state_json = before_row["state_json"]

        _start(client)
        assert _callback(client).status_code == 302
        confirmed = client.post("/api/auth/zhihu/confirm", json={"action": "link_current"})
        assert confirmed.status_code == 200
        assert confirmed.json()["project"]["id"] == project["id"]
        assert confirmed.json()["project"]["ownerType"] == "user"

        current = client.get("/api/projects/current")
        assert current.status_code == 200
        assert current.json()["state"] == RICH_STATE
        assert current.json()["version"] == original_version
        assert current.json()["updatedAt"] >= project["updatedAt"]
        with db_session() as conn:
            after_row = conn.execute(
                "SELECT state_json FROM projects WHERE id = ?", (project["id"],)
            ).fetchone()
        assert after_row["state_json"] == before_state_json

        # 退出后重新登录，选择载入已有项目，数据库原文仍然一致。
        assert client.post("/api/auth/logout").status_code == 200
        _start(client)
        assert _callback(client).status_code == 302
        restored = client.post(
            "/api/auth/zhihu/confirm", json={"action": "load_existing"}
        )
        assert restored.status_code == 200
        assert restored.json()["project"]["id"] == project["id"]
        assert client.get("/api/projects/current").json()["state"] == RICH_STATE
        with db_session() as conn:
            restored_row = conn.execute(
                "SELECT state_json FROM projects WHERE id = ?", (project["id"],)
            ).fetchone()
        assert restored_row["state_json"] == before_state_json


def test_cancel_does_not_touch_project_state(monkeypatch):
    _enable_oauth(monkeypatch)
    _mock_provider(monkeypatch)
    with TestClient(app) as client:
        project = client.post(
            "/api/projects", json={"state": {"step": 2, "uiV2": {"demo": True}}}
        ).json()
        _start(client)
        assert _callback(client).status_code == 302
        cancelled = client.post("/api/auth/zhihu/confirm", json={"action": "cancel"})
        assert cancelled.status_code == 200
        current = client.get("/api/projects/current")
        assert current.status_code == 200
        assert current.json()["state"] == {"step": 2, "uiV2": {"demo": True}}
        assert current.json()["id"] == project["id"]
