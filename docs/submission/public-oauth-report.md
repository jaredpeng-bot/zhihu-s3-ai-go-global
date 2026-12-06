# 公网 OAuth 实测记录

日期：2026-12-06（Asia/Hong_Kong）

- Base URL：`https://8.218.246.250.sslip.io`
- 服务器应用提交：`158286ae38e4f27907b5d62888ff3ca409159faf`
- 回调：`https://8.218.246.250.sslip.io/api/auth/zhihu/callback`
- 本报告不保存 App Key、OAuth Token、Cookie、项目码、用户 UID 或头像地址。

## 已通过

| 检查 | 实测结果 |
|---|---|
| 新后端镜像构建与容器启动 | 成功；挂载数据保留 |
| 公网健康接口 | `ok=true`、`db=ok`、`llm=online`、`knowledge_items=145` |
| OAuth 配置 | `/api/auth/me` 返回 `oauth_enabled=true` |
| 授权入口 | 302 跳转至 `https://openapi.zhihu.com/authorize` |
| OAuth 事务 Cookie | 实测含 `HttpOnly`、`Secure`、`SameSite=Lax` |
| 真实知乎授权与回调 | 用户本人完成；回调登记后成功返回应用 |
| 授权码交换与用户信息读取 | 成功；回调后 `/api/auth/me` 出现待确认用户 |
| 显式确认关联 | 用户选择“绑定当前进度”后，`user` 非空、`pending=null` |
| 项目归属 | 同一项目由 `ownerType=anon` 变为 `ownerType=user` |

授权入口检查结果为 `PUBLIC_OAUTH_START_OK`。初次真实授权曾返回 `Invalid Redirect URI`；在赛事后台登记逐字符一致的 HTTPS 回调后，该问题解决。

## 未通过：绑定前后的项目内容保持

对比同一项目在绑定前后的实际 `/api/auth/me` 返回：

| 内容 | 绑定前 | 绑定后 |
|---|---:|---:|
| 项目历史记录 | 6 条 | 0 条 |
| 工作区对话记录 | 6 条 | 0 条 |
| 操作日志 | 4 条 | 1 条 |
| 个人想法 | 非空 | 空 |
| 项目版本 | 12 | 18 |

项目 ID 与项目码保持一致，个人资料和成本底表未变，但上述内容被覆盖。因此，“真实 OAuth 身份读取与归属绑定”已通过，“绑定后项目内容原样保留”未通过。

后端确认接口只更新项目归属，不改写 `state_json`。当前嫌疑位置是前端 `ProjectStore.adoptAuth()` 在确认前调用 `doFlush()`，将浏览器完整快照写回服务器；具体触发初始状态的来源仍需前端复现确认。

## 真实退出验收

2026-12-06 13:04（Asia/Hong_Kong），用户在前端点击“退出”后重新读取 `/api/auth/me`，并对比退出前后的完整响应：

| 检查 | 实测结果 |
|---|---|
| 登录身份清理 | PASS：`user` 从非空变为 `null` |
| 待确认状态清理 | PASS：`pending=null` |
| 项目身份与归属 | PASS：项目 ID、项目码不变，`ownerType` 保持 `user` |
| 项目内容保持 | PASS：完整 `state` 与退出前逐字段一致 |
| 版本与更新时间 | PASS：`version=18` 和 `updatedAt` 均未改变 |

退出前已经存在的历史、对话、日志和个人想法缺失没有因退出而进一步变化。因此真实退出及会话清理通过，但这不回溯改变“绑定后项目内容保持未通过”的结论。

## 尚未验收

- B 修复前端同步覆盖后，再次授权后的 `load_existing` 恢复及绑定内容保持回归。
- 最新版本的手机 4G 完整路径。

真实容器重启持久化已于 2026-12-06 13:16 单独验收，8/8 通过，详见 `public-api-report.md`。

## 安全边界

真实 App Key 仅通过服务器隐藏输入写入 `.env`，随后清除终端变量并设置文件权限为 600。本报告及 Git 不记录密钥、Token、Cookie 或项目访问凭证。模拟 OAuth 测试不能替代上述真实公网结果，真实结果也不替代尚未执行的再次登录恢复验收。
