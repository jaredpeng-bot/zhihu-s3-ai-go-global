# 评测与验证记录

日期：2026-12-06（Asia/Hong_Kong）

- 分支：`feat/sherlock-oauth-persistence`
- 集成功能提交：`4237398`（OAuth 与原子保存）
- 服务器应用提交：`158286a`
- 公网冒烟报告提交：`2beaab1`
- 既有数据提交：`c3e8931`（离线重放）、`0bb2144`（145 条证据）
- 本地 Python：3.12.16

## 结论

新后端已部署到阿里云公网，145 条证据、真实在线模型、首页和知识检索已通过公网 **4/4** 冒烟。真实知乎授权、回调、授权码交换、用户读取和显式项目绑定已跑通。

但真实绑定验收同时发现：同一项目的历史记录由 6 条变为 0 条、工作区对话由 6 条变为 0 条、日志由 4 条变为 1 条、个人想法被清空。**身份绑定通过，项目内容保持未通过。** 需要 B 修复前端同步后再回归，当前版本不作为最终放行版。

截至 2026-12-06 12:50 核对，后端提交尚未进入 `origin/develop`，PR #4 仍需 A 评审合并。真实退出和 Docker 重启持久化现已分别验收通过；再次登录恢复和最新版本手机 4G 仍是独立待验收项。

## 本地与 CI 实测

| 检查 | 实测结果 | 说明 |
|---|---|---|
| 后端 pytest | **109/109 通过** | 包含 OAuth、项目、chat、Agent、检索等完整后端测试 |
| OAuth + projects 定向测试 | **8/8 通过** | 修复前同组为 3 通过、5 失败；修复后全部通过 |
| OAuth 实际 302 Cookie | **通过** | `oauth_tx` 位于真实重定向响应，含 HttpOnly、Secure、SameSite=Lax、Path 和 Max-Age |
| OAuth 模拟完整流程 | **通过** | start → callback → pending → link_current → me → logout；再次登录可 load_existing |
| OAuth 模拟安全边界 | **通过** | 取消、过期、事务重放及 Token 不进入响应 |
| 同版本并发保存 | **一成一败** | 两个请求都先读 version=1；结果一个 200、一个 409，数据库只递增到 version=2 |
| 后端 Ruff | **通过** | `app tests`，与 CI 命令一致 |
| 脚本单元测试 | **25/25 通过** | 采集／重放、证据校验、冒烟脚本 |
| 脚本 Ruff | **通过** | 覆盖 CI 中的 6 个脚本文件 |
| 证据结构校验 | **145 条通过** | `check_evidence.py --min-items 0` 通过 |
| 20 条离线端到端评测 | **20/20 通过** | 结果见 `eval/results.md` |
| 本地真实 HTTP 冒烟 | **4/4 通过** | 首页、健康、离线规划师、市场＋品类知识检索 |
| GitHub Actions | **全部通过** | PR #4 的 backend、contract、container、detect 均成功 |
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

20 条离线评测使用脚本化模型，不调用真实 LLM、不产生模型费用：

```bash
python eval/run_cases.py
```

## 公网实测

公网地址：`https://8.218.246.250.sslip.io`

