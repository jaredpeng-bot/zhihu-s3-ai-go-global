# 跨成员交接与当前集成状态

更新时间：2026-12-06 13:16（Asia/Hong_Kong）。本文区分已实测、未通过和待验收事项。

## 2026-12-06 晚 · V3 本地基线（未部署）

- 集成 SHA：`develop` = `bea02e2`（B 的 V3 工作台 + A 的 `3cbe9ec`），`test` 同步；**没有部署**，公网仍是 12-04 的旧前端。
- 后端：**130/130** 测试通过，Ruff 通过；前端 typecheck/build 通过，构建产物零 diff；CI `ui-smoke` 6/6 通过。
- C 本轮新增证据：
  - `test_link_current_preserves_full_project_state`、`test_cancel_does_not_touch_project_state`（C01）：后端 confirm 只改归属，完整 `state` 与 version 不变；退出再登录 `load_existing` 仍一致。
  - `test_v3_fields_round_trip_conflict_and_resume`（C03）：`uiV2`、`notificationMeta`、`rooms`、订单关联字段保存、409 latest、项目码恢复均完整。
  - `docs/submission/evidence-coverage.md`：145 条覆盖、演示组合与缺口。
- 仍未验收：真实浏览器 OAuth 内容保持回归（B 的 `adoptAuth` 已加保护，但需真跑）、V3 公网部署、真实手机 4G、90 秒新版视频。
- 下一步：A 合并/评审；B 跑 OAuth 浏览器回归并出证据；C 在放行后部署并复测。

## C 已完成

- 功能分支：`feat/sherlock-oauth-persistence`
- 应用修复提交：`4237398`；服务器实际部署提交：`158286a`
- 公网冒烟报告提交：`2beaab1`
- 评审请求：PR #4，目标分支 `develop`

1. OAuth start 在实际返回的 302 `RedirectResponse` 上写入 `oauth_tx`。
2. 项目保存使用 `UPDATE ... WHERE id=? AND version=?` 原子条件更新；同版本并发保存实测一个 200、一个 409。
3. 后端 109/109、OAuth＋projects 定向 8/8、脚本 25/25、离线评测 20/20 通过；Ruff 和证据结构校验通过。
4. PR #4 的 backend、contract、container、detect 均已在 GitHub Actions 成功。
5. 阿里云已部署新后端；公网健康接口实测 `ok=true`、`db=ok`、`llm=online`、`knowledge_items=145`。
6. 公网首页、健康、真实在线规划师对话和知识检索冒烟 **4/4 通过**，详见 `public-smoke-report.md`。
7. 真实知乎授权、回调、授权码交换、用户读取和显式项目绑定已跑通，详见 `public-oauth-report.md`。
8. 新后端公网项目 API 复测 **9/9 通过**：同版本并发一个 200、一个 409，版本只递增一次，新 Cookie 会话可恢复；临时项目已删除，详见 `public-api-report.md`。
9. 真实 Docker 重启持久化 **8/8 通过**：容器 StartedAt 确实变化，重启后新 Cookie 会话凭项目码恢复同一项目，完整 state、version 和 updatedAt 与重启前一致；临时项目已删除。
10. 真实 OAuth 退出通过：退出后 `user=null`、`pending=null`，项目归属、完整状态、版本和更新时间均未改变；再次登录恢复仍需在 B 修复后回归。

## 当前阻断：绑定后项目内容未保持

真实 OAuth 验收发现：同一项目绑定前后的历史记录由 6 条变为 0 条，工作区对话由 6 条变为 0 条，日志由 4 条变为 1 条，个人想法被清空，版本由 12 增至 18。项目 ID、项目码、个人资料和成本底表保持一致，项目归属由匿名正确变为用户。

因此，**身份绑定通过，但项目内容保持未通过**。这不是可以忽略的展示问题；评委登录时可能丢失现有演示进度。

### 需要 B 修复

涉及 B 所有的 `prototype/index_v5.html`，C 不直接修改：

1. `ProjectStore.adoptAuth()` 在 `link_current` 前调用 `doFlush()`，会把浏览器完整快照上传；绑定动作不应在未经确认时覆盖服务器项目。
2. 首页同时调用 `ProjectStore.start()` 和 `AuthB.refresh()`。OAuth 回跳后应先完成当前项目加载／`hydrate()`，再允许确认关联。
3. OAuth 待确认期间暂停自动保存，避免初始状态、旧状态或其他标签页写回。
4. 回归验收：服务器项目已有 6 条对话时，用户完成授权并选择“绑定当前进度”，绑定后 6 条对话、日志、个人想法、个人资料和成本底表均须保持；项目 ID 与项目码不变。
5. 同时回归“载入已有项目”“取消”“退出”和“再次登录恢复”，不得自动替用户确认。

后端 `auth.py` 的确认接口只更新项目归属，不改写 `state_json`。具体是哪种浏览器状态触发覆盖仍需 B 复现；本次实际前后结果已经记录，不把推测写成根因定论。

## 需要 A／队长处理

1. 评审 PR #4，重点看 `auth.py`、`projects.py` 及对应测试；截至本次核对，后端提交尚未进入 `origin/develop`。
2. 与前端 PR #3 协调合并顺序和技术基线；不要在合并时带入未经回归的旧同步逻辑。
3. 合并到 `develop` 后记录新的集成 SHA，再运行集成冒烟。不要直接提交或合并 `main/test`。
4. 现有 `eval/run_cases.py` 明确限制 live 模式必须指定单条 case，且只观察、不作 pass/fail。若要执行完整 20 条真实在线评测，先由 A／队长确认费用与判定口径；不得把一次公网在线 chat 写成“在线 20/20”。

## C 仍需配合验收

1. B 修复后重新执行 OAuth 内容保持回归，并验收再次登录后的 `load_existing`。
2. 最新版本手机 4G 完整路径。

真实退出和真实容器重启持久化已完成，不再列为待验收项。

## 数据边界

当前公网正式库实测 145 条：68 条站内、77 条全网；C 级 144、B 级 1。德国 99、美国 46；越南／沙特／印尼为 0，美国仍有 4 个空组合。按当前 Demo 决策不继续扩量，但不得声称全市场覆盖。

真实链接复核为 0 个确定坏链接、75 个访问受限／超时警告。警告不等于全文已核验；C 级摘要不作为专业意见，也不使用其他来源冒充知乎 CLI 结果。
