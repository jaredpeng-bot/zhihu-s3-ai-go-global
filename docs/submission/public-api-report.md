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
