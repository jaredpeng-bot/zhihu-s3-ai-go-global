# AI × 出海 · 工程目录（2026-12-04）

> 知乎黑客松 S3 · 3 人队 · 提交窗口 12/5 10:00 – 12/7 10:00
> 仓库：<https://github.com/jaredpeng-bot/zhihu-s3-ai-go-global>（Private）
> 产品权威：`../00_项目总览.html`、`../02_产品架构.html`
> 工程/协作权威：`docs/08_开工与分工流程_20261204.html`、`docs/02_CONTRACTS.md`

---

## 60 秒看懂

- **做什么**：面向想入行 B2B 外贸的零基础个人，陪他从「我能不能做」走到「第一笔钱到账」的角色化 AI 团队工作台。
- **当前栈**：单文件 HTML 前端（`prototype/index_v5.html`）+ FastAPI 薄后端 + SQLite（项目/会话）+ JSON 知识库（BM25，不用向量库）。
- **不是 React**：11/29 的 React/Vite/七屏方案已作废；不要再建 `frontend/`。
- **存储**：B 档主（SQLite `projects` + 6 位项目码），A 档兜底（localStorage）；OAuth P1 叠在匿名之上，没凭证就隐藏登录。
- **怎么交**：可运行 Demo + 产品说明；私有仓库评委打不开，提交交 zip 或临时 public。

---

## 本地启动

```powershell
# 1. 后端（Windows PowerShell）
cd D:\知乎黑客松_出海\04_开发
copy .env.example .env
python -m pip install -e ".\backend[dev]"
python scripts\init_db.py
uvicorn app.main:app --reload --app-dir backend --port 8000
```

打开 <http://localhost:8000/>，应看到 `prototype/index_v5.html`；<http://localhost:8000/api/health> 返回 `ok`。

```bash
# macOS / Linux
cd /path/to/04_开发
cp .env.example .env
python -m pip install -e './backend[dev]'
python scripts/init_db.py
uvicorn app.main:app --reload --app-dir backend --port 8000
```

> 前端不要用 `file://` 直接打开去调 API（浏览器会发 `Origin: null`）。用上面的 `http://localhost:8000/`，或 `python -m http.server` 起静态页。

---

## 目录

```
04_开发/
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI app、静态页、health
│   │   ├── config.py        # env / 路径
│   │   ├── db.py            # SQLite 连接与 schema
│   │   ├── models.py        # Pydantic 请求/响应
│   │   ├── knowledge.py     # BM25（字符 bigram）
│   │   └── api/
│   │       ├── chat.py      # /api/chat（当前为离线 stub）
│   │       ├── projects.py  # /api/projects/*
│   │       └── auth.py      # /api/auth/zhihu/*
│   ├── tests/
│   └── pyproject.toml
├── prototype/
│   └── index_v5.html        # B 的唯一前端文件（桌面 v4）
├── data/
│   ├── schema.sql           # SQLite 表结构
│   └── knowledge.json       # C 产出；当前为空数组
├── deploy/
│   ├── Dockerfile
│   ├── docker-compose.yml
│   └── README.md
├── docs/
│   ├── 02_CONTRACTS.md      # 当前接口契约
│   ├── 08_开工与分工流程_20261204.html
│   └── briefs/              # B/C 工作包（含 12/4 增补）
├── scripts/
│   ├── init_db.py
│   ├── export_openapi.py
│   ├── check_evidence.py
│   └── check.ps1 / check.sh
└── AGENTS.md / CLAUDE.md
```

---

## 接口速查

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | `ok / version / llm / knowledge_items` |
| POST | `/api/chat` | 角色化对话；返回 `reply/state_patch/citations/finish_step/warnings` |
| POST | `/api/knowledge` | BM25 检索，无结果返回 `{"items":[]}` |
| GET/POST/PUT/DELETE | `/api/projects/*` | 当前项目、新建、保存（version 409）、项目码、删除 |
| GET/POST | `/api/auth/zhihu/*` | OAuth start/callback/confirm/me/logout；无凭证时 `oauth_enabled=false` |

详见 `docs/02_CONTRACTS.md`。

---

## 三个人

| 代号 | 主责 | 目录 |
|---|---|---|
| **A** | 契约、Agent、`/api/chat`、`/api/projects`、`/api/auth`、集成与提交 | `backend/app/{api,agent,core}`、`scripts/`、`docs/02_CONTRACTS.md` |
| **B** | 单文件前端、ProjectStore 双写、名词高亮、RAG、角色 prompt、视频 | `prototype/`、`backend/rag/`、`backend/agent/prompts/` |
| **C** | 知识库、部署、持久卷、评测、产品说明、提交包 | `data/`、`deploy/`、`eval/`、`docs/submission/` |

---

## 协作规则（今晚精简版）

- `main` 始终可运行；每人短分支 `feat/<人>-<任务>`，18:00 / 21:00 / 23:00 合回。
- 自己目录自检通过可直接合；跨目录或改契约开 PR + 1 人看。
- 契约只有 A 改；B/C 不加字段，先发消息。
- 不提交 `.env`、`*.db`、视频、`data/raw/`；推前 `git grep -n -i "sk-\|secret\|token\|password"`。
- 一个人多开 AI 用 `git worktree`。

---

## 相关文档

| 文档 | 用途 |
|---|---|
| `docs/08_开工与分工流程_20261204.html` | 谁先建什么、依赖链、B/C 分工、OAuth/存储决策、兜底 |
| `docs/09_今晚任务板_20261204.md` | A/B/C 今晚可勾选任务、同步点、外部输入 |
| `docs/02_CONTRACTS.md` | 当前接口与字段；改契约先改这里 |
| `docs/01_ARCHITECTURE.md` | 当前分层、请求流、存储、离线、安全 |
| `docs/briefs/B_前端_RAG_OAuth.html` | B 的交付包（含 12/4 增补） |
| `docs/briefs/C_数据_部署_评测_提交.html` | C 的交付包（含 12/4 增补） |
| `docs/05_SUBMISSION.md` | 提交物与检查清单（时间以 08 为准） |
