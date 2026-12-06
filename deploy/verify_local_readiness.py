"""Verify local app restart, SQLite backup and stopped-app restore in isolation."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sqlite3
import sys
import tempfile
from contextlib import closing
from copy import deepcopy
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KNOWLEDGE_PATH = ROOT / "data" / "knowledge.json"
OUTPUT_PATH = ROOT / "eval" / "local-readiness.json"
MARKDOWN_PATH = ROOT / "docs" / "submission" / "r-c3-local-readiness.md"

_TEMP_DIR = tempfile.TemporaryDirectory(prefix="zhihu-s3-local-readiness-")
TEMP = Path(_TEMP_DIR.name)
DB_PATH = TEMP / "app.db"
BACKUP_PATH = TEMP / "consistent-backup.db"
PRE_RESTORE_BACKUP_PATH = TEMP / "pre-restore-backup.db"
os.environ["APP_DATA_DIR"] = str(ROOT / "data")
os.environ["APP_DB_PATH"] = str(DB_PATH)
os.environ["APP_BASE_URL"] = "http://testserver"
os.environ["AGENT_MODE"] = "offline"
os.environ["AGENT_TRACE"] = "0"
os.environ["LLM_API_KEY"] = ""
os.environ["ZHIHU_OAUTH_APP_ID"] = ""
os.environ["ZHIHU_OAUTH_APP_KEY"] = ""

sys.path.insert(0, str(ROOT / "backend"))

from app.main import app
from fastapi.testclient import TestClient


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def integrity_check(path: Path) -> str:
    with closing(sqlite3.connect(path)) as conn:
        result = conn.execute("PRAGMA integrity_check").fetchone()
    assert result and result[0] == "ok", (str(path), result)
    return result[0]


def backup(source: Path, target: Path) -> None:
    with closing(sqlite3.connect(source)) as src, closing(sqlite3.connect(target)) as dst:
        src.backup(dst)
    integrity_check(target)


def resume(code: str) -> dict:
    with TestClient(app) as browser:
        result = browser.post("/api/projects/resume", json={"code": code})
        assert result.status_code == 200, result.text
        return result.json()


def write_report(result: dict) -> None:
    OUTPUT_PATH.write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    lines = [
        "# R-C3 本地就绪实测",
        "",
        f"- 时间：{result['generatedAt']}",
        "- 范围：隔离 SQLite、真实知识库、FastAPI 应用启动／关闭、备份与停止后的恢复",
        f"- 结果：**{sum(check['passed'] for check in result['checks'])}/{len(result['checks'])} 通过**",
        f"- 知识库 SHA-256：`{result['knowledgeSha256']}`",
        "",
        "| 检查 | 结果 | 实测详情 |",
        "|---|---|---|",
    ]
    for check in result["checks"]:
        detail = check["detail"].replace("|", "\\|").replace("\n", " ")
        lines.append(f"| {check['name']} | {'PASS' if check['passed'] else 'FAIL'} | {detail} |")
    lines.extend(
        [
            "",
            "## 恢复顺序",
            "",
            "1. 创建并保存脱敏临时项目，确认过期版本号返回 409 且 `latest` 保留完整项目。",
            "2. 使用 SQLite backup API 生成一致性备份并执行 `PRAGMA integrity_check`。",
            "3. 关闭并重开 FastAPI TestClient，凭临时项目码恢复同一版本和完整状态。",
            "4. 在备份后写入一个更新的临时版本，模拟需要回滚的后续修改。",
            "5. 停止应用后，先备份当前数据库，再移除临时 WAL／SHM sidecar 并恢复一致性备份。",
            "6. 重开应用，确认恢复后的版本和完整 `state` 与备份点完全一致，后续临时修改不存在。",
            "",
            "没有项目码、Cookie、数据库文件或绝对临时路径写入报告。",
            "",
            "## 边界",
            "",
            "本报告不是 Docker 容器重启、公网 HTTPS、真实知乎 OAuth、前端浏览器或代码回滚的实测。",
            "代码回滚步骤见 `docs/submission/r-c3-recovery-runbook.md`；真实 OAuth 与模拟身份结果必须继续分开记录。",
            "本脚本强制离线规则，不调用在线模型，也不启动常驻服务。",
            "",
            "复现命令：`.venv/Scripts/python.exe deploy/verify_local_readiness.py`。",
            "",
        ]
    )
    MARKDOWN_PATH.parent.mkdir(parents=True, exist_ok=True)
    MARKDOWN_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    knowledge_raw = KNOWLEDGE_PATH.read_bytes()
    knowledge_rows = json.loads(knowledge_raw.decode("utf-8"))
    assert isinstance(knowledge_rows, list)
    checks: list[dict] = []

    original_state = {
        "version": 2,
        "step": 1,
        "profile": {"budget": None, "time": "part", "risk": "low"},
        "marketId": None,
        "categoryId": None,
        "workspace": {
            "version": 2,
            "sample": True,
            "uiV2": {
                "onboarding": {"entryAnswered": False, "status": "not_started"},
                "notificationMeta": {},
            },
            "rooms": [
                {
                    "id": "readiness-room",
                    "messages": [{"id": "readiness-message", "text": "脱敏本地验收"}],
                }
            ],
            "logs": [{"id": "readiness-log", "action": "create"}],
            "ideas": [{"id": "readiness-idea", "text": "脱敏想法"}],
            "orders": [{"id": "readiness-order", "productId": None}],
        },
    }
    saved_state = deepcopy(original_state)
    saved_state["step"] = 2
    saved_state["workspace"]["uiV2"]["notificationMeta"]["readiness"] = {
        "readAt": "2026-01-01T00:00:00Z",
        "manualDoneAt": None,
    }

    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        health_data = health.json()
        assert health_data["ok"] is True and health_data["db"] == "ok"
        assert health_data["knowledge_items"] == len(knowledge_rows)
        checks.append({
            "name": "应用启动与健康",
            "passed": True,
            "detail": f"ok=true, db=ok, knowledge_items={len(knowledge_rows)}, llm={health_data['llm']}",
        })

        knowledge_payload = {
            "query": "德国 宠物牵引绳 外贸 出口 避坑",
            "marketId": "DE",
            "categoryId": "pet-leash",
            "top_k": 3,
        }
        hits = client.post("/api/knowledge", json=knowledge_payload).json()["items"]
        empty = client.post(
            "/api/knowledge", json={**knowledge_payload, "marketId": "VN"}
        ).json()["items"]
        assert len(hits) == 3 and empty == []
        checks.append({
            "name": "知识命中与零命中",
            "passed": True,
            "detail": "DE × pet-leash items=3；VN × pet-leash items=[]",
        })

        created_response = client.post("/api/projects", json={"state": original_state})
        assert created_response.status_code == 200
        project = created_response.json()
        saved_response = client.put(
            f"/api/projects/{project['id']}",
            json={"state": saved_state, "base_version": project["version"]},
        )
        assert saved_response.status_code == 200
        saved_version = saved_response.json()["version"]
        assert saved_version == 2
        checks.append({
            "name": "项目保存",
            "passed": True,
            "detail": "脱敏对话、日志、想法、订单和 uiV2 元数据保存；version=2",
        })

        conflict_response = client.put(
            f"/api/projects/{project['id']}",
            json={"state": {"step": 99}, "base_version": project["version"]},
        )
        assert conflict_response.status_code == 409
        latest = conflict_response.json()["detail"]["latest"]
        assert latest["state"] == saved_state and latest["version"] == saved_version
        checks.append({
            "name": "409 最新状态",
            "passed": True,
            "detail": "过期 base_version 未写入；latest 完整且 version=2",
        })

        backup(DB_PATH, BACKUP_PATH)
        checks.append({
            "name": "一致性备份",
            "passed": True,
            "detail": f"SQLite backup API；integrity_check={integrity_check(BACKUP_PATH)}",
        })

    restarted = resume(project["code"])
    assert restarted["state"] == saved_state and restarted["version"] == saved_version
    checks.append({
        "name": "应用重开持久化",
        "passed": True,
        "detail": "关闭并重开应用后完整 state 相等；version=2",
    })

    with TestClient(app) as client:
        resumed = client.post("/api/projects/resume", json={"code": project["code"]})
        assert resumed.status_code == 200
        accidental_state = deepcopy(saved_state)
        accidental_state["step"] = 3
        accidental_state["workspace"]["rooms"] = []
        accidental = client.put(
            f"/api/projects/{project['id']}",
            json={"state": accidental_state, "base_version": saved_version},
        )
        assert accidental.status_code == 200
        assert accidental.json()["version"] == saved_version + 1

    # The app is stopped: preserve the current state before replacing its database.
    backup(DB_PATH, PRE_RESTORE_BACKUP_PATH)
    for suffix in ("-wal", "-shm"):
        Path(str(DB_PATH) + suffix).unlink(missing_ok=True)
    shutil.copy2(BACKUP_PATH, DB_PATH)
    assert integrity_check(DB_PATH) == "ok"
    assert sha256(DB_PATH) == sha256(BACKUP_PATH)
    checks.append({
        "name": "停止后的恢复",
        "passed": True,
        "detail": "恢复前已再备份当前库；恢复库 integrity_check=ok，SHA-256 与备份点一致",
    })

    restored = resume(project["code"])
    assert restored["state"] == saved_state
    assert restored["version"] == saved_version
    assert restored["state"]["step"] == 2
    assert restored["state"]["workspace"]["rooms"]
    checks.append({
        "name": "恢复内容逐字段一致",
        "passed": True,
        "detail": "完整 state 与备份点相等；备份后的临时 version=3 修改未残留",
    })

    result = {
        "schemaVersion": 1,
        "generatedAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "mode": "isolated_local_app_sqlite",
        "knowledgeSha256": hashlib.sha256(knowledge_raw).hexdigest(),
        "knowledgeRows": len(knowledge_rows),
        "backupSha256": sha256(BACKUP_PATH),
        "preRestoreBackupSha256": sha256(PRE_RESTORE_BACKUP_PATH),
        "checks": checks,
        "limitations": [
            "not_docker_restart",
            "not_public_https",
            "not_real_zhihu_oauth",
            "not_browser_acceptance",
            "not_code_rollback",
        ],
    }
    write_report(result)
    print(f"local readiness: {len(checks)}/{len(checks)} passed; rows={len(knowledge_rows)}")
    print(f"written: {OUTPUT_PATH.relative_to(ROOT)}")
    print(f"written: {MARKDOWN_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
