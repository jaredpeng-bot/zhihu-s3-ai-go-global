# V3 C 端工作记录

- 日期：2026-12-06 晚（Asia/Hong_Kong）
- 分支：`feat/c-v3-persistence`
- 基线：`origin/develop` = `9470ce1`，其中已有 `0d61894 test(c): prove OAuth binding preserves state and V3 fields persist`。

本记录只描述本地代码、测试与文档。**本轮没有部署 V3，没有合并 `develop/main/test`，没有执行真实知乎 OAuth 回归。** 下午的公网结果属于 V2 历史验收，不与本记录混写。

## 任务与提交

| 任务 | 提交 | 文件 | 本轮产出 |
|---|---|---|---|
| C01 OAuth 状态保持 | `efe40ec` | `backend/tests/test_auth.py` | 补强完整项目状态在绑定、退出与恢复中的数据库原文断言。 |
| C03 V3 字段持久化 | `901d46f` | `backend/tests/test_projects.py` | 补充对象线程、实体关联和上下文字段的保存、冲突与恢复测试。 |
| C02 证据组合 | `e58e0c2` | `docs/submission/evidence-coverage.md` | 逐条复核德国宠物牵引绳资料，实测组合检索和无结果空态。 |
| C04 备份与回滚 | `1fc6e2f` | `deploy/README.md` | 提供本地备份、代码回滚、数据恢复步骤并完成隔离验证。 |
| 验收记录 | 本轮最终文档提交 | `docs/submission/`、`eval/results.md` | 汇总真实执行结果和未执行边界。 |

没有修改 A 的 Agent、契约或 CI，也没有修改 B 的 `frontend/`、`prototype/`。构建命令只用于确认既有源码与产物一致。

## C01：OAuth 绑定不能覆盖项目内容

### 定位

旧实现 `023b973` 的 `ProjectStore.start()` 会先 `await flush()`，`adoptAuth('link_current')` 会无条件 `await doFlush()`，`pagehide` 也缺少 OAuth pending 防护。浏览器可能在项目加载与身份核对完成前，把本机完整快照 PUT 回服务器；这能造成项目归属正确、但对话与工作区内容被覆盖。

当前基线已加入加载、OAuth pending 和脏数据保护。本轮没有改 B 的前端代码，而是验证现有保护并补强 C 所有的后端回归。

### 后端断言

`test_link_current_preserves_full_project_state` 使用包含 **6 条对话、6 条日志、4 条想法和 1 个订单** 的完整项目，直接读取 SQLite，不只检查 API 返回的 JSON：

1. 绑定前记录数据库 `state_json` 原文。
2. 执行 `link_current` 后再次读取，断言原文相等。
3. 退出并再次登录，执行 `load_existing`，仍断言数据库原文相等。
4. `test_cancel_does_not_touch_project_state` 继续覆盖取消路径。

定向结果：`2 passed, 6 deselected`；相关 Ruff 通过。

### 本地浏览器回归

在本地隔离服务执行：

```bash
TEST_BASE_URL="http://127.0.0.1:8771/" node frontend/tests/v3-resilience.mjs
```

结果：**22/22 PASS**。覆盖延迟 hydrate＋提前 OAuth pending、pending 禁止自动写、干净绑定 0 次 PUT、完整状态不变、脏数据确认、取消、`load_existing`、恢复草稿、断网重连等路径。

边界：该测试使用模拟身份响应与真实本地项目 API，服务现已停止。它证明本地同步逻辑与项目 API 的回归结果，**不能代替真实知乎授权、回调和账号恢复验收**。

## C03：V3 持久化与并发恢复

`test_v3_fields_round_trip_conflict_and_resume` 新增或强化以下字段断言：

- `uiV2.onboarding`、`uiV2.notificationMeta`、`uiV2.costSource`。
- 对象线程 `v3: ["customer", "c1", "sales"]`、`entityType`、`entityId`。
- `facts.context`，以及客户、供应商和订单关联字段。

