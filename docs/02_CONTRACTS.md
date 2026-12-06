# 02 · 接口契约（2026-12-06 当前版）

> 版本：2.4.1 · 取代 2026-11-29 的 12 接口版本（`/api/diagnose`、`/api/funnel`、`/api/agent/run` SSE 等已作废）。
> 任何字段变更先改本文件，A 批准后版本号 +0.1，并运行 `python scripts/export_openapi.py`。
> 前端只依赖本文件；B/C 不得自行加字段。

---

## 1. 通用约定

- Base URL：同源，`/api/...`；本地 `http://localhost:8000`。
- 编码：UTF-8；时间：ISO 8601 带时区（`2026-12-04T15:00:00+08:00`）。
- 认证：匿名项目用 `project_id` Cookie；登录后用 `session_id` Cookie；均为 HttpOnly、SameSite=Lax，HTTPS 下加 Secure。
- 错误格式：

```json
{ "detail": { "code": "VERSION_CONFLICT", "message": "base_version 与当前版本不一致" } }
```

- 字段命名统一：`url`（不是 source）、`marketId`、`categoryId`、`grade`、`updatedAt`。
- `zhihu uid` 是 int64，超过 JS 安全整数：后端以字符串返回，前端不得转 Number。
- 错误语义：只有模型/运行时异常在 `/api/chat` 软降级为 `mode=offline`；请求校验 422、鉴权 401/403、限流 429、版本冲突 409 保留原语义，不吞成 200。

---

## 2. ProjectState（唯一状态）

```json
{
  "version": 2,
  "profile": {
    "budget": 50000,
    "time": "part",
    "english": "ok",
    "supply": "none",
    "risk": "low"
  },
  "facts": {
    "marketId": "DE",
    "categoryId": "pet-leash",
    "unitCost": 42.7,
    "suggestPrice": 89.0,
    "floorPrice": 61.5
  },
  "pending": {
    "categoryId": "pet-leash"
  },
  "decisions": [
    { "at": "2026-12-04T15:00:00+08:00", "key": "market", "value": "DE", "reason": "认证可控、客单价高" }
  ],
  "marketId": "DE",
  "categoryId": "pet-leash",
  "step": 3,
  "history": [
    { "role": "planner", "summary": "预算 5 万、德国、宠物用品", "at": "2026-12-04T15:00:00+08:00" }
  ],
  "updatedAt": "2026-12-04T15:00:00+08:00"
}
```

字段枚举（前后端唯一口径，2026-12-06 起）：

| 字段 | 取值 |
|---|---|
| `profile.budget` | 正整数（元）或 `null`（未知，不得用 0 或示例值填充） |
| `profile.monthlyBudget` | 正整数（元/月）或 `null`；后续每月可投入，不参与评分 |
| `profile.cashReserve` | 正整数（元）或 `null`；可动用流动资金/储备，不参与评分 |
| `profile.time` | `full` / `part` / `weekend` |
| `profile.english` | `ok` / `need_translate` |
| `profile.supply` | `none` / `1688` / `factory` |
| `profile.risk` | `low` / `mid` / `high` |
| `profile.market` | `eu` / `us` / `sea` / `me` / `any` |
| `profile.travel` | `true` / `false` |
| `marketId` | `DE` / `US` / `VN` / `SA` / `ID` |
| `categoryId` | `pet-leash` / `fabric-box` / `silicone-mat` / `phone-case` / `earbuds` / `glass-jar` / `perfume` / `toy-blocks` / `furniture` |

旧文档里的 `part-time`、`conservative`、`language`、`supplyChain` 都是错的，前端实际用上表；出现旧值按未知处理，不映射成新值。

规则：

- `profile` / `facts` / `pending` / `decisions` / `marketId` / `categoryId` / `step` 可写；`version` / `updatedAt` 服务端维护；`history` 只存最近 6–10 条摘要（不存全文）。
- 模型推测的字段先写 `pending`；用户确认后才进 `facts`。
- 没有来源的数字不得写进 `facts`；前端已算好的数字放 `facts`，模型只引用不改写。

---

### 2.1 workspace 扩展（2026-12-05）

