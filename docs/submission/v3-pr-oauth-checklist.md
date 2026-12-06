# V3 功能分支 PR 与真实 OAuth 验收清单

- 日期：2026-12-06 晚（Asia/Hong_Kong）
- 目标分支：`develop`
- 来源分支：`feat/c-v3-persistence`
- 本地基线：`origin/develop` = `9470ce1`

本文第一部分可复制到 GitHub PR；第二部分供 A／B／C 在**获准部署同一 V3 版本后**执行真实验收。当前只完成材料准备，**尚未创建 PR、尚未部署 V3、尚未执行以下真实场景**。

---

## 一、PR 标题与正文

### 标题

```text
test(c): strengthen V3 persistence and acceptance evidence
```

### 正文

~~~~markdown
## 任务

完成 V3 C01–C04 的本地验收与交接：OAuth 内容保持、演示证据边界、V3 字段持久化、备份与回滚。

基线：`9470ce1`。本分支只做测试与 C 所有文档，不部署、不合并 `main/test`，真实知乎 OAuth 回归仍待执行。

## 改了什么

- C01 `efe40ec`：补强 `test_link_current_preserves_full_project_state`，使用 6 条对话、6 条日志、4 条想法和 1 个订单的完整夹具，直接比较绑定前、`link_current` 后、退出再 `load_existing` 后的数据库 `state_json` 原文；保留取消路径测试。
- C03 `901d46f`：扩展 `test_v3_fields_round_trip_conflict_and_resume`，覆盖 `uiV2.onboarding/notificationMeta/costSource`、对象线程 `v3`、`entityType/entityId`、`facts.context` 和客户／供应商／订单关联字段；保存、409 `latest`、新会话恢复均完整相等。
- C02 `e58e0c2`：记录 DE × pet-leash 的 9 条 C 级证据及逐条演示边界。本轮 9 条均 HTTP 403 受限、0 个确定坏链，不声称全文已核验；实测组合检索返回 3 条，VN 空组合返回 `items=[]`。
- C04 `1fc6e2f`：补充本地备份、代码回滚和数据恢复手册；隔离数据库的一致性备份、`integrity_check`、知识文件 SHA-256 与停止应用后的恢复验证通过。
- `84c3809`：汇总工作记录、交接材料和离线评测结果。

没有修改 A 的 Agent、契约、CI，也没有修改 B 的 `frontend/`、`prototype/`；构建仅用于确认既有源码与产物一致。

## 允许改的目录

- [x] 只改了自己 owner 的目录：`backend/tests/test_auth.py`、`backend/tests/test_projects.py`、`deploy/README.md`、`eval/results.md`、`docs/submission/`
- [x] 没有改契约或 `docs/02_CONTRACTS.md`
- [x] 没有手改 `frontend/src/api/schema.d.ts`

## 验收

- [x] 已贴出对应命令与实际结果
- [x] 未新增无来源业务数值；证据原有 URL、日期和等级保留
- [x] 后端／文档任务已贴测试输出；本 PR 未修改页面，截图项不适用

以下命令在项目虚拟环境中执行；完整说明见 `docs/submission/v3-c-worklog.md`。

```bash
cd backend
python -m pytest -q
# 130 passed
python -m ruff check app tests
# All checks passed!
cd ..

python -m pytest -q scripts/test_ingest_zhihu.py scripts/test_check_evidence.py scripts/test_smoke_demo.py
# 25 passed
python -m ruff check scripts/ingest_zhihu.py scripts/check_evidence.py scripts/smoke_demo.py
# All checks passed!

python eval/run_cases.py
# mode=offline, cases=21, passed=21

cd frontend
npm ci --replace-registry-host=always --registry=https://registry.npmjs.org --no-audit --no-fund
# added 174 packages
npm run typecheck
npm run build
# 2290 modules transformed; build passed
cd ..
git diff --exit-code -- prototype/index_v5.html
# exit 0
```

浏览器与页面集成检查：