| 检查 | 实测结果 | 时间／边界 |
|---|---|---|
| 公网真实冒烟 | **4/4 通过** | 2026-12-06 12:30；首页、健康、在线规划师、知识检索 |
| 公网健康 | **通过** | `ok=true`、`db=ok`、`llm=online`、`knowledge_items=145` |
| 在线规划师对话 | **通过** | `mode=online`，3 条引用，0 条 warnings |
| 知识检索 | **通过** | 德国＋宠物牵引绳查询返回 3 条 |
| ECS Docker / Compose | **新后端已重建运行** | 2026-12-06 12:18；服务器应用提交 `158286a` |
| 公网 HTTPS | **桌面外部实测通过** | Caddy + Let’s Encrypt；应用由 Caddy 反向代理 |
| OAuth start | **通过** | 302 至知乎 authorize；事务 Cookie 含 HttpOnly、Secure、SameSite=Lax |
| 真实 OAuth 回调与身份读取 | **通过** | 赛事后台登记回调后，授权码交换和用户信息读取成功 |
| 真实显式绑定 | **通过** | 用户选择绑定当前进度；user 非空、pending=null、ownerType=user |
| 绑定后项目内容保持 | **未通过** | 历史 6→0、对话 6→0、日志 4→1、个人想法清空；详见 `public-oauth-report.md` |
| 真实 OAuth 退出 | **通过** | 2026-12-06 13:04；user=null、pending=null，项目归属、完整状态、version 和 updatedAt 均未改变 |
| 公网新后端 API | **9/9 通过** | 2026-12-06 12:59；创建、读取、保存、同版本并发、新会话恢复、删除均通过，测试项目已删除 |
| Docker 重启持久化 | **8/8 通过** | 2026-12-06 13:09–13:16；StartedAt 确实变化，重启后新会话恢复完整项目；测试项目已删除 |
| 公网匿名 API | **11/11 通过** | 2026-12-05 历史结果；创建、读取、保存、恢复、删除和 Cookie 属性 |

公网冒烟实际执行：

```bash
./.venv/Scripts/python.exe scripts/smoke_demo.py \
  --base-url https://8.218.246.250.sslip.io \
  --environment public \
  --output docs/submission/public-smoke-report.md
```

初次真实授权曾返回 `Invalid Redirect URI`；赛事后台登记逐字符一致的回调后解决。真实 App Key 通过隐藏输入写入服务器 `.env`，随后清除终端变量并设置权限 600；未写入报告或 Git。

## 在线评测边界

现有 `eval/run_cases.py` 明确规定：`--mode live` 必须同时指定 `--case`，以避免一次调用 20 条真实模型产生未确认费用；live 结果只记录观察，不判定 pass/fail。

因此，本轮只把公网冒烟中的真实在线规划师请求记为“在线对话冒烟通过”，**不写成完整 20 条在线评测，更不写在线 20/20**。若团队决定执行完整在线套件，需 A／队长先确认费用和判定口径，再按确认后的方案执行。

## 证据命令与边界

离线重放不调用 CLI 或网络；校验失败不会替换正式文件：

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

正式库 145 条中，68 条来自知乎站内搜索、77 条来自全网搜索；C 级 144 条、B 级 1 条。德国 99 条、美国 46 条，越南／沙特／印尼为 0，美国仍有 4 个空组合。真实链接复核为 0 个确定坏链接、75 个访问受限／超时警告；警告不等于全文已核验。

按当前 Demo 决策不继续扩量，但不得声称五市场或全组合覆盖。全市场覆盖检查仍应保持未通过，不降低门槛冒充成功：

```bash
python scripts/check_evidence.py \
  --input data/knowledge.json \
  --min-items 100 \
  --min-per-market 1 \
  --min-per-category 5 \
  --require-all-pairs \
  --check-links
```

## 未执行与阻塞

- **前端同步覆盖：** 真实绑定后的项目内容保持未通过；B 修复后必须回归，位置与验收步骤见 `integration-handoff.md`。
- **PR 集成评审：** PR #4 的 CI 全绿，但截至本次核对尚未进入 `origin/develop`；由 A 评审后合入，不能直接提交 `main/test`。
- **再次登录恢复：** 真实退出及会话清理已通过；B 修复后仍需验收再次登录 `load_existing` 和绑定内容保持，模拟通过不等于公网通过。
- **在线模型完整评测：** 只完成公网真实对话冒烟，未执行完整 20 条；受现有 live 单条费用保护和判定口径限制。
- **手机 4G：** 最新部署版本未执行。
- **证据覆盖：** 145 条满足当前 Demo 数量需求，但五市场和全组合覆盖未达标，提交材料须明确保留边界。