由项目负责人确认增加可选字段 `workspace`（JSON object），保存现有单文件前端的完整界面状态，包括供应商、订单、确认记录和本地对话。旧项目缺少此字段时，前端从档案、市场、品类和步骤恢复。

- 仅 ProjectStore 读写此字段，沿用现有 projects 端点；服务端继续把 state 当 JSON 保存。
- `workspace.version` 是前端本地格式版本，与项目乐观锁版本无关；乐观锁仍使用响应中的 `version` 和请求中的 `base_version`。
- 不向 /api/chat 发送 workspace；角色 state_patch 白名单不包含 workspace。
- workspace 内的示例标记和事实来源必须保留；其中的记录不等同于已核验事实。

### 2.2 workspace 增量字段（V3，A 已批准，2026-12-06）

只在 `workspace.uiV2` 内做增量，**不升 `workspace.version`、不改 ProjectState 顶层**：

```json
{
  "uiV2": {
    "onboarding": {
      "entryAnswered": true,
      "experience": "new | experienced",
      "status": "not_started | in_progress | completed",
      "completedAt": "2026-12-06T18:00:00+08:00"
    },
    "notificationMeta": {
      "profile-missing:c12": {
        "readAt": "2026-12-06T18:00:00+08:00",
        "manualDoneAt": null,
        "manualDoneReason": ""
      }
    }
  }
}
```

- 缺失字段按默认值补齐（`entryAnswered=false`、`status=not_started`）；重复迁移必须幂等，不覆盖已有值。
- `notificationMeta` 只存"已读 / 人工标记已处理"的元数据；提醒本身由事实规则派生，不落库。
- 这些字段只经 `/api/projects/*` 的 JSON 保存，**不进入 `/api/chat`**，也不在 `state_patch` 白名单里。
- 旧项目没有这些字段时保持可读；不允许用默认值反推“用户已确认”。

### 2.3 workspace 产品链（V3，A 已批准，2026-12-06）

沿用 2.2 的增量原则：产品链放 `workspace.uiV2`，不升 `workspace.version`、不改 ProjectState 顶层。后端继续把 workspace 当 JSON 保存，不解析这些字段。

```json
{
  "uiV2": {
    "currentProductId": "prod-primary",
    "productsMigrated": true,
    "products": [
      {
        "id": "prod-primary",
        "name": "宠物牵引绳",
        "marketId": "DE",
        "categoryId": "pet-leash",
        "status": "active",
        "source": "选品确认",
        "createdAt": "2026-12-06T18:00:00+08:00",
        "updatedAt": "2026-12-06T18:00:00+08:00"
      }
    ],
    "productSuppliers": [
      {
        "productId": "prod-primary",
        "supplierId": "s-3",
        "role": "primary",
        "source": "迁移关联",
        "updatedAt": "2026-12-06T18:00:00+08:00"
      }
    ],
    "productCustomers": [
      {
        "productId": "prod-primary",
        "customerId": "c-12",
        "source": "迁移关联",
        "updatedAt": "2026-12-06T18:00:00+08:00"
      }
    ]
  }
}
```

| 字段 | 取值 |
|---|---|
| `products[].id` | 稳定 ID，1–64 位 `[A-Za-z0-9_-]`（`prod-primary` 或 `prod-<8hex>`）；改名不改 ID |
| `products[].name` | 展示名，**不是唯一键**，允许同名 |
| `products[].marketId` / `categoryId` | 第 2 节枚举或 `null`（未知） |
| `products[].status` | `active` / `archived`；旧档若出现 `draft` 按未确认处理，不升级为已确认 |
| `products[].source` | 展示用来源文本：`选品确认` / `从原确认方向导入` / `迁移关联` / 其他；不做枚举校验 |
| `productSuppliers[].role` | `primary` / `candidate`（primary ≠ 已核验；核验状态在供应商主档） |
| `productSuppliers[].replies[]` | 可选；`{id,excerpt,source,receivedOn,decision,nextQuestion,createdAt}`；`decision` 为 `continue/follow_up/hold`；原话与来源必填 |
| `raws[].source`（关系） | 来源文本；`迁移关联` 表示由旧档自动建立 |
| `orders[].productId` | 新增，可空；空 = 待关联 |
| `uiV2.productsMigrated` | 布尔；true 表示产品链迁移已执行 |

规则：

