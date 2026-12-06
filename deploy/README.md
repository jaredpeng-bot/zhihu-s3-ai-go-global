# 部署说明（C 负责）

## 铁律

- `data/` 必须是**持久目录**；否则容器重启后 `projects` / `sessions` 全丢。
- 只跑 **1 个 uvicorn worker**；SQLite 不适合多 worker 并发写。
- `data/app.db` 不进 Git；部署前备份。
- OAuth 回调 URL 必须与赛事页面登记**逐字符一致**（协议、域名、路径、末尾斜杠）。
- App Key、LLM Key、Session Secret 只放平台 Secret 或本地 `.env`，不进镜像、不进日志。
- Compose 默认只提供本机 HTTP；公网 HTTPS 由 CloudBase 或云主机反向代理提供，不能把本机 HTTP 验收写成 HTTPS 通过。

## V3 本地验收（暂不部署）

当前 `develop` 是 V3 工作台（`bea02e2`，含 A 的 `3cbe9ec`）。先只在本机跑：

```bash
cd frontend
npm ci
npm run typecheck
npm run build
cd ..
git diff --exit-code -- prototype/index_v5.html

cd backend
python -m pytest -q
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

另开一个终端：

```bash
TEST_BASE_URL=http://127.0.0.1:8000/ node scripts/smoke_ui.mjs
```

- 构建产物必须和源码同一次提交；不要手改 `prototype/index_v5.html`。
- 本地预览不等于公网验收；**V3 尚未部署**，公网仍是 12-04 的旧前端。
- 部署前先跑完上面的命令，把 SHA、真实结果和截图写进 `docs/submission/integration-handoff.md`。

## 本地 Docker

在仓库根目录准备 `.env`（参考根目录 `.env.example`），至少设置随机 `SESSION_SECRET`。Compose 会拒绝使用旧的 `change-me` 默认值。

```bash
docker build -f deploy/Dockerfile -t zhihu-s3-ai-go-global:local .
docker compose --env-file .env -f deploy/docker-compose.yml up --build -d
docker compose --env-file .env -f deploy/docker-compose.yml ps
curl http://localhost:8080/api/health
```

数据落在宿主机 `data/app.db`。删容器不删数据；删 `data/app.db` 才会清空。镜像内健康检查只认定 `ok=true` 且 `db=ok`。

### 本地冒烟

默认 `AGENT_MODE=offline` 时：

```bash
python scripts/smoke_demo.py \
  --base-url http://127.0.0.1:8080 \
  --environment local \
  --expect-offline \
  --output docs/submission/smoke-report.md
```

若明确配置了在线模型，去掉 `--expect-offline`。脚本检查首页、健康接口、规划师对话和知识检索，不调用评测集，不代替人工浏览器验收。

## 重启与持久化验证

```bash
# 1. 创建项目并记录返回的项目码
curl -c cookies.txt -X POST http://localhost:8080/api/projects \
  -H 'Content-Type: application/json' \
  -d '{"state":{"step":1}}'

# 2. 重启容器
docker compose --env-file .env -f deploy/docker-compose.yml restart

# 3. 用同一个项目码续接
curl -b cookies.txt -X POST http://localhost:8080/api/projects/resume \
  -H 'Content-Type: application/json' \
  -d '{"code":"<项目码>"}'
```

`cookies.txt` 含会话信息，不得提交。验证后删除本地临时文件。

## CloudBase / 云主机

### CloudBase 云托管

1. 新建自定义容器服务，使用 `deploy/Dockerfile`，容器端口 `8080`。
2. 确认持久卷能力并挂载 `data/`；不支持持久化时停止上线，改用支持持久卷的云主机。
3. 在平台 Secret 中配置 `SESSION_SECRET`；按需配置 `LLM_*` 和 `ZHIHU_OAUTH_*`。
4. 将 `APP_BASE_URL` 与 `ZHIHU_OAUTH_REDIRECT_URI` 设置为平台分配的公网 HTTPS 地址。
5. 完成平台 HTTPS、健康检查和重启持久化验收后，再对外提交链接。

### 云主机

- 建议至少 2C2G，安装 Docker；Caddy 等反向代理监听 80/443，转发到本机 8080。
- 防火墙仅开放必要端口；不要直接把 8080 暴露为公网明文服务。
- 域名 DNS、HTTPS 证书和持久卷均需要实际验证，本仓库不虚构公网地址。

## OAuth 配置与候选分支部署

真实 App Key 不写入命令行、仓库或部署日志。服务器已有 `.env` 时，用隐藏输入更新，保留 LLM 等其他配置：

```bash
cd /opt/zhihu-s3-ai-go-global
read -r -p "Zhihu App ID: " ZHIHU_ID
read -r -s -p "Zhihu App Key: " ZHIHU_KEY; echo
export ZHIHU_ID ZHIHU_KEY
python3 - <<'PY'
import os
from pathlib import Path

path = Path('.env')
values = {
    'APP_BASE_URL': 'https://8.218.246.250.sslip.io',
    'ZHIHU_OAUTH_APP_ID': os.environ['ZHIHU_ID'],
    'ZHIHU_OAUTH_APP_KEY': os.environ['ZHIHU_KEY'],
    'ZHIHU_OAUTH_REDIRECT_URI': 'https://8.218.246.250.sslip.io/api/auth/zhihu/callback',
}
lines = path.read_text(encoding='utf-8').splitlines() if path.exists() else []
seen = set()
output = []
for line in lines:
    key = line.split('=', 1)[0].strip() if '=' in line and not line.lstrip().startswith('#') else ''
    if key in values:
        line = f'{key}={values[key]}'
        seen.add(key)
    output.append(line)
for key, value in values.items():
    if key not in seen:
        output.append(f'{key}={value}')
path.write_text('\n'.join(output) + '\n', encoding='utf-8')
PY
unset ZHIHU_ID ZHIHU_KEY
chmod 600 .env
```

部署评审中的候选分支，不直接切换 `main/test`：

```bash
git fetch origin feat/sherlock-oauth-persistence
git switch feat/sherlock-oauth-persistence 2>/dev/null || \
  git switch -c feat/sherlock-oauth-persistence --track origin/feat/sherlock-oauth-persistence
git pull --ff-only
git log -1 --oneline
docker compose --env-file .env -f deploy/docker-compose.yml up --build -d
docker compose --env-file .env -f deploy/docker-compose.yml ps
curl -fsS http://127.0.0.1:8080/api/health
```

赛事后台回调必须逐字符登记为：

```text
https://8.218.246.250.sslip.io/api/auth/zhihu/callback
```

验证 start 时不要把 Cookie 值复制进报告：响应应为 302，Location 指向知乎，实际响应含 `oauth_tx` 的 `Secure + HttpOnly + SameSite=Lax` Cookie。真实 callback、confirm 和 logout 必须由浏览器授权流程另行验收。

## 公网部署后验收

```bash
python scripts/smoke_demo.py \
  --base-url https://<实际域名> \
  --environment public \
  --output docs/submission/public-smoke-report.md
```

- [ ] 手机 4G 打开公网 HTTPS URL，首页可操作。
- [ ] `/api/health` 返回 `ok=true`、`db=ok`、`knowledge_items>0`。
- [ ] 创建项目 → 刷新仍在。
- [ ] 重启容器 → 项目码仍能续接。
- [ ] 公网冒烟报告实际通过，失败项已处理。
- [ ] OAuth 有凭证时验证登录/退出；没有凭证时入口隐藏。
- [ ] 回调地址与赛事后台完全一致；Access Token 未出现在前端或日志。
