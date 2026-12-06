"""tools_actions.py · 动作工具：propose_action（只提议，不执行）

模型不能直接写业务对象，也不能让界面跳转。它只能“提议”一个动作，
由 runtime 校验后放进 ChatResponse.actions；前端展示、用户确认后才写入。

本文件只做形状校验（类型/目标/字段/日期格式），不做权限和数字溯源：
  - 角色能不能提这个动作 → runtime（ROLE_ACTION_TYPES）
  - 数字有没有来源       → runtime + guardrails
  - 日期能不能用         → runtime + guardrails.date_is_sourced
"""

from __future__ import annotations

import re
from typing import Any

from .state_keys import PATCH_KEYS
from .tools import ToolResult

ACTION_TYPES = {
    "openEntity",
    "startQuote",
    "focusCopilot",
    "previewPatch",
    "createOrderDraft",
}

# 角色 → 允许提议的动作类型（docs/02_CONTRACTS.md 第 4 节）。
ROLE_ACTION_TYPES: dict[str, set[str]] = {
    "planner": {"openEntity", "focusCopilot", "previewPatch"},
    "sales": {"openEntity", "focusCopilot", "startQuote", "createOrderDraft"},
    "ops": {"openEntity", "focusCopilot"},
    "boss": {"openEntity", "focusCopilot"},
}

# 需要用户确认的动作（服务端恒为 True，防模型/前端误标）。
CONFIRM_TYPES = {"previewPatch", "createOrderDraft"}

DEFAULT_LABELS = {
    "openEntity": "打开详情",
    "startQuote": "创建报价",
    "focusCopilot": "继续对话",
    "previewPatch": "预览变更",
    "createOrderDraft": "生成订单草稿",
}

ENTITY_TYPES = {
    "customer",
    "supplier",
    "order",
    "product",
    "market",
    "category",
    "global",
}

CURRENCIES = {"USD", "EUR", "CNY", "GBP", "JPY"}

_ORDER_FIELDS = {
    "productId",
    "customerId",
    "supplierId",
    "quantity",
    "currency",
    "unitPrice",
    "deliveryDate",
    "orderDate",
    "terms",
}

_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

MAX_LABEL = 60
MAX_TEXT = 200
MAX_PAYLOAD_KEYS = 24