- 一个客户/供应商关联多个产品，用关系表；**不在主档上固定单个 productId**，避免同工厂供两种产品时串档。
- `(productId, supplierId)` 与 `(productId, customerId)` 各只允许一条关系；重复写入按幂等处理。
- 本期一个订单只有一个 `productId`；旧订单一律补 `null` 进「待关联」，不按客户/品类猜。
- 迁移只在起步已确认市场与品类时执行：生成一条 `source=从原确认方向导入` 的产品并设为 `currentProductId`；把真实（非示例）供应商/客户以 `source=迁移关联` 挂到该产品；`uiV2.productsMigrated=true`。否则产品列表为空，不拿默认值造产品。重复执行不得增殖产品/关系。
- 示例（`sample`）记录不进入产品关系，也不进真实统计。
- 旧对话线程保留原 id 可读；新线程带 `productId`；旧线程不强制归属某个产品。
- 回信记录属于「产品-供应商」关系，不复制到供应商主档；旧关系缺 `replies` 按空数组读取。
- `uiV2.acquisitionTasks[]`：获客动作清单 `{id,productId,title,done,sourceActionId,createdAt}`，每产品最多 100 项。
- `uiV2.appliedActions[]`：已确认动作 ID，最近 100 条，用于重复确认去重。
- `workspace.version` 仍为 2；业务实体只经 `/api/projects/*` 保存，不进 `/api/chat`。

旧档迁移样例（只有客户/订单，没有产品字段）：

```json
// 迁移前
{ "customers": [{ "id": "c-1", "name": "PawCraft" }], "orders": [{ "id": "o-1" }] }

// 迁移后：不造产品；旧订单进“待关联”
{
  "customers": [{ "id": "c-1", "name": "PawCraft" }],
  "orders": [{ "id": "o-1", "productId": null }],
  "uiV2": {
    "currentProductId": null,
    "productsMigrated": true,
    "products": [],
    "productSuppliers": [],
    "productCustomers": []
  }
}
```

合法/拒绝请求的可执行样例见 `backend/tests/test_runtime.py` 的「V3 A02」段与 `backend/tests/test_tools_actions.py`。

## 3. 健康检查

### GET `/api/health`

```json
{
  "ok": true,
  "version": "2026-12-06",
  "llm": "offline",
  "llm_configured": false,
  "knowledge_items": 0,
  "db": "ok",
  "time": "2026-12-04T15:00:00+08:00"
}
```

`llm`: `online | offline`，表示配置模式；`llm_configured`: `mode/key/base_url/model` 是否齐全。两者都不是模型连通性探测；真实成功以 `/api/chat` 的 `mode` 和 trace 为准。`db`: `ok | error`。部署后 C 在桌面浏览器验收并截图（本轮不做手机专项验收）。

---

## 4. 对话

### POST `/api/chat`

请求：

```json
{
  "role": "planner",
  "step": 1,
  "message": "我预算 5 万，兼职，想做德国市场",
  "state": { "profile": { "budget": 50000 }, "marketId": "DE" },
  "facts": { "profileSummary": "5 万 / 兼职 / 风险保守" },
  "history": [
    { "role": "user", "summary": "想做外贸但不知道卖什么" }
  ]
}
```

- `role`：`planner | boss | sales | ops | legal | finance | support`。
- `state` 是裁剪后的快照，不是整份 localStorage；前端最多带 10–12 条历史摘要。
- 前端超时 10 秒；失败切模板，不白屏（与第 9 节一致）。

响应：

```json
{
  "reply": "先别选品。你的预算和时间只够走一条轻路径……",
  "state_patch": {
    "profile": { "budget": 50000, "risk": "low" },
    "marketId": "DE",
    "pending": { "categoryId": "pet-leash" }
  },
  "citations": [
    {
      "id": "zh-001",
      "title": "德国宠物用品合规",
      "snippet": "……",
      "url": "https://www.zhihu.com/question/…",
      "date": "2026-11-20",
      "grade": "B",
      "score": 0.82
    }
  ],
  "finish_step": 1,
  "warnings": ["供应商报价未核验"],
  "mode": "online",
  "mode_reason": null,
  "actions": [
    {
      "id": "act_9f3c1a2b4d5e",
      "type": "openEntity",
      "label": "打开客户详情",
      "target": { "entityType": "customer", "entityId": "c12" },
      "payload": null,
      "requiresConfirm": false,
      "contextVersion": "p1:c12:3"
    }
  ]
}
```

