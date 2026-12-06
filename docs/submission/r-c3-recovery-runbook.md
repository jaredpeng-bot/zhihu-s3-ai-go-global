# R-C3 启动、备份、恢复与代码回滚手册

本手册区分**已实际执行的本地验收**与**仅供最终部署操作人执行的命令**。本轮没有部署，也没有在服务器执行下面的回滚命令。

## 1. 本地自动验收

在仓库根目录使用项目 Python 环境：

```bash
.venv/Scripts/python.exe deploy/verify_local_readiness.py
```

2026-12-06 实测：**8/8 通过**。脚本使用独立临时数据库、真实 145 条知识库和强制离线规则，验证：

- 健康接口与实际知识加载；
- DE × pet-leash 命中和 VN × pet-leash 空数组；
- 脱敏完整项目保存、409 `latest`；
- SQLite backup API 一致性备份及 `integrity_check`；
- FastAPI 应用关闭／重开后的完整状态恢复；
- 备份后出现更新版本时，停止应用、再备份当前库并恢复到备份点；
- 恢复后的完整 `state` 与备份点逐字段一致。

机器可读结果：`eval/local-readiness.json`；生成报告：`docs/submission/r-c3-local-readiness.md`。

边界：这不是 Docker 重启、公网 HTTPS、真实知乎 OAuth、浏览器或代码回滚实测。

## 2. 启动前检查

1. 确认操作分支和完整 SHA，记录 `git status --short --branch`、`git log -1 --oneline`。
2. `.env` 中配置随机 `SESSION_SECRET`，不得使用旧默认值；密钥只放 `.env`／Secret。
3. 确认 `data/` 是持久目录，Compose 只运行一个 uvicorn worker。
4. 确认 `APP_BASE_URL` 与实际环境一致；公网回调必须逐字符匹配，但本轮不部署。
5. 先执行后端、前端、证据和本地就绪验收，不把历史结果冒充当前 SHA。

本地 Docker 启动命令供操作人执行：

```bash
docker compose --env-file .env -f deploy/docker-compose.yml up --build -d
docker compose --env-file .env -f deploy/docker-compose.yml ps
curl -fsS http://127.0.0.1:8080/api/health
```

Compose 默认仅绑定 `127.0.0.1:8080`，不能将该 HTTP 结果写成公网 HTTPS 通过。

## 3. 一致性备份

本地自动脚本已在隔离环境验证 Python SQLite backup API。服务器操作优先使用容器内 Python 3.11，避免依赖宿主机 Python 是否支持 `Connection.backup`。

以下命令是操作手册，**本轮未在服务器执行**：

```bash
cd /opt/zhihu-s3-ai-go-global
backup="/opt/zhihu-backups/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup"

docker compose --env-file .env -f deploy/docker-compose.yml exec -T app python - <<'PY'
import sqlite3

src = sqlite3.connect('/app/data/app.db')
dst = sqlite3.connect('/app/data/readiness-backup.db')
src.backup(dst)
result = dst.execute('PRAGMA integrity_check').fetchone()
assert result and result[0] == 'ok', result
dst.close()
src.close()
PY

mv data/readiness-backup.db "$backup/app.db"
cp -a data/knowledge.json "$backup/knowledge.json"
sha256sum "$backup/app.db" "$backup/knowledge.json"
```

如果命令失败，不得输出 `BACKUP_OK`，也不得继续覆盖数据。备份目录不放仓库，不提交数据库或知识库运行副本。

## 4. 数据恢复

**必须先停止应用，且恢复前再次备份当前数据库。**

```bash
cd /opt/zhihu-s3-ai-go-global
backup="<已经验证的备份目录>"

docker compose --env-file .env -f deploy/docker-compose.yml stop app
current="/opt/zhihu-backups/before-restore-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$current"
cp -a data/app.db "$current/app.db"
cp -a data/knowledge.json "$current/knowledge.json"

rm -f data/app.db-wal data/app.db-shm
cp -a "$backup/app.db" data/app.db
# 仅在备份包同时要求恢复知识文件时执行：
# cp -a "$backup/knowledge.json" data/knowledge.json

docker compose --env-file .env -f deploy/docker-compose.yml start app
docker compose --env-file .env -f deploy/docker-compose.yml ps
curl -fsS http://127.0.0.1:8080/api/health
```

随后用专门的脱敏验收项目验证项目码恢复和完整状态，不使用真实用户项目。不要仅因健康接口通过就宣称内容恢复通过。

## 5. 代码回滚

代码回滚和数据恢复是两件事；只有明确需要时才同时执行。先备份数据，再回滚到**已验证的完整 SHA**：

```bash
cd /opt/zhihu-s3-ai-go-global
git fetch origin
git switch --detach <已知良好的完整SHA>
git rev-parse HEAD
# 人工核对输出与目标 SHA 完全一致；不一致则停止。

docker compose --env-file .env -f deploy/docker-compose.yml up --build -d
curl -fsS http://127.0.0.1:8080/api/health
```

- 不 force push，不对 `main/test/develop` 做 hard reset，不在未核对 SHA 时重建。
- 回滚后执行本地／公网冒烟和项目持久化验收，记录实际操作人、时间、前后 SHA。
- 本轮只提供命令，不宣称代码回滚已实测；本地实测仅覆盖数据恢复。

## 6. 安全与交付边界

- 不打印 `.env`、App Key、LLM Key、Session Secret、Cookie 或 Access Token。
- 不提交 `app.db`、备份目录、项目码、个人项目或临时服务器日志。
- 模拟 OAuth 不等于真实知乎 OAuth；真实结果必须单独记录。
- 最终发布时把本手册中的分支、SHA 和验收结果替换为同一最终集成版本。
