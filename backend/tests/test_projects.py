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