`state_patch` 白名单：`profile`、`facts`、`pending`、`decisions`、`marketId`、`categoryId`、`step`。未知字段忽略，前端不得 `Object.assign` 一把梭。

`mode`：`online | offline`。`offline` 时前端显示「离线规则」，`state_patch` 可为空。

`mode_reason`：仅 `mode=offline` 时有值，`online` 必须为 `null`。

| 值 | 含义 |
|---|---|
| `not_configured` | 未配置模型密钥或 `AGENT_MODE` 非 live |
| `llm_timeout` | 模型调用超时 |
| `llm_auth` | 模型 401/403 |
| `llm_rate_limit` | 模型 429 |
| `llm_server_error` | 模型 5xx |
| `llm_exception` | 其他模型异常 |
| `llm_empty` | 模型返回空 |
| `runtime_exception` | 路由层最后兜底 |

`error` 和 `unknown` 不是接口字段：HTTP 超时/401/422/429 由前端记为请求失败（保留输入、可重试）；旧消息缺 `mode` 由前端显示「生成模式未标注」，**不得推断为离线**。

### 角色权限（V3，运行时强制）

| 角色 | 可调用工具 | 可写 `state_patch` |
|---|---|---|
| `planner` | `update_profile` / `select_market` / `select_category` / `mark_step_done` / `propose_action` | 是（上述白名单） |
| `sales` | `propose_action` | 否，一律丢弃 |
| `ops` | `propose_action` | 否 |
| `boss` | `propose_action` | 否 |
| `legal` / `finance` / `support` | `propose_action` | 否；只读检索项目记忆，可打开来源 |

越权调用返回 `ok=false` 回喂模型，不 500；非规划师的 `state_patch` 即使出现也不合并。`step` 与 `finish_step` 因此只由规划师产生。

`boss` 的 facts 只来自当前项目：服务端不保存跨项目摘要，也不接受跨项目 ID；摘要里的每条结论都要能指回源线程/消息。

### `actions`（V3，A 已批准，2026-12-06）

服务端只“提议”界面动作，**不执行写入、不跳转、不接受 URL/函数名**；前端展示候选，用户确认后才经 ProjectStore 写入。

| type | 允许角色 | 需要确认 | 校验 |
|---|---|---|---|
| `openEntity` | 全部 | 否 | 必须有 target；`entityType` 见枚举，`entityId` 为 1–64 位 `[A-Za-z0-9_-]` |
| `startQuote` | sales | 否 | target 必须是客户 |
| `focusCopilot` | 全部 | 否 | 无 target |
| `previewPatch` | planner | 是 | `payload` 键 ⊆ state_patch 白名单；数字必须可溯源 |
| `createCustomer` / `updateCustomer` | sales | 是 | 新建需 `name`；更新需 `customerId` + 变更字段；阶段取已有枚举 |
| `createSupplier` / `updateSupplier` | sales | 是 | 新建需 `name`；更新需 `supplierId` + 变更字段 |
| `createOrderDraft` / `updateOrderDraft` | sales | 是 | `createOrderDraft` 必须有 `productId` + `customerId`；更新需草稿 ID；数字可溯源；日期只收 `YYYY-MM-DD` 且年月日都能在原话/资料里找到；缺的字段为 `null` |
| `advanceOrderNode` | sales | 是 | 订单 ID + 节点名 + 依据；付款/发货节点必须有用户凭证 |
| `addChecklistItem` | ops | 否（点击即采纳） | `productId` + 标题 1–120 字；写入 `uiV2.acquisitionTasks` |
| `copyDraft` | ops | 否 | `text` 1–2000 字；只复制，不写入 |

