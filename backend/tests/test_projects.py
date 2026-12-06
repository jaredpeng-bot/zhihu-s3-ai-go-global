import threading

from fastapi.testclient import TestClient

from app.api import projects
from app.db import db_session
from app.main import app


def test_project_lifecycle_and_code_resume():
    with TestClient(app) as client:
        created = client.post(
            "/api/projects",
            json={"state": {"profile": {"budget": 50000}, "step": 1}},
        )
        assert created.status_code == 200
        project = created.json()
        assert project["code"]
        assert len(project["code"]) == 6
        assert client.get("/api/projects/current").status_code == 200

        saved = client.put(
            f"/api/projects/{project['id']}",
            json={"state": {"profile": {"budget": 60000}, "step": 2}, "base_version": 1},
        )
        assert saved.status_code == 200
        assert saved.json()["version"] == 2

        conflict = client.put(
            f"/api/projects/{project['id']}",
            json={"state": {"step": 3}, "base_version": 1},
        )
        assert conflict.status_code == 409
        assert conflict.json()["detail"]["code"] == "VERSION_CONFLICT"

    # A fresh browser resumes by project code and shares the same state.
    with TestClient(app) as other:
        resumed = other.post("/api/projects/resume", json={"code": project["code"]})
        assert resumed.status_code == 200
        assert resumed.json()["state"]["profile"]["budget"] == 60000
        assert other.get("/api/projects/current").status_code == 200


def test_concurrent_save_same_base_version_has_exactly_one_winner(monkeypatch):
    with TestClient(app) as creator:
        created = creator.post("/api/projects", json={"state": {"step": 1}})
        assert created.status_code == 200
        project = created.json()

    # Force both requests to read version 1 before either UPDATE. This makes the
    # race deterministic instead of relying on thread timing by chance.
    barrier = threading.Barrier(2)
    original_get = projects._get
    local = threading.local()

    def synchronized_get(conn, project_id):
        row = original_get(conn, project_id)
        if not getattr(local, "version_read", False):
            local.version_read = True
            barrier.wait(timeout=10)
        return row

    monkeypatch.setattr(projects, "_get", synchronized_get)
    responses = []
    errors = []

    def save(step: int):
        try:
            with TestClient(app) as client:
                response = client.put(
                    f"/api/projects/{project['id']}",
                    headers={"Cookie": f"project_id={project['id']}"},
                    json={"state": {"step": step}, "base_version": 1},
                )
                responses.append((step, response.status_code, response.json()))
        except Exception as exc:  # noqa: BLE001 - surface worker failures in assertions
            errors.append(exc)

    threads = [threading.Thread(target=save, args=(step,)) for step in (2, 3)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=15)

    assert not errors
    assert len(responses) == 2
    assert sorted(status for _, status, _ in responses) == [200, 409]
    conflict = next(body for _, status, body in responses if status == 409)
    assert conflict["detail"]["code"] == "VERSION_CONFLICT"
    assert conflict["detail"]["latest"]["version"] == 2
    winner_step = next(step for step, status, _ in responses if status == 200)

    with db_session() as conn:
        row = conn.execute(
            "SELECT version, state_json FROM projects WHERE id = ?", (project["id"],)
        ).fetchone()
        assert row["version"] == 2
        assert f'"step": {winner_step}' in row["state_json"]


# =====================================================================
# C03 · V3 新字段的保存、恢复与 409 latest
# =====================================================================


V3_STATE = {
    "version": 2,
    "uiV2": {
        "onboarding": {
            "entryAnswered": True,
            "experience": "new",
            "status": "in_progress",
            "marketConfirmed": True,
            "categoryConfirmed": True,
            "completedAt": None,
        },
        "notificationMeta": {
            "quote-missing:c1": {
                "readAt": "2026-12-06T18:00:00+08:00",
                "manualDoneAt": None,
                "manualDoneReason": "",
            }
        },
        "costSource": "脱敏测试输入，不代表真实报价",
    },
    "facts": {
        "context": {
            "entityType": "order",
            "entityId": "ORD-1",
            "summary": "脱敏示例订单 · 待报价",
            "provenance": "示例",
            "relatedIds": ["c1", "s1"],
        }
    },
    "rooms": [
        {
            "id": 'v3:["customer","c1","sales"]',
            "name": "sales",
            "members": ["sales"],
            "messages": [{"actor": "user", "text": "这个客户怎么报价？"}],
            "decisions": [],
            "entityType": "customer",
            "entityId": "c1",
        }
    ],
    "customers": [{"id": "c1", "name": "脱敏客户", "sample": True}],
    "suppliers": [{"id": "s1", "name": "脱敏供应商", "sample": True}],
    "orders": [{"id": "ORD-1", "customerId": "c1", "supplierId": "s1"}],
}


def test_v3_fields_round_trip_conflict_and_resume():
    with TestClient(app) as client:
        project = client.post("/api/projects", json={"state": V3_STATE}).json()

        completed = {
            **V3_STATE,
            "uiV2": {
                **V3_STATE["uiV2"],
                "onboarding": {
                    **V3_STATE["uiV2"]["onboarding"],
                    "status": "completed",
                    "completedAt": "2026-12-06T19:00:00+08:00",
                },
            },
        }
        saved = client.put(
            f"/api/projects/{project['id']}",
            json={"state": completed, "base_version": project["version"]},
        )
        assert saved.status_code == 200
        assert saved.json()["version"] == project["version"] + 1

        conflict = client.put(
            f"/api/projects/{project['id']}",
            json={"state": V3_STATE, "base_version": project["version"]},
        )
        assert conflict.status_code == 409
        latest = conflict.json()["detail"]["latest"]
        assert latest["state"] == completed
        assert latest["state"]["uiV2"]["onboarding"]["status"] == "completed"
        assert latest["state"]["rooms"][0]["entityType"] == "customer"
        assert latest["state"]["rooms"][0]["entityId"] == "c1"
        assert latest["state"]["facts"]["context"]["relatedIds"] == ["c1", "s1"]
        assert latest["state"]["orders"][0]["customerId"] == "c1"

    with TestClient(app) as other:
        resumed = other.post("/api/projects/resume", json={"code": project["code"]})
        assert resumed.status_code == 200
        state = resumed.json()["state"]
        assert state == completed
        assert state["uiV2"]["notificationMeta"]["quote-missing:c1"]["readAt"]
        assert state["rooms"][0]["id"] == 'v3:["customer","c1","sales"]'
        assert state["rooms"][0]["messages"][0]["text"] == "这个客户怎么报价？"
        assert state["facts"]["context"]["provenance"] == "示例"
        assert state["orders"][0]["supplierId"] == "s1"
