from fastapi.testclient import TestClient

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
