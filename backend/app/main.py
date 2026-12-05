"""FastAPI app: static single-file frontend + thin JSON API."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from . import knowledge
from .agent.runtime import live_enabled
from .api import auth, chat, knowledge_api, projects
from .config import (
    APP_BASE_URL,
    APP_VERSION,
    DB_PATH,
    PROTOTYPE_PATH,
)
from .db import db_session, init_db, now_iso


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    knowledge.reload()
    yield


app = FastAPI(title="AI x 出海 · 知乎黑客松 S3", version=APP_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["null", "http://localhost:8000", "http://127.0.0.1:8000"],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(chat.router)
app.include_router(knowledge_api.router)
app.include_router(projects.router)
app.include_router(auth.router)


@app.get("/api/health")
def health():
    db_status = "ok"
    try:
        with db_session() as conn:
            conn.execute("SELECT 1").fetchone()
    except Exception:  # noqa: BLE001 - health endpoint must never raise
        db_status = "error"
    configured = live_enabled()
    return {
        "ok": db_status == "ok",
        "version": APP_VERSION,
        "llm": "online" if configured else "offline",
        "llm_configured": configured,
        "knowledge_items": knowledge.item_count(),
        "db": db_status,
        "time": now_iso(),
        "base_url": APP_BASE_URL,
        "db_path": str(DB_PATH.name),
    }


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return Response(status_code=204)


@app.get("/")
def index():
    if PROTOTYPE_PATH.exists():
        return FileResponse(PROTOTYPE_PATH, media_type="text/html; charset=utf-8")
    return JSONResponse(
        {
            "ok": False,
            "message": "prototype/index_v5.html not found",
            "health": "/api/health",
        },
        status_code=404,
    )