```bash
# 使用隔离数据库启动本地服务后执行；两个服务均已在测试后关闭。
TEST_BASE_URL="http://127.0.0.1:8771/" node frontend/tests/v3-resilience.mjs
# 22 resilience checks passed

TEST_BASE_URL="http://127.0.0.1:8770/" node scripts/smoke_ui.mjs
# smoke passed: 7 checks
```

**边界：**22 项浏览器测试使用模拟身份响应与真实本地项目 API，不等于真实知乎 OAuth 通过。7 项页面冒烟为本地结果，不是公网结果。

## 契约影响

- [x] 无
- [ ] 有

## 截图 / 录屏

本次没有前端源码改动，不附虚构页面截图。后端测试数字、浏览器检查结果和证据边界见：

- `docs/submission/v3-c-worklog.md`
- `docs/submission/evidence-coverage.md`
- `eval/results.md`

## 评审重点

1. C01 是否直接比较数据库 `state_json`，并覆盖绑定、退出和再次恢复，而非只比较 API 摘要。
2. C03 的 409 `latest` 与新会话恢复是否保留完整 V3 字段，原子条件更新是否保持不变。
3. 403 受限是否明确区别于坏链和全文已核验；空结果是否保持空数组。
4. 数据恢复是否只在停止应用后执行，且恢复前再次备份当前状态。
5. 合并后真实 OAuth 验收必须按 `docs/submission/v3-pr-oauth-checklist.md` 执行；不得把本地模拟身份结果写成真实通过。

## 未执行

- V3 公网部署与真实知乎 OAuth 内容保持回归。
- 完整 21 条真实在线评测。
- 最新版本真实手机 4G 与 90 秒新版视频。
~~~~

---

## 二、真实知乎 OAuth 验收准备

### 放行原则

- 由 A 评审并合并后，在获队长放行的环境部署**同一个明确 SHA**；前端构建与后端必须来自同一集成版本。
- 使用脱敏测试账号与专用测试项目，不碰真实业务项目。准备 **6 条对话、6 条日志、4 条想法、1 个订单**，并包含 V3 上下文字段和唯一测试标记。
- 在授权前保存项目并等待“已同步”，确认没有未保存修改；另备一个带未同步草稿的项目用于取消与恢复场景。
- 按 `deploy/README.md` 完成备份。记录部署 SHA、时间、浏览器、设备和网络；测试账号只记别名。
- 浏览器开发者工具打开 Network，启用 Preserve log。过滤 `PUT /api/projects/`、`POST /api/auth/zhihu/confirm` 和 `/api/auth/me`，从授权跳转前开始观察。
- 绑定前保存 `state_json` 原文或 SHA-256、项目 ID、项目码、version、ownerType、updatedAt。私密原始记录不提交 Git；公开报告只写计数、结论和脱敏哈希。

### 安全规则

- 不记录或提交 App Key、授权码、access token、Cookie、完整回调 URL、项目码、真实 UID、头像地址或完整用户项目 JSON。
- 截图必须遮盖地址栏敏感参数、Cookie、项目码和个人信息。失败后不得把原始 Network HAR 直接发到群里。
- 以下 8 项全部为**待执行**；真实结果只能由实际操作人填写。任何内容减少或未经确认的整项目 PUT 都判失败并停止放行。

## 三、8 个真实验收场景

