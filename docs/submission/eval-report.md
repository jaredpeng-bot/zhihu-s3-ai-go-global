# 评测与验证记录

日期：2026-12-05  
分支：`feat/sherlock-data`  
功能提交：`c3e8931`（离线重放）、`0bb2144`（145 条证据）、`90e9de3`（公网验收报告）
本地 Python：3.12.16

## 结论

当前**仍未达到最终提交放行条件**。100 条证据数量目标、阿里云 ECS Docker 部署、公网 HTTPS 和匿名项目完整流程已实测完成；过滤知识检索、五市场全组合覆盖、A 的 20 条评测、GitHub Actions、手机 4G、容器重启持久化和真实 OAuth 尚未完成。

本地候选库为 145 条，公网运行版本仍为 27 条。功能分支已推送到远端，但这批新提交尚未部署公网。

## 已实际执行

| 检查 | 实测结果 | 说明 |
|---|---|---|
| 脚本单元测试 | **25/25 通过** | 采集／重放 8 项、证据校验 12 项、冒烟 5 项 |
| 新增脚本 Ruff | **通过** | 覆盖本次 6 个脚本文件；最终回归结果以本报告同步提交为准 |
| 后端既有 Ruff | **通过** | `app tests`，与现有 CI 命令一致 |
| 后端默认数据目录 pytest | **4/5 通过** | `test_empty_knowledge_returns_empty` 错把正式知识库当空库 |
| 后端隔离数据目录 pytest | **5/5 通过** | 使用被 Git 忽略的空知识库 fixture 与真实 schema；有 2 条依赖弃用警告 |
| 缓存只读审计 | **理论候选 152 条** | 16 份有效缓存；61 条字段不合格，第 17 份为额度耗尽响应 |
| 正式证据结构校验 | **145 条通过** | 原 27 条逐字段保留，新增 118 条；100 条数量门槛通过 |
| 正式库真实链接检查 | **0 个确定坏链接，75 个警告** | 本轮另剔除 7 条；403／429／超时只记警告，不冒充全文核验 |
| 本地真实冒烟 | **3/4 通过** | 首页、健康、离线规划师通过；过滤知识检索失败 |
| 公网真实冒烟 | **3/4 通过** | 结果同上；公网仍加载旧 27 条证据 |
| 公网匿名 API | **11/11 通过** | OAuth 关闭态、项目增删读改、项目码恢复、Cookie 属性；测试项目已删除 |
| ECS Docker / Compose | **已构建并运行** | 阿里云香港 ECS，Docker 26.1.3、Compose 2.27.0 |
| 公网 HTTPS | **桌面外部实测通过** | Caddy + Let’s Encrypt；`/api/health` 返回 `ok=true`、`db=ok` |
| 后端公网绑定 | **已收紧到回环地址** | Docker 映射 `127.0.0.1:8080:8080`；不能据此声称外部 8080 已关闭 |

正式库 145 条中，68 条来自知乎站内搜索、77 条来自全网搜索；C 级 144 条、B 级 1 条。覆盖德国 99 条、美国 46 条，越南／沙特／印尼仍为 0。B 级只表示作者与公开点赞阈值满足规则，不表示内容已经人工全文核验。

## 公网与匿名流程

公网地址：`https://8.218.246.250.sslip.io`

- ECS：2 核 2 GiB、40 GiB ESSD、Alibaba Cloud Linux 3.2104。
- Caddy 反向代理到 `127.0.0.1:8080`，Let’s Encrypt 证书已签发。
- `/api/auth/me` 实测 `oauth_enabled=false`；`/api/auth/zhihu/start` 在未配置凭证时返回 503 `OAUTH_DISABLED`。
- 匿名项目创建、当前项目、保存版本递增、在新 Cookie 会话中用项目码恢复、删除及删除后 404 均通过。
- 项目 Cookie 实测包含 `Secure`、`HttpOnly`、`SameSite=Lax`。
- 匿名 `/api/auth/logout` 返回成功；这不代表真实知乎登录后的退出已验收。

原始结果见 `public-smoke-report.md` 与 `public-api-report.md`。本次没有重启真实容器，也没有使用手机 4G。

## 本地与公网冒烟复现

本地环境：`http://127.0.0.1:8765`，`AGENT_MODE=offline`，临时服务器在测试结束后停止。

```bash
python scripts/smoke_demo.py \
  --base-url http://127.0.0.1:8765 \
  --environment local \
  --expect-offline \
  --output docs/submission/smoke-report.md
```

公网复现：

```bash
python scripts/smoke_demo.py \
  --base-url https://8.218.246.250.sslip.io \
  --environment public \
  --expect-offline \
  --output docs/submission/public-smoke-report.md
```

失败请求：

```json
{
  "query": "德国 宠物牵引绳 外贸 出口 避坑",
  "marketId": "DE",
  "categoryId": "pet-leash",
  "top_k": 3
}
```

公网旧库加载 27 条，其中该市场和品类有 2 条。诊断显示候选集按 N=2 计算，但评分仍使用全局文档频率，例如「外贸」全局 DF=27，导致该词在过滤候选集中的 IDF 为负，最终被 `score > 0` 全部过滤。该问题交给检索负责人 B 修复，本次不改其实现。

## 证据命令

离线重放不调用 CLI 或网络，已有行及编号保持不变；校验失败不会替换正式文件：

```bash
python scripts/ingest_zhihu.py \
  --replay-dir data/raw/20261205 \
  --limit 200 \
  --min-items 100 \
  --dry-run
```

去掉 `--dry-run` 才会写入正式文件。`data/raw/` 被 Git 忽略，重放依赖本地原始缓存和历史坏链接清单。

日常结构及实际链接检查：

```bash
python scripts/check_evidence.py \
  --input data/knowledge.json \
  --min-items 100 \
  --min-per-category 1 \
  --check-links
```

该命令本次实测通过，75 个访问警告不导致失败。最终提交门槛仍必须另外执行：

```bash
python scripts/check_evidence.py \
  --input data/knowledge.json \
  --min-items 100 \
  --min-per-market 1 \
  --min-per-category 5 \
  --require-all-pairs \
  --check-links
```

最后一个命令本次实测返回 **37 个错误**：越南／沙特／印尼三个市场为空，另有 34 个市场×品类空组合；覆盖错误存在时跳过链接请求。它在五市场、全组合覆盖和每品类数量全部满足前必须保持失败，不得降低门槛冒充通过。

## 未执行与阻塞

- **A 的 20 条端到端评测：未执行。** 仓库没有 `eval/cases.yaml`，没有用例内容、请求和断言，不能编造 20 条结果。
- **GitHub Actions：未核实通过。** 当前没有可验证的本分支成功记录；CI 增补需求见 `ci-request.md`。
- **手机 4G：未执行。** 已有公网 HTTPS 地址，但仍需真实移动网络测试。
- **容器重启持久化：未执行。** 项目恢复已跨新 Cookie 会话验证，不能冒充 Docker 重启验证。
- **真实 OAuth：未执行。** 缺 App ID／Key 与赛事后台回调登记；当前仅匿名和关闭态可用。
- **145 条候选库公网部署：未执行。** 功能分支已推送，线上仍是 27 条，待与检索修复一起部署。
- **在线模型评测：未执行。** 本次只验证离线规则模式，没有调用真实 LLM。
