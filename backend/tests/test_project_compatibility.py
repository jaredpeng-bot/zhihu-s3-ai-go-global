import json
from copy import deepcopy
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app

FIXTURES = json.loads(
    (Path(__file__).parent / "fixtures" / "project_state_compatibility.json").read_text(
        encoding="utf-8"
    )
)
NEW_FIELDS = (
    "quoteDrafts",
    "orders",
    "rooms",
)


def create_project(client: TestClient, state: dict) -> dict:
    response = client.post("/api/projects", json={"state": state})
    assert response.status_code == 200
    return response.json()


def save_project(client: TestClient, project: dict, state: dict, base_version: int):
    return client.put(
        f"/api/projects/{project['id']}",
        json={"state": state, "base_version": base_version},
    )


def resume_project(code: str) -> dict:
    with TestClient(app) as browser:
        response = browser.post("/api/projects/resume", json={"code": code})
        assert response.status_code == 200
        return response.json()


@pytest.mark.parametrize("case_name", ["legacyState", "mixedState"])
def test_legacy_and_mixed_states_round_trip_without_backend_migration(case_name):
    original = FIXTURES[case_name]
    with TestClient(app) as browser:
        project = create_project(browser, original)
        assert project["state"] == original

    resumed = resume_project(project["code"])
    assert resumed["state"] == original
    if case_name == "legacyState":
        assert "workspace" not in resumed["state"]
        assert resumed["state"]["profile"]["budget"] is None
        assert resumed["state"]["marketId"] is None
    else:
        onboarding = resumed["state"]["workspace"]["uiV2"]["onboarding"]
        assert onboarding["entryAnswered"] is False
        assert onboarding["status"] == "not_started"
        message = resumed["state"]["workspace"]["rooms"][0]["messages"][0]
        assert "mode" not in message


def test_draft_product_chain_survives_repeat_cross_browser_resume():
    original = FIXTURES["newDraftState"]
    with TestClient(app) as browser:
        project = create_project(browser, original)

    first = resume_project(project["code"])
    second = resume_project(project["code"])
    assert first["state"] == original
    assert second["state"] == original

    workspace = second["state"]["workspace"]
    assert [item["id"] for item in workspace["uiV2"]["products"]] == [
        "sample-product-1",
        "sample-product-2",
    ]
    assert workspace["orders"][0]["productId"] == "sample-product-1"
    assert workspace["orders"][1]["productId"] is None
    assert workspace["uiV2"]["productSuppliers"][1]["productId"] == "sample-product-missing"
    message = workspace["rooms"][0]["messages"][0]
    assert message["mode"] == "offline"
    assert message["generatedAt"] == "2026-01-01T00:00:00Z"


def test_stale_legacy_client_conflict_cannot_overwrite_new_fields():
    legacy = deepcopy(FIXTURES["legacyState"])
    new_state = deepcopy(FIXTURES["newDraftState"])
    with TestClient(app) as legacy_browser:
        project = create_project(legacy_browser, legacy)

        with TestClient(app) as new_browser:
            resumed = new_browser.post(
                "/api/projects/resume", json={"code": project["code"]}
            ).json()
            upgraded = save_project(
                new_browser, resumed, new_state, resumed["version"]
            )
            assert upgraded.status_code == 200

        legacy["step"] = 3
        conflict = save_project(legacy_browser, project, legacy, project["version"])
        assert conflict.status_code == 409
        detail = conflict.json()["detail"]
        assert detail["code"] == "VERSION_CONFLICT"
        assert detail["latest"]["state"] == new_state

    assert resume_project(project["code"])["state"] == new_state


def test_latest_legacy_client_must_not_silently_drop_new_fields():
    legacy = deepcopy(FIXTURES["legacyState"])
    new_state = deepcopy(FIXTURES["newDraftState"])
    with TestClient(app) as legacy_browser:
        project = create_project(legacy_browser, legacy)

        with TestClient(app) as new_browser:
            resumed = new_browser.post(
                "/api/projects/resume", json={"code": project["code"]}
            ).json()
            upgraded = save_project(
                new_browser, resumed, new_state, resumed["version"]
            )
            assert upgraded.status_code == 200
            latest_version = upgraded.json()["version"]

        # Reproduce an old page that obtained the latest version but still submits
        # its old state shape. This is not a stale-base_version conflict.
        current = legacy_browser.get("/api/projects/current").json()
        assert current["version"] == latest_version
        legacy["step"] = 3
        saved = save_project(legacy_browser, current, legacy, latest_version)

        if saved.status_code == 409:
            protected = saved.json()["detail"]["latest"]["state"]
        else:
            assert saved.status_code == 200
            protected = resume_project(project["code"])["state"]

    workspace = protected.get("workspace", {})
    for field in NEW_FIELDS:
        assert workspace.get(field) == new_state["workspace"][field]
    assert workspace.get("uiV2") == new_state["workspace"]["uiV2"]


def test_legal_empty_collections_are_not_blocked():
    original = deepcopy(FIXTURES["newDraftState"])
    emptied = deepcopy(original)
    emptied["workspace"]["orders"] = []
    emptied["workspace"]["rooms"] = []
    emptied["workspace"]["uiV2"]["products"] = []
    emptied["workspace"]["uiV2"]["productSuppliers"] = []
    emptied["workspace"]["uiV2"]["productCustomers"] = []
    with TestClient(app) as browser:
        project = create_project(browser, original)
        saved = save_project(browser, project, emptied, project["version"])
    assert saved.status_code == 200


def test_legacy_shape_cannot_drop_supplier_replies():
    stored = deepcopy(FIXTURES["newDraftState"])
    stored["workspace"]["uiV2"]["productSuppliers"][0]["replies"] = [
        {
            "id": "reply-1",
            "excerpt": "可以寄样，费用待确认",
            "source": "邮件",
            "receivedOn": "",
            "decision": "follow_up",
            "nextQuestion": "样品费用和交期？",
            "createdAt": "2026-12-07T01:00:00+08:00",
        }
    ]
    incoming = deepcopy(stored)
    del incoming["workspace"]["uiV2"]["productSuppliers"][0]["replies"]
    with TestClient(app) as browser:
        project = create_project(browser, stored)
        saved = save_project(browser, project, incoming, project["version"])
    assert saved.status_code == 409
    assert saved.json()["detail"]["code"] == "VERSION_CONFLICT"
