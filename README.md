# AI × 出海 · 工程目录（2026-12-04）

> 知乎黑客松 S3 · 3 人队 · 提交窗口 12/5 10:00 – 12/7 10:00
> 仓库：<https://github.com/jaredpeng-bot/zhihu-s3-ai-go-global>（Private）
> 产品权威：`../00_项目总览.html`、`../02_产品架构.html`
> 工程/协作权威：`docs/总计划_20261204.html`、A/B/C 工作包、`docs/02_CONTRACTS.md`

---

## 60 秒看懂

- **做什么**：面向想入行 B2B 外贸的零基础个人，陪他从「我能不能做」走到「第一笔钱到账」的角色化 AI 团队工作台。
- **当前栈**：React 19 + Vite + TypeScript（`frontend/`）构建成自包含 `prototype/index_v5.html`；FastAPI 薄后端 + SQLite（项目/会话）+ JSON 知识库（BM25）。
- **React 是正式前端**：源码在 `frontend/`，`prototype/index_v5.html` 是 `npm run build` 产物，不要手改；legacy engine 只做兼容。
- **存储**：B 档主（SQLite `projects` + 6 位项目码），A 档兜底（localStorage）；OAuth P1 叠在匿名之上，没凭证就隐藏登录。
- **怎么交**：可运行 Demo + 产品说明；私有仓库评委打不开，提交交 zip 或临时 public。

---

## 本地启动

```powershell
# 0. 前端（React → prototype/index_v5.html）
#    若 frontend/ 还没合并，跳过这一步，直接用已提交的 prototype/index_v5.html
cd D:\知乎黑客松_出海\04_开发\frontend
npm ci
npm run build
cd ..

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
├── frontend/                # React 19 + Vite 源码（B；合并 React 分支后生效）
│   ├── src/
│   └── scripts/publish.mjs  # 构建后写回 prototype/index_v5.html
├── prototype/
│   ├── index_v5.html        # 构建产物，不要手改
│   └── legacy-engine.html   # 兼容引擎
├── data/
│   ├── schema.sql           # SQLite 表结构
│   └── knowledge.json       # C 产出；当前为空数组
├── deploy/
│   ├── Dockerfile
│   ├── docker-compose.yml
│   └── README.md
├── docs/
│   ├── 02_CONTRACTS.md      # 当前接口契约
│   ├── 总计划_20261204.html
│   ├── A_工作包_20261204.html
│   ├── B_工作包_20261204.html
│   ├── C_工作包_20261204.html
│   ├── 08_开工与分工流程_20261204.html
│   ├── 09_今晚任务板_20261204.md
│   └── briefs/archive_20261203/   # 旧 B/C brief，仅存档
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
| **A** | 契约、Agent、`/api/chat`、集成与提交 | `backend/app/api/chat.py`、`backend/app/agent/`、`docs/02_CONTRACTS.md` |
| **B** | React 前端、构建产物、ProjectStore、项目码/登录 UI、RAG、角色 prompt、视频 | `frontend/`、`prototype/`、`backend/app/rag/`、`backend/agent/prompts/` |
| **C** | `/api/projects`、`/api/auth`、OAuth key、SQLite 持久化、知识库、部署、评测、产品说明/提交包 | `backend/app/api/projects.py`、`auth.py`、`data/`、`deploy/`、`eval/`、`docs/submission/` |

> 以上是默认 owner，不是锁死：实现方式、代码结构、任务顺序由 owner 决定；跨目录先沟通，换 owner 群里公告。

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
| `docs/总计划_20261204.html` | **唯一总计划**：目标、范围、架构、分工、里程碑、git 规则、兜底 |
| `docs/架构讲义_Agent_20261204.html` | A 的架构地图 + Agent 七讲顺序 + 标识符小抄 |
| `docs/A_工作包_20261204.html` | A 与用户一起写：契约、chat/agent、guards、eval、集成、提交 |
| `docs/B_工作包_20261204.html` | B 自己搞：前端、ProjectStore、项目码/登录 UI、RAG、视频 |
| `docs/C_工作包_20261204.html` | C 自己搞：projects/auth 后端、OAuth key、数据、部署、评测、提交包 |
| `docs/09_今晚任务板_20261204.md` | 可勾选任务、同步点、外部输入 |
| `docs/02_CONTRACTS.md` | 当前接口与字段；改契约先改这里 |
| `docs/01_ARCHITECTURE.md` | 当前分层、请求流、存储、离线、安全 |
| `docs/08_开工与分工流程_20261204.html` | 详细依赖、等待窗口、兜底（参考，分工以工作包为准） |
| `docs/briefs/archive_20261203/` | 旧 B/C brief，仅存档参考 |
| `docs/05_SUBMISSION.md` | 提交物与检查清单（时间以总计划为准） |
