# AGENTS.md · AI 协作契约（2026-12-06 当前版）

> 本文件是所有 AI（Claude Code、Codex、Cursor、Kimi）在本仓库工作的总规则。
> 与旧文档冲突时：产品口径看 `../00_项目总览.html` / `../02_产品架构.html`；工程口径看 `docs/08_开工与分工流程_20261204.html` 与 `docs/02_CONTRACTS.md`。
> `docs/01_ARCHITECTURE.md`、`docs/03_WORKFLOW.md`、`docs/04_TASKS.md` 是 11/29 旧版，只保留「评审原则、数据来源、诚实边界」，技术栈与排期以本文件为准。

## 1. 项目与栈

- 项目：知乎黑客松 S3「AI × 出海」· 面向 B2B 外贸新手的角色化 AI 团队工作台。
- 工作目录：`D:\知乎黑客松_出海\04_开发`。
- **当前栈**：React 19 + Vite + TypeScript（`frontend/`）构建成自包含 `prototype/index_v5.html`；FastAPI 薄后端 + SQLite（项目/会话）+ JSON 知识库（BM25，不用向量库）。
- **React 是正式前端**：源码在 `frontend/`，`prototype/index_v5.html` 是 `npm run build` 产物，不要手改；`prototype/legacy-engine.html` 只做兼容，不再新增页面。
- 关键时间：12/5 10:00–12/7 10:00 提交窗口；12/6 迭代。

## 2. 目录所有权（只改自己的）

| 路径 | Owner | 说明 |
|---|---|---|
| `backend/app/api/chat.py`、`agent/`、`core/`、`main.py`、`config.py`、`models.py`、chat 相关 tests、`scripts/{init_db,export_openapi}.py`、`docs/02_CONTRACTS.md`、`.github/` | A | 契约、chat/Agent、集成、提交 |
| `frontend/`、`prototype/legacy-engine.html`、生成的 `prototype/index_v5.html`、`backend/app/rag/`、`backend/app/knowledge.py`、`backend/app/api/knowledge_api.py`、`backend/agent/prompts/*.md` | B | React 前端、构建产物、RAG、角色 prompt、视频 |
| `backend/app/api/projects.py`、`auth.py`、`db.py`、`data/`、`deploy/`、`eval/`、`docs/submission/`、`scripts/check_evidence.py` | C | 项目/OAuth 后端、持久化、部署、数据、评测、提交材料 |

**一个文件同一时间只有一个写者，人和 AI 都算。** 需要改别人目录，先发请求，不直接动手。

> 交接说明：`projects.py`、`auth.py`、`db.py` 是 A 先搭的骨架，已交给 C；`knowledge.py`、`knowledge_api.py` 交给 B。A 不再修改这些文件。B/C 可以重写实现，但不得改契约字段。
>
> **默认 owner，不是锁死**：实现方式、代码结构、任务顺序、优化方案由 owner 自己定；跨目录先沟通，换 owner 群里公告。只有契约字段、验收、截止、main 可运行、不编数据这 5 条硬约束。

## 3. 硬规则

1. 数字只能来自数据文件、前端已算好的 facts 或用户输入；模型不得生成价格、关税、认证费用、市场规模。
2. 契约文件 `docs/02_CONTRACTS.md` 只有 A 能改；改一次要更新版本号并重生成 `docs/openapi.json`。
3. 角色只能返回 `state_patch`，由编排层校验合并；禁止角色直接写 localStorage 或 SQLite。
4. 状态只有一份 `ProjectState`：浏览器 localStorage 是兜底，SQLite `projects.state_json` 是主档；不要造第三份。
5. 每个数字/引用要么能点回来源，要么标「示例」；回放必须标「回放」，不得冒充实时。
6. 每个任务必须有可执行验收：`pytest` / `scripts/check.ps1` / 截图 / 接口 curl。
   - 后端：`cd backend && python -m pytest -q`
   - 前端：`cd frontend && npm ci && npm run typecheck && npm run build`，再 `git diff --exit-code -- prototype/index_v5.html`
   - UI 冒烟：启动后端后 `TEST_BASE_URL=http://127.0.0.1:8770/ node scripts/smoke_ui.mjs`；完整回归 `node frontend/tests/browser.mjs`
   - 浏览器自动探测 Chrome/Edge，也可用 `CHROME_PATH` 指定；CI 的 `ui-smoke` job 用 Node 22 + `google-chrome`。
7. 密钥只放 `.env` 或部署平台 Secret；不进前端、不进 Git、不进日志。

## 4. 当前接口（详见 `docs/02_CONTRACTS.md`）

- `GET /api/health`
- `POST /api/chat` → `reply / state_patch / citations / finish_step / warnings`
- `POST /api/knowledge` → BM25 top-k，无结果返回空数组
- `/api/projects/*` 五端点：current / create / save / resume / delete
- `/api/auth/zhihu/*` 五端点：start / callback / confirm / me / logout（无凭证时隐藏登录）

## 5. 工作协议

### 5.1 先计划，后写代码

每次任务先输出 5 行，等人确认：

```text
1. 我理解的任务
2. 我要改的文件
3. 我不改的文件
4. 我准备加的测试
5. 我不确定/需要拍板的
```

### 5.2 测试先行

- API：先写 `httpx`/`TestClient` 用例，再写路由。
- 前端：先写加载/空/错误态，再接真实数据。
- Agent：先写 trace 断言（工具序列 + 数字溯源），再调 prompt。
- 数据：先让 `scripts/check_evidence.py` 通过，再进库。

### 5.3 五个 stop 条件

遇到以下任一，停下来问人，不许自己决定：

1. 需要改契约字段或新增端点。
2. 需要加新的后端服务/数据库/向量库；前端 Node/Vite 构建已批准，不算新增。
3. 需要改别人目录。
4. 数据缺来源或数值对不上。
5. 验收用例本身有歧义。

### 5.4 禁止清单

- 禁止新建第二套前端；React 源码在 `frontend/`，`prototype/index_v5.html` 是构建产物，不要手改。
- 禁止在 legacy engine 里新增页面；兼容修复可以，新页面在 React 里做。
- 禁止模型生成 `Market` / `Category` 的数值字段。
- 禁止把示例数据写成真实数据；禁止编知乎 URL/日期/引用。
- 禁止 UI 出现「预测/保证/稳赚/市场规模/增长率」。
- 禁止把 App Key、LLM Key、access_token 写进前端或提交到仓库。
- 禁止手改 `docs/openapi.json`（用脚本生成）。

## 6. Git 与评审

- `main` 始终可运行；短分支 `feat/<人>-<任务>`，活不过一天。
- 自己目录自检通过可直接合并；跨目录或改契约必须开 PR + 1 人看。
- 不 force push `main`；main 红了，最后合并的人 15 分钟内修或 revert。
- 写和审尽量不同模型；今晚只对「契约、金额数字、提交链接」做交叉检查。
- 一人多开 AI 时用 `git worktree`，每个窗口独立目录。

## 7. 一句话

先让状态可注入、数字可追溯、断网可演示；再谈完整。任何让主链变慢的“优化”，今晚不做。
