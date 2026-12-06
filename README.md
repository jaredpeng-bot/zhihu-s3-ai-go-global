# 知海 · International Trade Workspace

**知乎黑客松 S3「AI × 出海」参赛作品**

给想入行 B2B 外贸的零基础个人，一份从「我能不能做」走到「第一笔钱到账」的 AI 陪跑工作台。

[![ci](https://github.com/jaredpeng-bot/zhihu-s3-ai-go-global/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jaredpeng-bot/zhihu-s3-ai-go-global/actions/workflows/ci.yml)
[![backend](https://img.shields.io/badge/backend%20tests-175%20passed-brightgreen)](#测试与评测)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**在线体验**：<https://8.218.246.250.sslip.io> · 桌面 Chrome / Edge · 匿名即可用

| 工作概览 | 起步计划 |
|---|---|
| ![工作概览](docs/demo/v3/overview-desktop.png) | ![起步计划](docs/demo/v3/onboarding-plan.png) |
| **市场与选品（成本测算）** | **产品详情** |
| ![市场测算](docs/demo/v3/market-cost-estimate.png) | ![个人档案](docs/demo/b-work-package/profile-desktop.png) |

---

## 它解决什么问题

一个兼职英语老师想开始做外贸。她能和海外买家沟通，有三万元预算，却没有工厂资源，也无法亲自验厂。她刷到一条「某品类很火」的经验之后，真正卡住她的是三个更具体的问题：

1. **这个方向适合「我这个人」吗？** —— 不是「哪个品类热」，而是先按她的时间、资金、语言、供应条件排掉做不了的。
2. **供应商的哪句话必须拿到书面依据？** —— 报告覆盖哪个型号、出具日期是哪天，谁能核验。
3. **条件还没问清的时候，我能走到哪一步？** —— 允许停在半路、允许放弃，不假装已经跑通。

互联网不缺外贸知识，缺的是**判断和顺序**。知海围绕这些每天都会遇到的决定来设计。

## 我们怎样把 AI 放进这条链路

这一版最核心的设计决策是：**数字和判断来自确定性规则，模型只负责追问、解释、起草和结构化动作提议。**

| 层 | 谁来做 | 说明 |
|---|---|---|
| 规则引擎 | 纯函数（TypeScript / Python） | 市场评分、品类筛选、成本测算、单据一致性检查。可复现、可单测、可解释 |
| 证据检索 | JSON 知识库 + BM25 | 每条资料带 `source{url, date, grade}`；返回 id/标题/摘要/出处/等级，不返回结论 |
| 模型 | 四角色 + 三个只读角色 | 规划师（起步/选品）、运营（获客）、业务员（客户/供应商/订单）、总管（全局记忆与兜底）；法务/财务/客服只读复核 |
| 编排层 | runtime | 角色只能返回 `state_patch` 与 `propose_action`；字段白名单、角色写入权限、数字溯源、日期溯源、越权动作拒绝都由编排层校验 |

三条硬边界：

- **模型不产出数值字段。** 涉及金额、评分、汇率的字段只能由规则引擎计算；模型提出但无来源的数字会被护栏拦下。
- **AI 的动作要用户确认。** 13 类动作（开实体、起报价、建订单草稿、聚焦某个角色…）以确认卡形式呈现，确认后才落库，`appliedActions` 幂等。
- **在线 / 离线 / 失败三种状态显式标注。** 模型不可用时回退到离线规则与模板，并明确告诉用户"当前是离线"，不把降级伪装成在线。

> 知识库当前 145 条，集中在德国（99）与美国（46）。越南、沙特、印尼无覆盖时直接展示缺口，不编内容。

## 技术架构

```
frontend/  React 19 + Vite + TS + antd
   │  单一 ProjectState（profile / 市场 / 产品 / 供应商 / 客户 / 订单 / 对话）
   │  bridge-v3：与 legacy 引擎互通，业务快照 + 统一写入
   ▼
prototype/index_v5.html   ← 构建产物（自包含单文件，不要手改）
   │
   ▼
backend/  FastAPI + Pydantic v2
   ├── api/chat.py        角色化对话，返回 reply / state_patch / actions / citations / mode_reason
   ├── api/projects.py    SQLite 项目持久化 + 6 位项目码恢复（乐观锁 409）
   ├── api/auth.py        知乎 OAuth（P1，无凭证时入口自动隐藏）
   ├── agent/             runtime · tools · guardrails · trace · eval_runner
   └── knowledge.py       BM25（字符 bigram），纯 Python，无向量库
   │
   ▼
data/  schema.sql + knowledge.json（JSON 知识库，启动时校验，>1000 条才考虑 FTS5）
```

几个刻意的取舍：

- **不用向量库。** 145 条资料用 BM25 + 市场/品类过滤就够，且每条命中都能给出可点开的出处；上万条再换。
- **无状态后端。** 一次请求带状态快照进出，不建 sessions/messages 表；SQLite 只存项目与审计。
- **离线优先。** 断网时界面全跑，Agent 回退到回放/模板并标注。
- **存储双档。** B 档 SQLite + 6 位项目码为主，A 档 localStorage 兜底，远端不可用时自动接管并标「仅本地」。

## 快速开始

```bash
git clone https://github.com/jaredpeng-bot/zhihu-s3-ai-go-global.git
cd zhihu-s3-ai-go-global

cp .env.example .env          # 不填 LLM_API_KEY 也能跑，走离线规则模式
python -m pip install -e "./backend[dev]"
python scripts/init_db.py
uvicorn app.main:app --reload --app-dir backend --port 8000
```

打开 <http://localhost:8000/> —— 后端会直接托管 `prototype/index_v5.html`。
健康检查 <http://localhost:8000/api/health> 返回 `ok / llm / knowledge_items`。

前端源码改动后重新构建（产物写回 `prototype/index_v5.html`）：

```bash
cd frontend && npm ci && npm run build && cd ..
```

> 只看效果不需要 `npm`，仓库里已经有构建好的 `prototype/index_v5.html`。

## 测试与评测

所有数字都是本地实测，命令可复现：

| 套件 | 命令 | 结果 |
|---|---|---|
| 后端 | `python -m pytest backend -q` | **175 passed** |
| 代码风格 | `ruff check backend` | 通过 |
| 证据校验 | `python scripts/check_evidence.py` | 145 条通过 |
| Agent 评测 | `python -m app.agent.eval_runner` | 21 / 21 |
| 前端规则 / 浏览器 / 三表 / Store | `npm run test:rules` `test:browser` `node tests/table-v3.mjs` `test:store` | 通过 |
| UI 冒烟 / 九步导览 | `node scripts/smoke_ui.mjs` / `node frontend/tests/tour-v3.mjs` | 16 / 16 |

CI（`.github/workflows/ci.yml`）在每次 push 与 PR 上运行 backend（pytest + ruff + OpenAPI 同步）、frontend（typecheck + build + 产物零 diff）与 UI smoke。

评测口径：只报实测通过数，不写「准确率 95%」这类没有测试集的数字。

## 目录

```
backend/
  app/
    main.py            FastAPI、静态页、health
    api/               chat / projects / auth
    agent/             runtime · tools · guardrails · trace · eval_runner
    rag/               知识检索
    models.py          Pydantic 契约（OpenAPI 由它生成，前端类型从它同步）
  tests/               175 个后端测试
frontend/
  src/                 React 工作台（App / engine / bridge-v3 / workspaces-v3 / workspace-tour）
  tests/               规则、浏览器、三表、九步导览
prototype/
  index_v5.html        构建产物（自包含单文件）
  legacy-engine.html   兼容引擎（TradeBridge 对接）
data/
  schema.sql           SQLite 表结构
  knowledge.json       知识库（145 条，带 source{url,date,grade}）
deploy/                Dockerfile / compose / 部署说明
docs/
  01_ARCHITECTURE.md   分层、请求流、存储、离线、安全
  02_CONTRACTS.md      接口与字段契约（2.4.1）
  openapi.json         导出的 OpenAPI
  submission/          产品说明计划书、评测报告、证据覆盖、验收记录
eval/                  评测用例与结果
scripts/               初始化、证据校验、OpenAPI 导出、UI 冒烟
```

## 三个人

| | 主责 |
|---|---|
| **A** 彭嘉和 | 契约、Agent 运行时、`/api/chat`、集成与提交 |
| **B** 董子晨 | React 前端、工作台交互、构建产物、角色 prompt |
| **C** gansikun852 | `/api/projects`、OAuth、SQLite 持久化、知识库管线、部署与评测 |

AI 参与方式：三人各自与 AI 结对，实现由各自完成与评审；契约先行，任何跨目录改动走 PR。

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/submission/product-plan.md`](docs/submission/product-plan.md) | **产品说明计划书**（创作缘起、场景价值、技术实现、知乎生态契合度、落地设想） |
| [`docs/01_ARCHITECTURE.md`](docs/01_ARCHITECTURE.md) | 架构分层、请求流、存储与离线策略 |
| [`docs/02_CONTRACTS.md`](docs/02_CONTRACTS.md) | 17 实体、接口契约、状态与错误语义 |
| [`docs/submission/eval-report.md`](docs/submission/eval-report.md) | Agent 评测结果 |
| [`docs/submission/evidence-coverage.md`](docs/submission/evidence-coverage.md) | 知识库证据覆盖（按市场 / 品类） |
| [`docs/submission/r-c3-joint-acceptance.md`](docs/submission/r-c3-joint-acceptance.md) | 三方联验记录 |

## 已知边界

- 只做桌面浏览器（Chrome / Edge），不做移动端适配。
- 会员与支付为演示；知乎 OAuth 为 P1，未配置凭证时登录入口隐藏，匿名可用。
- 知识库覆盖德国、美国；其他市场明确显示"无覆盖"。
- 不做报关、征信、银行的替代判断——只给草稿、清单和风险信号，须由货代/报关行/银行复核。

## License

[MIT](LICENSE)