- 每次响应最多 3 条；`id` 由服务端生成；`contextVersion` 原样回显请求里的 `facts.context.contextVersion`。
- `previewPatch` / `createOrderDraft` 的 `requiresConfirm` 恒为 `true`，客户端不得自行改成自动执行。
- 服务端只能校验形状，**归属校验在客户端**：实体必须属于当前项目且不是示例；上下文切换后 `contextVersion` 不匹配的旧动作一律丢弃；同一 `id` 重复确认只写一次。
- `createOrderDraft` 的 `payload` 字段：`productId`、`customerId`（必填），`supplierId`、`quantity`、`currency`、`unitPrice`、`deliveryDate`、`orderDate`、`terms`（可空）。草稿保存不等于通过报价审批；MOQ、毛利、成本来源和事实锁仍然生效。
- 动作由工具 `propose_action` 产生（模型菜单第 5 个工具）；未知类型、越权类型、无来源数字或日期会被拒绝并写入 `warnings`，不会静默执行。

### `facts.memoryExcerpts`（V3.3 新增，只读）

法务/财务/客服在回答前，由前端检索当前项目记忆并附上摘录：

```json
{
  "memoryExcerpts": [
    {
      "id": "order:o-1",
      "sourceType": "order | dialogue | room | log | customer | supplier | fact | constraint | idea",
      "sourceId": "o-1",
      "at": "2026-12-06T18:00:00+08:00",
      "snippet": "订单 o-1 客户 PawCraft 条款 T/T 30% 定金…"
    }
  ]
}
```

约束：最多 8 条，每条 `snippet` ≤200 字，合计 ≤1500 字；只来自当前项目；后端只读、不落库、不建第二套记忆；回答必须引用 `sourceType/sourceId`，未知 ID 不得当成事实。缺省为空。

### step 与 finish_step（V3 口径）

- `step` 只表示新手起步的 4 个阶段：1 确认约束 → 2 选择市场 → 3 选择品类 → 4 起步方案。订单、单据、物流、收款是业务实体阶段，**不复用 step**。
- `finish_step` 表示“本轮刚完成的是第几步”，不是下一步编号。只有 `mark_step_done` 成功时才返回；前端只在 `finish_step == 当前 step` 时前进到 `finish_step + 1`，不能跳步。
- 后端 `STEP_MIN=1`、`STEP_MAX=4`；`mark_step_done(4)` 要求市场与品类都已确认，完成后停在 4。
- 前端 `applyAgentPatchB` 对 `step` 的接受范围同步为 1–4；第 4 步由确认表提交后写入。
- 已有存档的 `onboardStep` 大于 4 时按 4 处理，不回退、不删数据。

### `facts.context`（V3 新增，A 已批准字段约定）

`/api/chat` 的 `facts` 允许带一个 `context` 对象，描述“用户当前正在看的对象”，只传摘要，不传整份 workspace：

```json
{
  "context": {
    "entityType": "customer | supplier | order | product | market | category | global",
    "entityId": "c12",
    "productId": "p-1",
    "summary": "PawCraft GmbH · 德国 · 已发开发信 · 待报价",
    "provenance": "用户录入 | 示例 | 待核验",
    "relatedIds": ["o3", "s2"],
    "contextVersion": "p1:c12:3"
  }
}
```

约束：`summary` ≤ 300 字；`entityId / productId / relatedIds` 必须是当前项目内的 ID；不得包含 token、Cookie、项目码、真实 UID；前端未选中对象时传 `entityType=global`。`contextVersion` 由前端在切换对象/产品后自增（≤64 字），响应里的动作原样回显它。后端只把它作为提示上下文，不据此写任何业务字段。

### `facts.selectionExplanation`（V3，A 已批准，2026-12-06）

页面规则引擎已经算好的市场/品类解释，只读转发给规划师。**不进 state、不进 `state_patch`、不落库。**

```json
{
  "selectionExplanation": {
    "ruleVersion": "v3-market-1",
    "currentProductId": "prod-primary",
    "topMarkets": [
      {
        "id": "DE",
        "name": "德国",
        "score": 82,
        "reason": "认证可控、客单价高",
        "factors": ["基础分+65", "地域匹配+12"]
      }
    ],
    "categoryHits": ["R03:宠物用品认证成本高"]
  }
}
```

