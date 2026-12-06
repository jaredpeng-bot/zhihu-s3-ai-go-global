"""Audit actual RAG citations without changing project or knowledge data."""

from __future__ import annotations

import hashlib
import json
import os
import sys
import tempfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "data" / "knowledge.json"
OUTPUT_PATH = ROOT / "eval" / "citation-audit.json"
MARKDOWN_PATH = ROOT / "docs" / "submission" / "r-c2-actual-citations.md"
QUERY = "德国 宠物牵引绳 外贸 出口 避坑"

# Isolate the audit database and force offline chat before importing app modules.
_TEMP_DIR = tempfile.TemporaryDirectory(prefix="zhihu-s3-citation-audit-")
os.environ["APP_DATA_DIR"] = str(ROOT / "data")
os.environ["APP_DB_PATH"] = str(Path(_TEMP_DIR.name) / "audit.db")
os.environ["APP_BASE_URL"] = "http://testserver"
os.environ["AGENT_MODE"] = "offline"
os.environ["AGENT_TRACE"] = "0"
os.environ["LLM_API_KEY"] = ""
os.environ["ZHIHU_OAUTH_APP_ID"] = ""
os.environ["ZHIHU_OAUTH_APP_KEY"] = ""

sys.path.insert(0, str(ROOT / "backend"))

from app.knowledge import item_count
from app.main import app
from fastapi.testclient import TestClient


def post(client: TestClient, path: str, payload: dict) -> dict:
    response = client.post(path, json=payload)
    assert response.status_code == 200, (path, response.status_code, response.text)
    return response.json()


def annotated(item: dict) -> dict:
    return {
        **item,
        "contentVerification": "not_manually_verified",
        "displayLabel": "未人工核验全文",
    }


def escape_cell(value: object) -> str:
    return str(value).replace("|", "\\|").replace("\n", " ")


def citation_rows(items: list[dict]) -> list[str]:
    return [
        "| # | ID | 日期 | 等级 | 内容核验 | 标题与来源 |",
        "|---:|---|---|---|---|---|",
        *[
            f"| {index} | {escape_cell(item['id'])} | {item['date']} | "
            f"{item['grade']} | 未人工核验全文 | {escape_cell(item['title'])} "
            f"[来源]({item['url']}) |"
            for index, item in enumerate(items, start=1)
        ],
    ]


def markdown(audit: dict) -> str:
    knowledge_result = audit["requests"][0]
    knowledge_items = knowledge_result["response"]["items"]
    chat_result = audit["requests"][1]
    chat_citations = chat_result["response"]["citations"]
    empty_results = audit["requests"][2:]
    data = audit["data"]

    lines = [
        "# R-C2 实际引用清单",
        "",
        f"- 生成时间：{audit['generatedAt']}",
        "- 执行方式：本地 FastAPI TestClient；真实 `data/knowledge.json`；聊天强制离线规则",
        f"- 数据 SHA-256：`{data['sha256']}`",
        f"- 数据／索引条目：{data['rows']}／{data['indexedItems']}",
        "- 内容边界：以下均为 API 实际返回；`url/date/grade` 原样保留，全部标记“未人工核验全文”",
        "",
        "## DE × pet-leash：`/api/knowledge` 实际命中",
        "",
        "请求：",
        "",
        "```json",
        json.dumps(knowledge_result["request"], ensure_ascii=False, indent=2),
        "```",
        "",
        f"实际返回 **{len(knowledge_items)} 条**：",
        "",
        *citation_rows(knowledge_items),
        "",
        "## 同一查询：离线 `/api/chat` 实际返回",
        "",
        f"- `mode`：`{chat_result['response']['mode']}`",
        f"- `citations` 数量：**{len(chat_citations)}**",
        f"- `warnings`：`{json.dumps(chat_result['response']['warnings'], ensure_ascii=False)}`",
        "",
    ]
    if knowledge_items and not chat_citations:
        lines.extend(
            [
                "**发现：**同一查询的知识接口有命中，但离线聊天响应没有带出引用。",
                "因此本轮只能证明 RAG 检索命中，不能声称聊天或前端已经展示引用。",
                "离线降级是否应保留检索引用由 A／B 确认，C 不擅改 Agent。",
                "",
            ]
        )
    elif chat_citations:
        lines.extend([*citation_rows(chat_citations), ""])

    lines.extend(
        [
            "## 零命中实测",
            "",
            "| 场景 | 请求 | 实际结果 |",
            "|---|---|---|",
        ]
    )
    for result in empty_results:
        lines.append(
            f"| {result['id']} | `{json.dumps(result['request'], ensure_ascii=False)}` | "
            f"`items={json.dumps(result['response']['items'], ensure_ascii=False)}` |"
        )

    lines.extend(
        [
            "",
            "零命中保持空数组，不补推荐、不编来源。VN × pet-leash 的空白代表当前库未覆盖，不代表越南市场没有相关资料。",
            "",
            "## 示例隔离与复核边界",
            "",
            f"- `sample=true` 条目：**{data['sampleRows']}**",
            f"- `sample-` 开头 ID：**{data['sampleIdRows']}**",
            f"- `example.com` 占位 URL：**{data['placeholderUrlRows']}**",
            "- 本审计没有向正式知识库新增示例或抓取结果，也没有把示例计入真实资料统计。",
            "- 未执行真实在线模型调用、第三方全文人工核验或前端截图验收。",
            "- 链接检查分类与完整原始输出见 `eval/evidence-link-check-20261206.txt`。",
            "",
            "复现命令：`.venv/Scripts/python.exe eval/audit_citations.py`。",
            "",
        ]
    )
    return "\n".join(lines)