| ID | 操作 | 必须同时满足 | 结果 |
|---|---|---|---|
| O01 授权与 pending 防护 | 从已同步的完整项目点击知乎登录并完成真实授权；回到应用后先不做选择，等待项目 ready，再刷新或切后台返回。 | start 为 302 至知乎 authorize；`oauth_tx` 含 HttpOnly、Secure、SameSite=Lax；应用回到 `/?oauth=confirm`；`pending` 非空、`user=null`；pending 期间及 pagehide 均 **0 次项目 PUT**；项目 ready 前不能完成确认；数据库 `state_json` 与授权前一致。 | 待执行 |
| O02 干净绑定当前项目 | 在 O01 的 pending 页面点击“绑定当前项目”。 | 绑定阶段 **0 次项目 PUT**；`user` 非空、`pending=null`；项目 ID、项目码、version、完整 `state_json` 均不变，ownerType 由 anon 变为 user；updatedAt 允许因归属绑定更新；6／6／4 与订单在 API 和界面均完整。 | 待执行 |
| O03 取消并保留草稿 | 用独立测试项目完成授权，在 pending 页面制造一个未同步草稿，再点击“取消”。 | 不发生绑定上传；草稿仍在本机；项目归属、完整状态与 version 不变；重新读取 `/api/auth/me` 后 `user=null`、`pending=null`；不能自动改选绑定或载入。 | 待执行 |
| O04 脏数据拒绝上传 | 在另一 pending 会话制造未同步修改，点击“绑定当前项目”，在“是否先保存”提示中选择取消。 | **0 次项目 PUT**，且不发送 confirm；服务器原文、version 不变；pending 保留，草稿不丢；再次点击仍可重新选择。 | 待执行 |
| O05 脏数据明确同意 | 在 O04 后再次点击“绑定当前项目”，明确同意先保存。 | 项目 PUT **恰好 1 次**，随后才 confirm；version 只增加 1；原有 6／6／4、订单和 V3 字段全部保留，且仅新增本次明确修改；不能恢复到初始壳或混入其他项目。 | 待执行 |
| O06 载入账号已有项目 | 准备账号已有项目 A；在另一匿名项目 B 留未同步草稿，完成同账号授权，确认“载入已有项目”。 | 当前项目切换到 A，A 的 ID、项目码、state、version 完整；B 的草稿 **0 次项目 PUT**，不会覆盖或并入 A；B 的草稿可从明确恢复入口找回；`user` 非空、`pending=null`。 | 待执行 |
| O07 退出登录 | 在已绑定的完整项目中点击退出，随后读取 `/api/auth/me` 并比较服务器项目。 | `user=null`、`pending=null`；项目 ID、项目码、归属、完整 state、version、updatedAt 均不变；没有项目 PUT；再次登录不会被自动确认。 | 待执行 |
| O08 再次登录并恢复 | 用同一账号重新完成真实授权，选择“载入已有项目”。 | 恢复 O07 的同一用户项目；完整 `state_json`、项目 ID、项目码、version、updatedAt 均保持；6／6／4、订单和 V3 字段一致；pending 期间和恢复动作均 **0 次项目 PUT**。 | 待执行 |

### 补充回归，不预先记为通过

| 场景 | 预期 |
|---|---|
| pending 时另一标签页已提升服务器 version | 当前绑定先加载最新项目并提示核对，不发送旧快照覆盖，不静默完成 confirm。 |
| 取消后重复旧 confirm，或复用已消费 OAuth 事务 | 服务端拒绝，不创建有效登录，不修改项目。 |
| 最新 V3 手机 4G | 至少执行 O01、O02、O07、O08；记录设备、浏览器、网络、时间与部署 SHA。 |

## 四、失败处理与结果回填

1. **立即失败：**对话／日志／想法／订单减少，项目 ID 或项目码异常改变，pending 时自动 PUT，取消后仍绑定，载入他人或错误项目。
2. 保留当前页面，不连续重试覆盖现场；B 保存脱敏前端 trace，C 保存脱敏服务端错误与数据库前后计数。
3. 不自动回滚数据库。只有确认数据损坏时才按 `deploy/README.md` 停止应用、再次备份当前状态，再决定恢复。
4. 所有 8 项真实通过后，才能更新 `public-oauth-report.md` 为“当前 V3 SHA 的内容保持通过”；历史 V2 失败记录保留，不能覆盖成从未发生。
5. 在 PR 或交接文档回填实际执行人、时间、部署 SHA、通过数与脱敏证据位置；未做项继续明确保留。

### 实际结果模板（现在不要填写通过）

```text
部署 SHA：待填写
Base URL：待填写
执行人／时间：待填写
浏览器／设备／网络：待填写
真实场景：__/8（尚未执行）
失败场景与脱敏证据：待填写
最终结论：待验收；不得由本地模拟结果推断为真实通过
```