| 约束 | 值 |
|---|---|
| 规模 | `topMarkets` ≤3；每个 `factors` ≤12；`categoryHits` ≤30 |
| 分数 | `score` 为 5–98 的整数；核心资料不全时为 `null`，不造分 |
| 文本 | `reason`、单条 `factor` / `categoryHit` ≤200 字 |
| 引用 | 可选 `citations: string[]`，若出现必须是本次响应 `citations` 的子集 |
| 来源 | 分值由前端引擎计算，服务端**只读不重算、不改权重** |
| 用途 | 规划师只能引用其中的分数、加减项和命中；页面与 AI 同源；UI 必须标注「规则分，不是成功概率」 |

当前前端（B 的 `bridge-v3.ts`）实际发送的就是上表形状；`topMarkets` 是前端按分数排序后的前 3 个。若后续扩展为逐因子的 `market/markets/category` 结构，需先改本节再实现。

### step 与 finish_step（V3 口径）

- `step` 只表示新手起步的 4 个阶段：1 确认约束 → 2 选择市场 → 3 选择品类 → 4 起步方案。订单、单据、物流、收款是业务实体阶段，**不复用 step**。
- `finish_step` 表示“本轮刚完成的是第几步”，不是下一步编号。只有 `mark_step_done` 成功时才返回；前端只在 `finish_step == 当前 step` 时前进到 `finish_step + 1`，不能跳步。
- 后端 `STEP_MIN=1`、`STEP_MAX=4`；`mark_step_done(4)` 要求市场与品类都已确认，完成后停在 4。
- 前端 `applyAgentPatchB` 对 `step` 的接受范围同步为 1–4；第 4 步由确认表提交后写入。
- 已有存档的 `onboardStep` 大于 4 时按 4 处理，不回退、不删数据。

### `facts.context`（V3 新增，A 已批准字段约定）

`/api/chat` 的 `facts` 允许带一个 `context` 对象，描述“用户当前正在看的对象”，只传摘要，不传整份 workspace：

```json
{
  "context": {
    "entityType": "customer | supplier | order | product | market | category | global",
    "entityId": "c12",
    "productId": "p-1",
    "summary": "PawCraft GmbH · 德国 · 已发开发信 · 待报价",
    "provenance": "用户录入 | 示例 | 待核验",
    "relatedIds": ["o3", "s2"],
    "contextVersion": "p1:c12:3"
  }
}
```

约束：`summary` ≤ 300 字；`entityId / productId / relatedIds` 必须是当前项目内的 ID；不得包含 token、Cookie、项目码、真实 UID；前端未选中对象时传 `entityType=global`。`contextVersion` 由前端在切换对象/产品后自增（≤64 字），响应里的动作原样回显它。后端只把它作为提示上下文，不据此写任何业务字段。

### `facts.selectionExplanation`（V3，A 已批准，2026-12-06）

页面规则引擎已经算好的市场/品类解释，只读转发给规划师。**不进 state、不进 `state_patch`、不落库。**

```json
{
  "selectionExplanation": {
    "ruleVersion": "marketScore/v1",
    "inputsUsed": { "budget": 50000, "time": "part", "risk": "low", "english": "ok" },
    "market": {
      "marketId": "DE",
      "total": 82,
      "clamped": false,
      "missing": [],
      "factors": [
        { "key": "base", "label": "基础分", "delta": 65 },
        { "key": "region_match", "label": "地域匹配", "delta": 12 }
      ],
      "hits": ["地域匹配", "语言可覆盖"]
    },
    "markets": [ /* 与 market 同结构，最多 3 个，含当前 market */ ],
    "category": {
      "categoryId": "pet-leash",
      "keep": true,
      "primary": "R03",
      "allHits": [
        { "ruleId": "R03", "severity": "hard", "decision": "exclude", "reason": "……" }
      ]
    },
    "citations": ["zh-001"]
  }
}
```

| 约束 | 值 |
|---|---|
| 规模 | `markets` ≤3；每个 `factors` ≤12、`hits` ≤10；`allHits` ≤30；`reason` ≤200 字；`citations` ≤10 |
| 分数 | `total` 为 5–98 的整数；核心资料不全时 `total=null` + `missing` 列出缺项，不出分 |
| 引用 | `citations` 的 id 必须是本次响应 `citations` 的子集 |
| 来源 | 分值由前端引擎计算，服务端**只读不重算、不改权重** |
| 用途 | 规划师只能引用其中的分数、加减项和命中；页面与 AI 同源；UI 必须标注「规则分，不是成功概率」 |

---

