# 公网 API 与匿名流程实测

- 时间：2026-12-05T18:36:36+08:00
- Base URL：`https://8.218.246.250.sslip.io`
- 结果：**11/11 通过**
- 测试项目已在流程末尾删除；本报告不保存项目码、Cookie 或任何密钥。
- 仅验证 OAuth 未配置时的降级与匿名退出接口；真实知乎登录、回调和登录后退出仍未验收。
- 本次未重启 Docker，因此不构成容器重启后的持久化证明。

| 检查 | 结果 | 实测详情 |
|---|---|---|
| OAuth 状态与匿名用户 | PASS | HTTP 200, oauth_enabled=False, user=None |
| OAuth 未配置时降级 | PASS | HTTP 503, code=OAUTH_DISABLED |
| 匿名项目创建 | PASS | HTTP 200, ownerType=anon, version=1 |
| 项目 Cookie 安全属性 | PASS | Secure + HttpOnly + SameSite=Lax |
| 当前项目读取 | PASS | HTTP 200, version=1 |
| 项目保存与版本递增 | PASS | HTTP 200, version=2 |
| 项目码在新 Cookie 会话恢复 | PASS | HTTP 200, version=2, state={'marker': 'public-api-acceptance-20261205', 'saved': True} |
| 恢复后的当前项目 | PASS | HTTP 200, version=2 |
| 匿名会话退出接口 | PASS | HTTP 200, ok=True（不代表真实 OAuth 退出已验收） |
| 测试项目删除 | PASS | HTTP 200, ok=True |
| 删除后不可继续读取 | PASS | HTTP 404, code=NO_PROJECT |


---

## 2026-12-06 新后端公网复测

- 时间：2026-12-06T12:59:34+08:00
- Base URL：`https://8.218.246.250.sslip.io`
- 结果：**9/9 通过**，每项均有独立 PASS 输出。
- 临时测试项目已删除；本报告不保存项目码、Cookie、用户数据或任何密钥。
- 本次未重启 Docker，因此只证明新后端的公网 API、并发与跨 Cookie 恢复，不构成容器重启持久化证明。

| 检查 | 结果 | 实测详情 |
|---|---|---|
| 匿名项目创建与安全 Cookie | PASS | ownerType=anon、version=1；Cookie 含 Secure、HttpOnly、SameSite=Lax |
| 当前项目读取 | PASS | 返回同一项目及唯一测试标记 |
| 首次保存 | PASS | version 从 1 增至 2 |
| 同版本并发保存 | PASS | 两个 base_version=2 请求分别返回 200 与 409 |
| 原子版本递增 | PASS | 最终 version=3，只递增一次；409 返回 latest 和正确标记 |
| 新 Cookie 会话项目码恢复 | PASS | 返回同一项目、version=3 和唯一测试标记 |
| 恢复后的当前项目读取 | PASS | 新会话读取同一项目 |
| 测试项目删除 | PASS | HTTP 200，`{"ok":true}` |
| 删除后不可继续读取 | PASS | HTTP 404，code=NO_PROJECT |

---

## 2026-12-06 Docker 重启持久化验收

- 验收窗口：2026-12-06T13:09:41+08:00 至 2026-12-06T13:16:44+08:00。
- 结果：**8/8 通过**，重启前 3 项、重启后 5 项均有独立 PASS 输出。
- 容器 `StartedAt` 从 `2026-12-06T04:17:45.829074621Z` 变为 `2026-12-06T05:15:46.456773055Z`，确认测试项目存续期间发生了真实容器重启。
- 重启后健康接口返回 `ok=true`、`db=ok`、`llm=online`、`knowledge_items=145`。
- 临时项目已删除；本报告不保存项目码、Cookie 或任何密钥。

| 阶段 | 检查 | 结果 | 实测详情 |
|---|---|---|---|
| 重启前 | 匿名创建与安全 Cookie | PASS | ownerType=anon、version=1；Cookie 含 Secure、HttpOnly、SameSite=Lax |
| 重启前 | 保存唯一嵌套标记 | PASS | PUT 返回 200，version 从 1 增至 2 |
| 重启前 | 读取保存状态 | PASS | 当前项目与唯一标记、嵌套字符串、数字、布尔值及列表完全一致 |
| 重启后 | 公网健康与数据库 | PASS | HTTP 200，ok=true、db=ok |
| 重启后 | 新 Cookie 会话恢复 | PASS | 使用项目码恢复同一项目；version=2、updatedAt、ownerType 和完整 state 均未改变 |
| 重启后 | 完整项目比对 | PASS | 恢复后的 current 响应与重启前快照逐字段一致 |
| 重启后 | 临时项目删除 | PASS | HTTP 200，`{"ok":true}` |
| 重启后 | 删除后不可读取 | PASS | HTTP 404，code=NO_PROJECT |

本次结果证明当前部署在真实 Docker 应用容器重启后仍能保留并恢复 SQLite 项目数据；不等于重新部署、宿主机重装或数据卷删除后的灾难恢复验证。
