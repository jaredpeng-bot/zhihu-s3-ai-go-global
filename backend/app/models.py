"""Pydantic request/response models. Keep field names aligned with docs/02_CONTRACTS.md."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

# mode_reason 只在 mode=offline 时有值；online 必须为 None。
ModeReason = Literal[
    "not_configured",
    "llm_timeout",
    "llm_auth",
    "llm_rate_limit",
    "llm_server_error",
    "llm_exception",
    "llm_empty",
    "runtime_exception",
]

ActionType = Literal[
    "openEntity",
    "startQuote",
    "focusCopilot",
    "previewPatch",
    "createCustomer",
    "updateCustomer",
    "createSupplier",
    "updateSupplier",
    "createOrderDraft",
    "updateOrderDraft",
    "advanceOrderNode",
    "addChecklistItem",
    "copyDraft",
]

EntityType = Literal[
    "customer",
    "supplier",
    "order",
    "product",
    "market",
    "category",
    "global",
]


class ChatRequest(BaseModel):
    role: Literal["planner", "boss", "sales", "ops", "legal", "finance", "support"] = "planner"
    step: int | None = None
    message: str = ""
    state: dict[str, Any] = Field(default_factory=dict)
    facts: dict[str, Any] = Field(default_factory=dict)
    history: list[dict[str, Any]] = Field(default_factory=list)


class Citation(BaseModel):
    id: str
    title: str
    snippet: str
    url: str
    date: str
    grade: str
    score: float | None = None


class ActionTarget(BaseModel):
    entityType: EntityType
    entityId: str | None = None


class AgentAction(BaseModel):
    """服务端只“提议”的 UI 动作；写入一律由客户端确认后完成。"""

    id: str
    type: ActionType
    label: str
    target: ActionTarget | None = None
    payload: dict[str, Any] | None = None
    requiresConfirm: bool = False
    contextVersion: str | None = None


class ChatResponse(BaseModel):
    reply: str
    state_patch: dict[str, Any] = Field(default_factory=dict)
    citations: list[Citation] = Field(default_factory=list)
    finish_step: int | None = None
    warnings: list[str] = Field(default_factory=list)
    mode: Literal["online", "offline"] = "offline"
    mode_reason: ModeReason | None = None
    actions: list[AgentAction] = Field(default_factory=list)


class KnowledgeRequest(BaseModel):
    query: str = ""
    marketId: str | None = None
    categoryId: str | None = None
    top_k: int = 3


class KnowledgeItem(BaseModel):
    id: str
    title: str
    snippet: str
    url: str
    date: str
    grade: str
    score: float


class KnowledgeResponse(BaseModel):
    items: list[KnowledgeItem] = Field(default_factory=list)


class ProjectCreate(BaseModel):
    state: dict[str, Any] = Field(default_factory=dict)


class ProjectSave(BaseModel):
    state: dict[str, Any]
    base_version: int


class ResumeRequest(BaseModel):
    code: str


class ConfirmRequest(BaseModel):
    action: Literal["link_current", "load_existing", "cancel"]