## 5. 知识检索

### POST `/api/knowledge`

请求：

```json
{ "query": "德国宠物牵引绳要做什么认证", "marketId": "DE", "categoryId": "pet-leash", "top_k": 3 }
```

响应：

```json
{
  "items": [
    {
      "id": "zh-001",
      "title": "宠物用品出口德国需要哪些认证？",
      "snippet": "……",
      "url": "https://www.zhihu.com/question/…",
      "date": "2026-11-20",
      "grade": "B",
      "score": 0.82
    }
  ]
}
```

- 先按 `marketId/categoryId` 过滤，再字符 bigram BM25；无命中返回 `{"items":[]}`。
- 不返回空标题/空 URL；不编造、不拿旧数据冒充实时。
- 目标响应 <100ms（内存索引）。

---

## 6. 项目持久化

### GET `/api/projects/current`

按 `project_id` Cookie 取当前项目。无 Cookie / 不存在：`404 {"detail":{"code":"NO_PROJECT","message":"..."}}`。

```json
{
  "id": "b3f1…",
  "code": "7KQ9MX",
  "ownerType": "anon",
  "state": { "…ProjectState…" },
  "version": 3,
  "updatedAt": "2026-12-04T15:00:00+08:00"
}
```

### POST `/api/projects`

请求：`{ "state": { …ProjectState… } }`（可空）。
新建项目，生成 uuid + 6 位 code，设置 `project_id` Cookie。已有 current 时直接返回，不重复建。

### PUT `/api/projects/{id}`

请求：`{ "state": { … }, "base_version": 3 }`。
成功：`{ "id": "…", "version": 4, "updatedAt": "…" }`。
冲突：`409 {"detail":{"code":"VERSION_CONFLICT","message":"…","latest":{…项目…}}}`；前端载入 latest，不覆盖。

### POST `/api/projects/resume`

请求：`{ "code": "7KQ9MX" }`。
按 code 找项目，换绑 `project_id` Cookie，返回项目。无效 code：`404 {"detail":{"code":"CODE_NOT_FOUND"}}`；限流 10 次/分/IP，超出 429。

### DELETE `/api/projects/{id}`

只允许删除当前 `project_id` 对应项目；成功 `{ "ok": true }`，并清 Cookie。

### 项目码

- 6 位，Crockford Base32，去掉 `0/O/1/I`；唯一索引；生成冲突重试 3 次。
- 是 Bearer 凭证：不放 URL query、不写日志、不进截图；输入框提交。

---

## 7. OAuth（P1，可选）

### GET `/api/auth/zhihu/start`

未配置 `ZHIHU_OAUTH_APP_ID/APP_KEY/REDIRECT_URI`：`503 {"detail":{"code":"OAUTH_DISABLED"}}`，前端隐藏入口。
已配置：生成一次性 tx，写 `oauth_tx` Cookie（HttpOnly、SameSite=Lax、10 分钟），302 到：

```text
https://openapi.zhihu.com/authorize?redirect_uri={urlencode(REDIRECT_URI)}&app_id={APP_ID}&response_type=code
```

### GET `/api/auth/zhihu/callback?authorization_code=…`

同时兼容 `code`。校验 `oauth_tx` Cookie + `oauth_state` 未使用；后端用 `app_key` 向
`POST https://openapi.zhihu.com/access_token` 换 token（表单：`app_id/app_key/grant_type=authorization_code/redirect_uri/code`），
再 `GET https://openapi.zhihu.com/user`（`Authorization: Bearer <token>`）。

成功：upsert `users`、建 pending session、写 `oauth_state.pending_*`，302 `/?oauth=confirm`。
失败：`502 {"detail":{"code":"OAUTH_EXCHANGE_FAILED"}}`；不泄露 provider 原始错误。

### POST `/api/auth/zhihu/confirm`

请求：`{ "action": "link_current | load_existing | cancel" }`。

- `link_current`：把当前匿名项目 `owner_type=user, owner_id=user.id`；无项目则新建。
- `load_existing`：载入该用户最近项目；没有则 404。
- `cancel`：删除 pending session，清 `oauth_tx`。
- 成功建 `session_id` Cookie；返回 `{ "user": {…}, "project": {…} }`。

### GET `/api/auth/me`

