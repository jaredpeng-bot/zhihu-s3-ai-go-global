"""Runtime configuration. All secrets come from env / .env; never hardcode."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BASE_DIR / ".env")

DATA_DIR = Path(os.getenv("APP_DATA_DIR", str(BASE_DIR / "data")))
DB_PATH = Path(os.getenv("APP_DB_PATH", str(DATA_DIR / "app.db")))
SCHEMA_PATH = DATA_DIR / "schema.sql"
KNOWLEDGE_PATH = DATA_DIR / "knowledge.json"
PROTOTYPE_PATH = Path(
    os.getenv("APP_PROTOTYPE", str(BASE_DIR / "prototype" / "index_v5.html"))
)

APP_BASE_URL = os.getenv("APP_BASE_URL", "http://localhost:8000").rstrip("/")
SESSION_SECRET = os.getenv("SESSION_SECRET", "dev-insecure-change-me")
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "")
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_MODEL = os.getenv("LLM_MODEL", "")
AGENT_MODE = os.getenv("AGENT_MODE", "offline").lower()

ZHIHU_APP_ID = os.getenv("ZHIHU_OAUTH_APP_ID", "").strip()
ZHIHU_APP_KEY = os.getenv("ZHIHU_OAUTH_APP_KEY", "").strip()
ZHIHU_REDIRECT_URI = os.getenv(
    "ZHIHU_OAUTH_REDIRECT_URI",
    f"{APP_BASE_URL}/api/auth/zhihu/callback",
).strip()

ZHIHU_AUTHORIZE_URL = "https://openapi.zhihu.com/authorize"
ZHIHU_TOKEN_URL = "https://openapi.zhihu.com/access_token"
ZHIHU_USER_URL = "https://openapi.zhihu.com/user"

OAUTH_ENABLED = bool(ZHIHU_APP_ID and ZHIHU_APP_KEY and ZHIHU_REDIRECT_URI)
SECURE_COOKIES = APP_BASE_URL.startswith("https://")

PROJECT_COOKIE = "project_id"
SESSION_COOKIE = "session_id"
OAUTH_TX_COOKIE = "oauth_tx"

APP_VERSION = "2026-12-04"
