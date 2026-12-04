# 01 · 当前技术架构（2026-12-04）

> 取代 2026-11-29 的 React 七屏架构。产品口径看 `../../00_项目总览.html` / `../../02_产品架构.html`；
> 协作与分工看 `08_开工与分工流程_20261204.html`；接口字段看 `02_CONTRACTS.md`。

---

## 1. 一句话

单文件 HTML 工作台 + FastAPI 薄后端 + SQLite（项目/会话）+ JSON 知识库（BM25）。
前端负责交互、规则计算和离线兜底；后端负责角色化对话、检索、项目持久化和 OAuth；模型只做叙述与提议，数字由前端/规则产出。

---

## 2. 组件

| 层 | 文件/目录 | 职责 | Owner |
|---|---|---|---|
| 前端 | `prototype/index_v5.html` | 9 步引导、规划师、业务员/运营、名词抽屉、今日关键、ProjectStore 适配 | B |
| API | `backend/app/api/chat.py` | `POST /api/chat`：角色 prompt、`state_patch`、引用、护栏 | A |
| 项目存储 | `backend/app/api/projects.py` | `projects` 表 CRUD、6 位项目码、version 409 | C |
| 认证 | `backend/app/api/auth.py` | 知乎 OAuth start/callback/confirm/me/logout；App ID/Key | C |
| 检索 | `backend/app/knowledge.py` | `data/knowledge.json` + 字符 bigram BM25 | B 实现，C 供数 |
| 数据 | `data/knowledge.json`、`data/schema.sql` | 知识库、SQLite 表结构 | C / A |
| 部署 | `deploy/` | Docker、持久卷、HTTPS | C |

---

## 3. 请求流

### 3.1 对话

```text
浏览器（ProjectState + facts）
  → POST /api/chat {role, step, message, state, facts, history}
  → 编排层：角色 prompt + facts 摘要 + 最近 6–10 轮 + top-k 知识
  → LLM 返回 {reply, state_patch, citations, finish_step, warnings}
  → 编排层校验（字段白名单、数字来源、版本）
  → 前端合并 state_patch → 重渲染 + ProjectStore.save()
```

- `/api/chat` 本身无状态；项目状态由前端发送，或由 `project_id` 关联的 `projects.state_json` 读取。
- 角色只能“提议修改”，不能直接写库；合并只发生在编排层/前端 store。
- 模型不得生成价格、关税、认证费用、市场规模；数字来自 `facts` 或用户输入。

### 3.2 项目持久化（两套都做）

```text
ProjectStore
  ├─ LocalStore  → localStorage（立即写，离线可用）
  └─ RemoteStore → /api/projects/*（1.5s 防抖，失败回退 Local）
```

- 主档：SQLite `projects(id, code, owner_type, owner_id, state_json, version, updated_at)`。
- 项目码：6 位 Crockford Base32（去掉 0/O/1/I），用于换设备续接。
- 冲突：`PUT` 带 `base_version`，不一致返回 409 + 最新项目；前端载入最新，不静默覆盖。
- 远端不可用：隐藏项目码入口，顶部 chip 显示「仅本地」，后台重试。

### 3.3 OAuth（可选层）

```text
GET /api/auth/zhihu/start
  → 生成 tx，写 HttpOnly + SameSite=Lax 的 oauth_tx Cookie（10 分钟）
  → 302 到 https://openapi.zhihu.com/authorize?redirect_uri=…&app_id=…&response_type=code
GET /api/auth/zhihu/callback?authorization_code=…
  → 验 oauth_tx + oauth_state；POST /access_token 换 token；GET /user
  → upsert users；建 pending session；302 /?oauth=confirm
POST /api/auth/zhihu/confirm
  → 用户确认「以 @昵称 继续」；建 session Cookie；把匿名项目绑到 user
```

- 知乎回调实测不返 `state`：用一次性 `oauth_tx` Cookie + 二次确认缓解登录 CSRF，不宣称标准 state 校验通过。
- token 1 小时、无 refresh；过期清 session，提示重新登录。
- 没有 App ID/Key、回调失败、token 过期：隐藏登录入口，匿名 + 项目码照常。
- `zhihu_uid` 是 int64，超过 JS 安全整数：后端存 TEXT，前端不转 Number。

---

## 4. 数据

### 4.1 SQLite

| 表 | 用途 |
|---|---|
| `projects` | 项目状态、项目码、归属（anon/user）、version |
| `users` | OAuth 用户：zhihu_uid(TEXT)、hash_id、昵称、头像、最后登录 |
| `sessions` | 应用会话：session_id、user_id、access_token（仅服务端）、过期时间 |
| `oauth_state` | 一次性 tx、pending_user_id、pending_session_id |

- 单实例、单 uvicorn worker；开启 WAL；短事务。
- `data/app.db` 不进 git；部署必须挂持久目录，重启容器后项目仍在。
- 多实例/高并发不在今晚范围；需要时再升 Postgres/Redis。

### 4.2 知识库

- `data/knowledge.json` 随代码进仓库/镜像；服务启动加载进内存。
- 检索：先按 `marketId` / `categoryId` 过滤，再字符 bigram BM25；返回 top-k。
- 无结果返回 `{"items":[]}`；不编造、不用旧数据冒充实时。
- 不是向量库：没有 embedding、FAISS/Chroma/pgvector；1000 条以上再考虑 SQLite FTS5/向量。
- 每条必须有 `url/date/grade`；`grade` A=官方/一手，B=高赞社区/可核验，C=示例/待核验。

---

## 5. 离线与降级

| 情况 | 行为 |
|---|---|
| 后端不可达 / 6s 超时 | 前端切模板回复，标「离线规则」；ProjectStore 写本地 |
| 无 LLM Key / `AGENT_MODE=offline` | `/api/chat` 返回模板回复，标 `mode=offline` |
| SQLite/API 不可用 | 隐藏项目码；A 档 localStorage 继续 |
| OAuth 无凭证 / 失败 / 过期 | 隐藏登录；匿名 + 项目码继续 |
| 知识库为空 | `/api/knowledge` 返回空数组；UI 提示「知识库准备中」 |

---

## 6. 部署

- 首选 CloudBase 云托管/Run（Docker）或国内云主机 + Docker + Caddy；AiWorks 仅 Node，不适用。
- `data/` 必须是持久目录；否则重启丢项目。
- 环境变量：`APP_BASE_URL`、`SESSION_SECRET`、`LLM_*`、`ZHIHU_OAUTH_*`。
- OAuth 回调 URL 必须与赛事页面登记逐字符一致（协议/域名/路径/末尾斜杠）。
- 单 worker；日志落盘；不打印 token/App Key。

---

## 7. 已知边界（答辩要主动说）

- OAuth 无 state、无 refresh token；登录是可选层，不是账号体系。
- 知识库是示例/公开数据，不号称全量；每条标注来源与等级。
- 项目状态是单用户单项目；不是多租户/团队协作。
- 不提供客户名单、不预测市场、不替代报关行/征信/银行。
- `ProjectState` 只存任务必需字段，不存身份证/手机号/住址。

---

## 8. 变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v2.0 | 2026-12-04 | 重写：单文件 HTML + FastAPI + SQLite 双档 + OAuth P1；删除 React/七屏/SSE 旧架构 |
