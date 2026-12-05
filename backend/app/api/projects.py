"""Project persistence: SQLite main store + 6-char project code."""

from __future__ import annotations

import json
import secrets
import time
import uuid
from collections import defaultdict

from fastapi import APIRouter, HTTPException, Request, Response

from ..config import PROJECT_COOKIE, SECURE_COOKIES
from ..db import db_session, now_iso
from ..models import ProjectCreate, ProjectSave, ResumeRequest

router = APIRouter(prefix="/api/projects", tags=["projects"])

CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"  # no 0/O/1/I
CODE_LEN = 6
COOKIE_MAX_AGE = 60 * 60 * 24 * 180

_resume_attempts: dict[str, list[float]] = defaultdict(list)


def _new_code(conn) -> str:
    for _ in range(8):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LEN))
        row = conn.execute("SELECT 1 FROM projects WHERE code = ?", (code,)).fetchone()
        if not row:
            return code
    raise HTTPException(status_code=500, detail={"code": "CODE_GENERATION_FAILED"})


def _row_to_project(row) -> dict:
    return {
        "id": row["id"],
        "code": row["code"],
        "ownerType": row["owner_type"],
        "state": json.loads(row["state_json"]),
        "stateJson": row["state_json"],  # internal helper for save responses
        "version": row["version"],
        "updatedAt": row["updated_at"],
    }


def _public(project: dict) -> dict:
    return {k: v for k, v in project.items() if k != "stateJson"}


def _set_cookie(response: Response, project_id: str) -> None:
    response.set_cookie(
        PROJECT_COOKIE,
        project_id,
        max_age=COOKIE_MAX_AGE,
        httponly=True,
        secure=SECURE_COOKIES,
        samesite="lax",
        path="/",
    )


def _clear_cookie(response: Response) -> None:
    response.delete_cookie(PROJECT_COOKIE, path="/")


def _current_id(request: Request) -> str | None:
    return request.cookies.get(PROJECT_COOKIE)


def _get(conn, project_id: str):
    return conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()


def _rate_limit(ip: str) -> bool:
    now = time.monotonic()
    bucket = [t for t in _resume_attempts[ip] if now - t < 60]
    if len(bucket) >= 10:
        _resume_attempts[ip] = bucket
        return False
    bucket.append(now)
    _resume_attempts[ip] = bucket
    return True


@router.get("/current")
def current_project(request: Request, response: Response):
    project_id = _current_id(request)
    if not project_id:
        raise HTTPException(status_code=404, detail={"code": "NO_PROJECT", "message": "没有当前项目"})
    with db_session() as conn:
        row = _get(conn, project_id)
    if not row:
        _clear_cookie(response)
        raise HTTPException(status_code=404, detail={"code": "NO_PROJECT", "message": "项目不存在"})
    return _public(_row_to_project(row))


@router.post("")
def create_project(payload: ProjectCreate, request: Request, response: Response):
    project_id = _current_id(request)
    with db_session() as conn:
        if project_id:
            row = _get(conn, project_id)
            if row:
                return _public(_row_to_project(row))
        pid = uuid.uuid4().hex
        code = _new_code(conn)
        stamp = now_iso()
        conn.execute(
            "INSERT INTO projects (id, code, owner_type, owner_id, state_json, version, updated_at)"
            " VALUES (?, ?, 'anon', ?, ?, 1, ?)",
            (pid, code, pid, json.dumps(payload.state, ensure_ascii=False), stamp),
        )
        conn.commit()
        row = _get(conn, pid)
    _set_cookie(response, pid)
    return _public(_row_to_project(row))


@router.put("/{project_id}")
def save_project(project_id: str, payload: ProjectSave, request: Request):
    if _current_id(request) != project_id:
        raise HTTPException(status_code=403, detail={"code": "PROJECT_MISMATCH"})
    with db_session() as conn:
        row = _get(conn, project_id)
        if not row:
            raise HTTPException(status_code=404, detail={"code": "NO_PROJECT"})
        if row["version"] != payload.base_version:
            latest = _public(_row_to_project(row))
            raise HTTPException(
                status_code=409,
                detail={"code": "VERSION_CONFLICT", "message": "版本不一致", "latest": latest},
            )
        stamp = now_iso()
        updated = conn.execute(
            "UPDATE projects SET state_json = ?, version = version + 1, updated_at = ?"
            " WHERE id = ? AND version = ?",
            (
                json.dumps(payload.state, ensure_ascii=False),
                stamp,
                project_id,
                payload.base_version,
            ),
        )
        if updated.rowcount != 1:
            conn.rollback()
            row = _get(conn, project_id)
            if not row:
                raise HTTPException(status_code=404, detail={"code": "NO_PROJECT"})
            latest = _public(_row_to_project(row))
            raise HTTPException(
                status_code=409,
                detail={"code": "VERSION_CONFLICT", "message": "版本不一致", "latest": latest},
            )
        conn.commit()
        row = _get(conn, project_id)
    return {"id": row["id"], "version": row["version"], "updatedAt": row["updated_at"]}


@router.post("/resume")
def resume_project(payload: ResumeRequest, request: Request, response: Response):
    ip = request.client.host if request.client else "unknown"
    if not _rate_limit(ip):
        raise HTTPException(status_code=429, detail={"code": "RATE_LIMITED"})
    code = payload.code.strip().upper()
    with db_session() as conn:
        row = conn.execute("SELECT * FROM projects WHERE code = ?", (code,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail={"code": "CODE_NOT_FOUND"})
    _set_cookie(response, row["id"])
    return _public(_row_to_project(row))


@router.delete("/{project_id}")
def delete_project(project_id: str, request: Request, response: Response):
    if _current_id(request) != project_id:
        raise HTTPException(status_code=403, detail={"code": "PROJECT_MISMATCH"})
    with db_session() as conn:
        conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        conn.commit()
    _clear_cookie(response)
    return {"ok": True}
