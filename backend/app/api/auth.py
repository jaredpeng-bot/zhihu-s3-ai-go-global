"""Zhihu OAuth (P1).

Security notes:
- The provider callback does not return `state` (observed protocol gap). We bind the
  callback to the browser with a one-time HttpOnly `oauth_tx` cookie and require an
  explicit user confirmation before creating the app session.
- `app_key` and `access_token` stay on the server. The browser only receives a random
  HttpOnly session id.
"""

from __future__ import annotations

import json
import secrets
import uuid
from datetime import datetime, timedelta
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request as UrlRequest
from urllib.request import urlopen

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import RedirectResponse

from ..config import (
    OAUTH_ENABLED,
    OAUTH_TX_COOKIE,
    SECURE_COOKIES,
    SESSION_COOKIE,
    ZHIHU_APP_ID,
    ZHIHU_APP_KEY,
    ZHIHU_AUTHORIZE_URL,
    ZHIHU_REDIRECT_URI,
    ZHIHU_TOKEN_URL,
    ZHIHU_USER_URL,
)
from ..db import db_session, now_iso
from ..models import ConfirmRequest
from .projects import CODE_ALPHABET, CODE_LEN

router = APIRouter(prefix="/api/auth", tags=["auth"])

SESSION_MAX_AGE = 60 * 60 * 2
OAUTH_TX_MAX_AGE = 60 * 10


def _cookie(response: Response, name: str, value: str, max_age: int) -> None:
    response.set_cookie(
        name,
        value,
        max_age=max_age,
        httponly=True,
        secure=SECURE_COOKIES,
        samesite="lax",
        path="/",
    )


def _clear(response: Response, name: str) -> None:
    response.delete_cookie(name, path="/")


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def _new_code(conn) -> str:
    for _ in range(8):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LEN))
        if not conn.execute("SELECT 1 FROM projects WHERE code = ?", (code,)).fetchone():
            return code
    raise HTTPException(status_code=500, detail={"code": "CODE_GENERATION_FAILED"})


def _public_project(row) -> dict:
    return {
        "id": row["id"],
        "code": row["code"],
        "ownerType": row["owner_type"],
        "state": json.loads(row["state_json"]),
        "version": row["version"],
        "updatedAt": row["updated_at"],
    }


def _user_dict(row) -> dict:
    return {
        "id": row["id"],
        "zhihuUid": row["zhihu_uid"],
        "name": row["name"],
        "avatar": row["avatar"],
    }


def _exchange_code(code: str) -> tuple[str, int]:
    body = urlencode(
        {
            "app_id": ZHIHU_APP_ID,
            "app_key": ZHIHU_APP_KEY,
            "grant_type": "authorization_code",
            "redirect_uri": ZHIHU_REDIRECT_URI,
            "code": code,
        }
    ).encode()
    request = UrlRequest(
        ZHIHU_TOKEN_URL,
        data=body,
        method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urlopen(request, timeout=10) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, ValueError) as exc:
        raise HTTPException(status_code=502, detail={"code": "OAUTH_EXCHANGE_FAILED"}) from exc
    token = payload.get("access_token")
    if not token:
        raise HTTPException(status_code=502, detail={"code": "OAUTH_EXCHANGE_FAILED"})
    expires_in = int(payload.get("expires_in") or 3600)
    return token, expires_in


def _fetch_user(token: str) -> dict:
    request = UrlRequest(ZHIHU_USER_URL, headers={"Authorization": f"Bearer {token}"})
    try:
        with urlopen(request, timeout=10) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, ValueError) as exc:
        raise HTTPException(status_code=502, detail={"code": "OAUTH_USERINFO_FAILED"}) from exc
    if not payload.get("uid"):
        raise HTTPException(status_code=502, detail={"code": "OAUTH_USERINFO_FAILED"})
    return payload