def main() -> int:
    raw = DATA_PATH.read_bytes()
    rows = json.loads(raw.decode("utf-8"))
    assert isinstance(rows, list)
    assert item_count() == len(rows), (item_count(), len(rows))

    knowledge_request = {
        "query": QUERY,
        "marketId": "DE",
        "categoryId": "pet-leash",
        "top_k": 9,
    }
    chat_request = {
        "role": "planner",
        "step": 3,
        "message": QUERY,
        "state": {"marketId": "DE", "categoryId": "pet-leash", "step": 3},
        "facts": {},
        "history": [],
    }
    empty_requests = [
        {
            "id": "VN × pet-leash：当前组合无资料",
            "path": "/api/knowledge",
            "request": {**knowledge_request, "marketId": "VN"},
        },
        {
            "id": "DE × pet-leash：无匹配查询词",
            "path": "/api/knowledge",
            "request": {**knowledge_request, "query": "zzqqxxyy-no-such-evidence"},
        },
    ]

    with TestClient(app) as client:
        knowledge_response = post(client, "/api/knowledge", knowledge_request)
        chat_response = post(client, "/api/chat", chat_request)
        empty_results = [
            {
                **case,
                "response": post(client, case["path"], case["request"]),
            }
            for case in empty_requests
        ]

    items = knowledge_response["items"]
    assert items, "DE × pet-leash audit unexpectedly returned no citations"
    for item in items:
        assert item["url"] and item["date"] and item["grade"] in {"A", "B", "C"}
    assert chat_response["mode"] == "offline"
    assert all(result["response"]["items"] == [] for result in empty_results)

    audit = {
        "schemaVersion": 1,
        "generatedAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "mode": "local_offline_api",
        "data": {
            "path": "data/knowledge.json",
            "sha256": hashlib.sha256(raw).hexdigest(),
            "rows": len(rows),
            "indexedItems": item_count(),
            "sampleRows": sum(row.get("sample") is True for row in rows),
            "sampleIdRows": sum(str(row.get("id", "")).startswith("sample-") for row in rows),
            "placeholderUrlRows": sum(
                "example.com" in str(row.get("url", "")).lower() for row in rows
            ),
        },
        "requests": [
            {
                "id": "DE × pet-leash：实际知识引用",
                "path": "/api/knowledge",
                "request": knowledge_request,
                "response": {"items": [annotated(item) for item in items]},
            },
            {
                "id": "DE × pet-leash：离线聊天实际引用",
                "path": "/api/chat",
                "request": chat_request,
                "response": {
                    "mode": chat_response["mode"],
                    "citations": [annotated(item) for item in chat_response["citations"]],
                    "warnings": chat_response["warnings"],
                },
            },
            *empty_results,
        ],
    }

    OUTPUT_PATH.write_text(
        json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    MARKDOWN_PATH.parent.mkdir(parents=True, exist_ok=True)
    MARKDOWN_PATH.write_text(markdown(audit), encoding="utf-8")
    print(
        f"audit ok: knowledge_hits={len(items)}, "
        f"offline_chat_citations={len(chat_response['citations'])}, "
        f"empty_cases={len(empty_results)}, rows={len(rows)}"
    )
    print(f"written: {OUTPUT_PATH.relative_to(ROOT)}")
    print(f"written: {MARKDOWN_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