完整状态在初次保存后、同版本冲突返回的 409 `latest` 中、新会话凭项目码恢复后都与 `completed` 完整相等。定向结果：`backend/tests/test_projects.py` 为 `3 passed`，相关 Ruff 通过。

## C02：证据复核与空结果

完整证据库保持 **145 条**，未为 Demo 继续扩量。结构校验结果：`OK: 145 items; link checks not run`。

- DE × pet-leash 共 9 条，全部有 URL、日期、`grade=C` 和“待核验”标签。
- 本轮对这 9 条执行与校验脚本相同的实时 HEAD／GET 检查：**9 条均 HTTP 403 访问受限，0 个确定坏链**。
- 403 既不能判定坏链，也不能证明全文可读或内容已核验；法规、价格、收益、宣传和“关税规避”等内容均记录演示边界。
- 本地 `POST /api/knowledge` 实测 DE × pet-leash 返回 3 条：`zh-0019`、`zh-0022`、`zh-0018`。
- VN × pet-leash 返回 HTTP 200 和 `items=[]`，没有使用其他市场结果填充空态。
- `data/knowledge.json`、`frontend/src/`、`prototype/legacy-engine.html` 与生成的 `prototype/index_v5.html` 中“高赞／共识”均 0 命中。

逐条来源、访问状态和表述限制见 `evidence-coverage.md`。本轮没有修改知识数据或 B 的前端文案。

## C04：本地备份与回滚

`deploy/README.md` 新增：

1. 启动后的 `.env` 与 SQLite 一致性备份，备份目录放在仓库外，私密配置名为 `env.private`，禁止打印或提交。
2. 默认只回滚代码、不碰数据库的流程。
3. 只有数据损坏时才恢复数据库：先停止应用并再次备份当前状态，再恢复数据库，清理旧 `app.db-wal/app.db-shm` 后启动验收。

隔离数据库实测：SQLite 在线备份和 `integrity_check` 通过；知识文件备份前后 SHA-256 一致；停止应用后恢复能回到 version 1 和完整原状态。没有执行真实用户数据恢复或公网部署。

## 最终本地回归

| 检查 | 实测结果 |
|---|---|
| 后端全量 pytest | **130 passed** |
| 后端 Ruff | 通过 |
| 脚本 pytest | **25 passed** |
| 脚本相关 Ruff | 通过 |
| 离线端到端评测 | **21/21 PASS**，时间 `2026-12-06T22:11:05+08:00` |
| 浏览器 V3 韧性测试 | **22/22 PASS**，模拟身份、本地项目 API |
| 本地页面冒烟 | **7/7 PASS** |
| 前端 typecheck | 通过 |
| 前端 build | 通过，2290 个模块完成转换 |
| 生成页面一致性 | `prototype/index_v5.html` 零 diff |

页面冒烟命令：

```bash
TEST_BASE_URL="http://127.0.0.1:8770/" node scripts/smoke_ui.mjs
```

实际通过项：React 工作台与 TradeBridge 挂载、至少 7 个侧边栏入口、V3 导航标签、客户页默认获客标签、只读示例客户、订单页报价客户选择器、无未捕获页面异常。临时服务与隔离数据库未进入提交，服务已关闭。

前端检查命令：

```bash
cd frontend
npm run typecheck
npm run build
cd ..
git diff --exit-code -- prototype/index_v5.html
```

## 交接边界

- C 的四个功能／测试提交均保留在独立功能分支，由 A 评审并统一合并。
- B 或指定验收人仍需执行真实知乎 OAuth：绑定当前进度、载入已有、取消、退出、再次登录恢复，逐项核对完整内容。
- V3 尚未部署；不得把这里的本地结果写成公网结果。
- 完整 21 条真实在线评测、真实手机 4G 和 90 秒新版视频未执行。
- 不提交 `.env`、密钥、Cookie、数据库、个人项目码、临时服务器日志或本地审计脚本。