def _session_user(conn, session_id: str | None):
    if not session_id:
        return None, None
    row = conn.execute(
        "SELECT s.expires_at, s.token_expires_at, u.* FROM sessions s "
        "JOIN users u ON u.id = s.user_id WHERE s.id = ?",
        (session_id,),
    ).fetchone()
    if not row:
        return None, None
    now = datetime.now().astimezone()
    session_exp = _parse_iso(row["expires_at"])
    token_exp = _parse_iso(row["token_expires_at"])
    if (session_exp and session_exp < now) or (token_exp and token_exp < now):
        conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        conn.commit()
        return None, None
    return row, row


@router.get("/me")
def me(request: Request):
    with db_session() as conn:
        user, _ = _session_user(conn, request.cookies.get(SESSION_COOKIE))
        project = None
        project_id = request.cookies.get("project_id")
        if project_id:
            project = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if not project and user:
            project = conn.execute(
                "SELECT * FROM projects WHERE owner_type='user' AND owner_id=? "
                "ORDER BY updated_at DESC LIMIT 1",
                (str(user["id"]),),
            ).fetchone()
        pending = None
        tx = request.cookies.get(OAUTH_TX_COOKIE)
        if tx:
            pending = conn.execute(
                "SELECT u.* FROM oauth_state s JOIN users u ON u.id = s.pending_user_id "
                "WHERE s.state = ? AND s.used_at IS NULL",
                (tx,),
            ).fetchone()
    return {
        "oauth_enabled": OAUTH_ENABLED,
        "user": _user_dict(user) if user else None,
        "project": _public_project(project) if project else None,
        "pending": _user_dict(pending) if pending else None,
    }


@router.get("/zhihu/start")
def start():
    if not OAUTH_ENABLED:
        raise HTTPException(status_code=503, detail={"code": "OAUTH_DISABLED"})
    tx = secrets.token_urlsafe(24)
    with db_session() as conn:
        conn.execute(
            "INSERT INTO oauth_state (state, created_at) VALUES (?, ?)",
            (tx, now_iso()),
        )
        conn.commit()
    target = (
        f"{ZHIHU_AUTHORIZE_URL}?redirect_uri={quote(ZHIHU_REDIRECT_URI, safe='')}"
        f"&app_id={quote(ZHIHU_APP_ID, safe='')}&response_type=code"
    )
    response = RedirectResponse(target, status_code=302)
    _cookie(response, OAUTH_TX_COOKIE, tx, OAUTH_TX_MAX_AGE)
    return response


@router.get("/zhihu/callback")
def callback(request: Request, response: Response):
    if not OAUTH_ENABLED:
        raise HTTPException(status_code=503, detail={"code": "OAUTH_DISABLED"})
    code = request.query_params.get("authorization_code") or request.query_params.get("code")
    tx = request.cookies.get(OAUTH_TX_COOKIE)
    if not code or not tx:
        raise HTTPException(status_code=400, detail={"code": "OAUTH_CALLBACK_INVALID"})

    with db_session() as conn:
        state_row = conn.execute(
            "SELECT * FROM oauth_state WHERE state = ? AND used_at IS NULL", (tx,)
        ).fetchone()
        if not state_row:
            raise HTTPException(status_code=400, detail={"code": "OAUTH_STATE_INVALID"})
        created = _parse_iso(state_row["created_at"])
        if created and (datetime.now().astimezone() - created).total_seconds() > OAUTH_TX_MAX_AGE:
            raise HTTPException(status_code=400, detail={"code": "OAUTH_STATE_EXPIRED"})

    token, expires_in = _exchange_code(code)
    info = _fetch_user(token)

    stamp = now_iso()
    with db_session() as conn:
        conn.execute(
            "INSERT INTO users (zhihu_uid, hash_id, name, avatar, created_at, last_login_at)"
            " VALUES (?, ?, ?, ?, ?, ?)"
            " ON CONFLICT(zhihu_uid) DO UPDATE SET"
            " hash_id=excluded.hash_id, name=excluded.name, avatar=excluded.avatar,"
            " last_login_at=excluded.last_login_at",
            (
                str(info["uid"]),
                str(info.get("hash_id") or ""),
                str(info.get("fullname") or info.get("name") or ""),
                str(info.get("avatar_path") or info.get("avatar") or ""),
                stamp,
                stamp,
            ),
        )
        user = conn.execute("SELECT * FROM users WHERE zhihu_uid = ?", (str(info["uid"]),)).fetchone()

        session_id = secrets.token_urlsafe(32)
        session_exp = (datetime.now().astimezone() + timedelta(seconds=SESSION_MAX_AGE)).isoformat(
            timespec="seconds"
        )
        token_exp = (datetime.now().astimezone() + timedelta(seconds=expires_in)).isoformat(
            timespec="seconds"
        )
        conn.execute(
            "INSERT INTO sessions (id, user_id, access_token, token_expires_at, expires_at, created_at)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (session_id, user["id"], token, token_exp, session_exp, stamp),
        )
        conn.execute(
            "UPDATE oauth_state SET pending_user_id = ?, pending_session_id = ? WHERE state = ?",
            (user["id"], session_id, tx),
        )
        conn.commit()

    return RedirectResponse("/?oauth=confirm", status_code=302)