def _text(value: Any, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    value = value.strip()
    if not value:
        return None
    return value[:limit]


def _identifier(value: Any) -> str | None:
    text = _text(value, 64)
    if text and _ID_RE.match(text):
        return text
    return None


def _positive_number(value: Any) -> bool:
    return (
        not isinstance(value, bool)
        and isinstance(value, (int, float))
        and value > 0
    )


def _normalize_target(raw: Any) -> tuple[dict[str, Any] | None, str | None]:
    if not isinstance(raw, dict):
        return None, "target 必须是对象"

    entity_type = raw.get("entityType")
    if entity_type not in ENTITY_TYPES:
        return None, f"entityType 必须是 {sorted(ENTITY_TYPES)} 之一"

    entity_id = raw.get("entityId")
    if entity_id is not None:
        entity_id = _identifier(entity_id)
        if entity_id is None:
            return None, "entityId 格式不合法"

    if entity_type == "global":
        if entity_id is not None:
            return None, "global 目标不能带 entityId"
    elif entity_id is None:
        return None, "target 需要 entityId"

    return {"entityType": entity_type, "entityId": entity_id}, None


def _normalize_preview_patch(payload: Any) -> tuple[dict[str, Any] | None, str | None]:
    if not isinstance(payload, dict) or not payload:
        return None, "previewPatch 需要非空 payload"

    unknown = sorted(key for key in payload if key not in PATCH_KEYS)
    if unknown:
        return None, f"previewPatch 不允许写这些字段：{unknown}"

    return dict(payload), None


def _normalize_order_draft(payload: Any) -> tuple[dict[str, Any] | None, str | None]:
    if not isinstance(payload, dict):
        return None, "createOrderDraft 需要 payload 对象"
    if len(payload) > MAX_PAYLOAD_KEYS:
        return None, "createOrderDraft 字段过多"

    unknown = sorted(key for key in payload if key not in _ORDER_FIELDS)
    if unknown:
        return None, f"createOrderDraft 不允许字段：{unknown}"

    product_id = _identifier(payload.get("productId"))
    if product_id is None:
        return None, "createOrderDraft 需要有效的 productId（不能只给产品名）"

    customer_id = _identifier(payload.get("customerId"))
    if customer_id is None:
        return None, "createOrderDraft 需要有效的 customerId（同名客户先让用户选择）"

    supplier_id = payload.get("supplierId")
    if supplier_id is not None:
        supplier_id = _identifier(supplier_id)
        if supplier_id is None:
            return None, "supplierId 格式不合法"

    quantity = payload.get("quantity")
    if quantity is not None and not _positive_number(quantity):
        return None, "quantity 必须是正整数或 null"

    currency = payload.get("currency")
    if currency is not None:
        currency = _text(currency, 8)
        if currency is None or currency.upper() not in CURRENCIES:
            return None, f"currency 必须是 {sorted(CURRENCIES)} 之一或 null"
        currency = currency.upper()

    unit_price = payload.get("unitPrice")
    if unit_price is not None and not _positive_number(unit_price):
        return None, "unitPrice 必须是正数或 null"

    dates: dict[str, str | None] = {}
    for key in ("deliveryDate", "orderDate"):
        value = payload.get(key)
        if value is None:
            dates[key] = None
            continue
        text = _text(value, 10)
        if text is None or not _ISO_DATE_RE.match(text):
            return None, f"{key} 必须是 YYYY-MM-DD 或 null（不接受“12月20日”这类未定年份的写法）"
        dates[key] = text

    terms = _text(payload.get("terms"), MAX_TEXT)

    return (
        {
            "productId": product_id,
            "customerId": customer_id,
            "supplierId": supplier_id,
            "quantity": quantity,
            "currency": currency,
            "unitPrice": unit_price,
            "deliveryDate": dates["deliveryDate"],
            "orderDate": dates["orderDate"],
            "terms": terms,
        },
        None,
    )


def propose_action(
    args: dict[str, Any],
    state: dict[str, Any] | None = None,
) -> ToolResult:
    """把模型的动作提议校验成结构化候选；不写任何业务字段。"""
    if not isinstance(args, dict):
        return ToolResult(ok=False, error="动作参数必须是对象")

    action_type = args.get("type")
    if action_type not in ACTION_TYPES:
        return ToolResult(
            ok=False,
            error=f"type 必须是 {sorted(ACTION_TYPES)} 之一",
        )

    label = _text(args.get("label"), MAX_LABEL) or DEFAULT_LABELS[action_type]

    target = None
    raw_target = args.get("target")
    if raw_target is not None:
        target, error = _normalize_target(raw_target)
        if error:
            return ToolResult(ok=False, error=error)

    if action_type in {"openEntity", "startQuote"} and target is None:
        return ToolResult(ok=False, error=f"{action_type} 需要 target")
    if action_type == "startQuote" and target and target["entityType"] != "customer":
        return ToolResult(ok=False, error="startQuote 的 target 必须是客户")
    if action_type == "focusCopilot":
        target = None

    payload = None
    raw_payload = args.get("payload")
    if action_type == "previewPatch":
        payload, error = _normalize_preview_patch(raw_payload)
        if error:
            return ToolResult(ok=False, error=error)
    elif action_type == "createOrderDraft":
        payload, error = _normalize_order_draft(raw_payload)
        if error:
            return ToolResult(ok=False, error=error)
    elif raw_payload not in (None, {}):
        return ToolResult(
            ok=False,
            error=f"{action_type} 不接受 payload",
        )

    return ToolResult(
        ok=True,
        actions=[
            {
                "type": action_type,
                "label": label,
                "target": target,
                "payload": payload,
                "requiresConfirm": action_type in CONFIRM_TYPES,
            }
        ],
    )


PROPOSE_ACTION_SCHEMA: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "propose_action",
        "description": (
            "向用户提议一个界面动作（打开详情/创建报价/预览变更/生成订单草稿）。"
            "只提议，不执行写入；前端会先展示候选，用户确认后才生效。"
            "信息不全（缺产品、缺客户、日期缺年份）时不要调用，先问用户。"
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "type": {
                    "type": "string",
                    "enum": sorted(ACTION_TYPES),
                    "description": "动作类型",
                },
                "label": {
                    "type": "string",
                    "description": "按钮文案，不超过 20 字",
                },
                "target": {
                    "type": "object",
                    "properties": {
                        "entityType": {
                            "type": "string",
                            "enum": sorted(ENTITY_TYPES),
                        },
                        "entityId": {"type": "string"},
                    },
                    "required": ["entityType"],
                    "additionalProperties": False,
                },
                "payload": {
                    "type": "object",
                    "description": (
                        "previewPatch：只允许 profile/facts/pending/decisions/"
                        "marketId/categoryId/step；createOrderDraft：productId 和 "
                        "customerId 必填，其余未知字段留 null"
                    ),
                },
            },
            "required": ["type"],
            "additionalProperties": False,
        },
    },
}
