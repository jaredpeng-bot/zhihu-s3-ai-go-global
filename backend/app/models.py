"""Pydantic request/response models. Keep field names aligned with docs/02_CONTRACTS.md."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    role: Literal["planner", "boss", "sales", "ops"] = "planner"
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


class ChatResponse(BaseModel):
    reply: str
    state_patch: dict[str, Any] = Field(default_factory=dict)
    citations: list[Citation] = Field(default_factory=list)
    finish_step: int | None = None
    warnings: list[str] = Field(default_factory=list)
    mode: Literal["online", "offline"] = "offline"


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