@router.post("/zhihu/confirm")
def confirm(payload: ConfirmRequest, request: Request, response: Response):
    tx = request.cookies.get(OAUTH_TX_COOKIE)
    if not tx:
        raise HTTPException(status_code=400, detail={"code": "OAUTH_STATE_INVALID"})
    with db_session() as conn:
        state_row = conn.execute(
            "SELECT * FROM oauth_state WHERE state = ? AND used_at IS NULL", (tx,)
        ).fetchone()
        if not state_row or not state_row["pending_user_id"] or not state_row["pending_session_id"]:
            raise HTTPException(status_code=400, detail={"code": "OAUTH_PENDING_MISSING"})
        session_id = state_row["pending_session_id"]
        user = conn.execute("SELECT * FROM users WHERE id = ?", (state_row["pending_user_id"],)).fetchone()
        session = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not user or not session:
            raise HTTPException(status_code=400, detail={"code": "OAUTH_PENDING_MISSING"})

        if payload.action == "cancel":
            conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
            conn.execute("UPDATE oauth_state SET used_at = ? WHERE state = ?", (now_iso(), tx))
            conn.commit()
            _clear(response, OAUTH_TX_COOKIE)
            return {"ok": True}

        project = None
        if payload.action == "load_existing":
            project = conn.execute(
                "SELECT * FROM projects WHERE owner_type='user' AND owner_id=? "
                "ORDER BY updated_at DESC LIMIT 1",
                (str(user["id"]),),
            ).fetchone()
            if not project:
                raise HTTPException(status_code=404, detail={"code": "NO_USER_PROJECT"})
        else:  # link_current
            project_id = request.cookies.get("project_id")
            project = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone() if project_id else None
            if project:
                conn.execute(
                    "UPDATE projects SET owner_type='user', owner_id=?, updated_at=? WHERE id=?",
                    (str(user["id"]), now_iso(), project["id"]),
                )
            else:
                pid = uuid.uuid4().hex
                code = _new_code(conn)
                stamp = now_iso()
                conn.execute(
                    "INSERT INTO projects (id, code, owner_type, owner_id, state_json, version, updated_at)"
                    " VALUES (?, ?, 'user', ?, ?, 1, ?)",
                    (pid, code, str(user["id"]), "{}", stamp),
                )
                project = conn.execute("SELECT * FROM projects WHERE id = ?", (pid,)).fetchone()

        conn.execute("UPDATE oauth_state SET used_at = ? WHERE state = ?", (now_iso(), tx))
        conn.commit()
        project_row = conn.execute("SELECT * FROM projects WHERE id = ?", (project["id"],)).fetchone()

    _cookie(response, SESSION_COOKIE, session_id, SESSION_MAX_AGE)
    _cookie(response, "project_id", project_row["id"], 60 * 60 * 24 * 180)
    _clear(response, OAUTH_TX_COOKIE)
    return {"user": _user_dict(user), "project": _public_project(project_row)}


@router.post("/logout")
def logout(request: Request, response: Response):
    session_id = request.cookies.get(SESSION_COOKIE)
    if session_id:
        with db_session() as conn:
            conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
            conn.commit()
    _clear(response, SESSION_COOKIE)
    return {"ok": True}
