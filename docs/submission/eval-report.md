# 评测与验证记录

日期：2026-12-06

- 分支：`feat/sherlock-oauth-persistence`
- 集成功能提交：`4237398`（OAuth 与原子保存）
- 既有数据提交：`c3e8931`（离线重放）、`0bb2144`（145 条证据）
- 本地 Python：3.12.16

## 结论

本地整合候选版已完成后端、脚本、离线评测、真实 HTTP 冒烟和远端 CI 验证。OAuth 的开始、回调、确认、取消、已有项目恢复、退出、过期和重放均使用模拟 provider 完成测试；真实知乎账号授权仍未执行。

**本分支尚未部署到公网，也尚未合并进 `develop`。** 2026-12-05 的公网报告仍记录旧 27 条证据和 3/4 冒烟，不得用本次本地 145 条和 4/4 结果替代公网实测。五市场全组合覆盖、手机 4G、容器重启持久化、真实 OAuth 和在线模型评测仍是最终放行前的独立门槛。

## 本轮实际执行

| 检查 | 实测结果 | 说明 |
|---|---|---|
| 后端 pytest | **109/109 通过** | 包含 OAuth、项目、chat、Agent、检索等完整后端测试 |
| OAuth + projects 定向测试 | **8/8 通过** | 修复前同组为 3 通过、5 失败；修复后全部通过 |
| OAuth 实际 302 Cookie | **通过** | 验证 `oauth_tx` 位于真实重定向响应，含 HttpOnly、Secure、SameSite=Lax、Path 和 Max-Age |
| OAuth 模拟完整流程 | **通过** | start → callback → pending → link_current → me → logout；再次登录可 load_existing |
| OAuth 安全边界 | **通过** | 取消删除待确认 session；过期事务不调用 provider；已确认事务不能重放；测试 token 不进入响应 |
| 同版本并发保存 | **一成一败** | 强制两个请求都先读 version=1；结果一个 200、一个 409，数据库只递增到 version=2 |
| 后端 Ruff | **通过** | `app tests`，与 CI 命令一致 |
| 脚本单元测试 | **25/25 通过** | 采集／重放、证据校验、冒烟脚本 |
| 脚本 Ruff | **通过** | 覆盖 CI 中的 6 个脚本文件 |
| 证据结构校验 | **145 条通过** | `check_evidence.py --min-items 0` 通过 |
| 20 条离线端到端评测 | **20/20 通过** | 本分支于 2026-12-06 重跑，结果见 `eval/results.md` |
| 本地真实 HTTP 冒烟 | **4/4 通过** | 首页、健康、离线规划师、市场＋品类知识检索；加载 145 条，检索返回 3 条 |
| GitHub Actions | **全部通过** | PR #4 的 backend、contract、container、detect 均成功；容器镜像由远端实际构建 |
| OpenAPI | **通过** | 本地生成无实质差异，远端 contract job 通过 |
| 密钥检查 | **通过** | 真实 App Key、Access Token、Cookie 和服务器 `.env` 未写入 Git |

本地冒烟命令：

```bash
python scripts/smoke_demo.py \
  --base-url http://127.0.0.1:8765 \
  --environment local \
  --expect-offline \
  --output docs/submission/smoke-report.md
```

临时 uvicorn 服务在验收后已停止。20 条离线评测使用脚本化模型，不调用真实 LLM、不产生模型费用：

```bash
python eval/run_cases.py
```

## 既有数据与公网证据

| 检查 | 实测结果 | 时间／边界 |
|---|---|---|
| 缓存只读审计 | 理论候选 152 条 | 16 份有效缓存；第 17 份为额度耗尽响应 |
| 正式库真实链接检查 | 0 个确定坏链接，75 个警告 | 403／429／超时只记警告，不冒充全文核验 |
| 公网真实冒烟 | 3/4 通过 | 2026-12-05 旧版本；旧 27 条，过滤检索失败 |
| 公网匿名 API | 11/11 通过 | 2026-12-05；创建、读取、保存、恢复、删除和 Cookie 属性 |
| ECS Docker / Compose | 已构建并运行 | 2026-12-05；Docker 26.1.3、Compose 2.27.0 |
| 公网 HTTPS | 桌面外部实测通过 | Caddy + Let’s Encrypt；旧版本健康接口 ok=true、db=ok |
| 后端公网绑定 | 127.0.0.1:8080 | 应用由 Caddy 反向代理提供 HTTPS |

正式库 145 条中，68 条来自知乎站内搜索、77 条来自全网搜索；C 级 144 条、B 级 1 条。覆盖德国 99 条、美国 46 条，越南／沙特／印尼仍为 0。B 级只表示作者与公开点赞阈值满足规则，不表示内容已经人工全文核验。

公网地址：`https://8.218.246.250.sslip.io`

- 旧公网报告中的 `/api/auth/me` 为 `oauth_enabled=false`，未配置时 start 返回 503 `OAUTH_DISABLED`。
- 匿名项目 Cookie 实测包含 `Secure`、`HttpOnly`、`SameSite=Lax`。
- 匿名 `/api/auth/logout` 成功不等于真实知乎登录后的退出已验收。
- 原始结果保留在 `public-smoke-report.md` 与 `public-api-report.md`，不回填成新版本结果。

## 证据命令

离线重放不调用 CLI 或网络，已有行及编号保持不变；校验失败不会替换正式文件：

```bash
python scripts/ingest_zhihu.py \
  --replay-dir data/raw/20261205 \
  --limit 200 \
  --min-items 100 \
  --dry-run
```

日常结构及实际链接检查：

```bash
python scripts/check_evidence.py \
  --input data/knowledge.json \
  --min-items 100 \
  --min-per-category 1 \
  --check-links
```

最终覆盖门槛仍为：

```bash
python scripts/check_evidence.py \
  --input data/knowledge.json \
  --min-items 100 \
  --min-per-market 1 \
  --min-per-category 5 \
  --require-all-pairs \
  --check-links
```

最后一个命令此前实测返回 37 个覆盖错误。越南／沙特／印尼及其他空组合未补齐前必须保持失败，不降低门槛冒充通过。

## 未执行与阻塞

- **PR 集成评审：** PR #4 可干净合并且 CI 全绿，但仍需 A 按团队规则评审后合入 `develop`；不能直接提交 `main/test`。
- **公网部署：** 阿里云浏览器登录已失效，本轮未更新服务器；145 条、原子保存和 OAuth 修复尚未进入公网版本。
- **真实 OAuth：** App ID／Key 已提供，但服务器环境变量、赛事后台回调和真实知乎授权仍未验收。
- **在线模型评测：** 本轮只重跑离线评测，没有把历史 `llm=online` 当作真实 20 条在线评测。
- **手机 4G：** 未执行。
- **容器重启持久化：** 未执行；跨 Cookie 会话恢复不能冒充 Docker 重启验证。
- **证据覆盖：** 数量达到 145 条，但五市场和全组合覆盖仍未达标。