```json
{
  "oauth_enabled": true,
  "user": { "id": 1, "zhihuUid": "969570047710216200", "name": "昵称", "avatar": "https://…" },
  "project": { "id": "…", "code": "7KQ9MX", "version": 4 },
  "pending": null
}
```

未登录时 `user=null`；`oauth_enabled=false` 时前端隐藏登录入口。

### POST `/api/auth/logout`

删除 session、清 `session_id` Cookie；项目仍归用户。返回 `{ "ok": true }`。

### 协议缺口（必须知道）

- 知乎回调实测不返 `state`：无法做标准 CSRF 校验；用一次性 `oauth_tx` Cookie + 二次确认绑定缓解，不宣称标准 state 校验通过。
- token 1 小时、无 refresh：过期清 session、提示重新登录；不静默切 Access Secret。
- `app_key` 只在后端；`access_token` 只在服务端 `sessions` 表；前端只拿 `session_id`。

---

## 8. 数据文件

### `data/knowledge.json`

```json
[
  {
    "id": "zh-001",
    "query": "德国 宠物用品 REACH",
    "title": "宠物用品出口德国需要哪些认证？",
    "snippet": "……",
    "url": "https://www.zhihu.com/question/…",
    "source": "zhihu",
    "date": "2026-11-20",
    "grade": "B",
    "marketId": "DE",
    "categoryId": "pet-leash",
    "tags": ["合规", "REACH"],
    "fetchedAt": "2026-12-04T10:00:00+08:00"
  }
]
```

必填：`id/query/title/snippet/url/source/date/grade/marketId/categoryId/tags/fetchedAt`。
`grade`：A=官方/一手，B=高赞社区/可核验，C=示例/待核验。C 不得写成 A。

### `data/schema.sql`

唯一 SQLite schema；`scripts/init_db.py` 执行；`app.db` 不进 git。

---

## 9. 超时与降级

| 环节 | 超时 | 失败行为 |
|---|---|---|
| 前端 `/api/chat` | 10s | 切模板，标「离线规则」 |
| 后端单次 LLM | 8s | 返回 `mode=offline` + 模板 |
| 工具循环总预算 | 10s | 按当前结果返回，warnings 说明 |
| `/api/knowledge` | 100ms 目标 | 返回空数组 |
| 项目保存 | 5s | 写本地，chip「仅本地」，后台重试 |
| OAuth 换 token | 10s | 502，前端提示，匿名继续 |

---

## 10. 变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| 2.4.1 | 2026-12-07 | 产品关系新增可选 `replies[]`；订单动作区分订单草稿与报价草稿；旧客户端整份回写保护（缺新版结构返回 409） |
| 2.4.0 | 2026-12-07 | V3.3：新增 `monthlyBudget/cashReserve`；动作扩展客户/供应商/订单编辑与获客清单；角色新增 legal/finance/support；`facts.memoryExcerpts`；`uiV2.acquisitionTasks/appliedActions` |
| 2.3.0 | 2026-12-06 | 产品链：`uiV2.products/productSuppliers/productCustomers`、`uiV2.currentProductId/productsMigrated`、订单 `productId`；`facts.selectionExplanation`；`ChatResponse.actions` 与 `mode_reason`；角色工具/写入权限表；`facts.context` 增加 `productId/contextVersion` |
| 2.2.1 | 2026-12-06 | V3 口径：step 固定 1–4、`finish_step` 定义为“完成第几步”；修正正文 6 秒残留为 10 秒；批准 `facts.context` 摘要字段；订单阶段不复用 step |
| 2.2.0 | 2026-12-06 | health 增加 `llm_configured`；前端 10s / 后端单次 8s / 循环 10s；错误语义明确；React 成为正式前端（产物仍是 `prototype/index_v5.html`） |
| 2.1.0 | 2026-12-05 | 经负责人确认增加可选 workspace，完整保存前端进度；端点和 Agent 白名单不变 |
| 2.0.0 | 2026-12-04 | 重写：`/api/chat`、`/api/knowledge`、`/api/projects/*`、`/api/auth/zhihu/*`；ProjectState、项目码、OAuth 协议缺口 |
| 1.0.0 | 2026-11-29 | 旧版：17 实体、12 接口、SSE；已作废 |
