# 部署说明（C 负责）

## 铁律

- `data/` 必须是**持久目录**；否则容器重启后 `projects` / `sessions` 全丢。
- 只跑 **1 个 uvicorn worker**；SQLite 不适合多 worker 并发写。
- `data/app.db` 不进 git；部署前备份。
- OAuth 回调 URL 必须与赛事页面登记**逐字符一致**（协议/域名/路径/末尾斜杠）。
- App Key、LLM Key 只放平台 Secret，不进镜像、不进日志。

## 本地 Docker

```bash
cd D:/知乎黑客松_出海/04_开发
docker compose -f deploy/docker-compose.yml up --build -d
curl http://localhost:8080/api/health
```

数据落在宿主机 `data/app.db`。删容器不删数据；删 `data/app.db` 才会清空。

## 重启验证（18:30 前必须做）

```bash
# 1. 浏览器打开 / 调接口创建一个项目，记住项目码
curl -s -c cookies.txt -X POST http://localhost:8080/api/projects \
  -H 'Content-Type: application/json' -d '{"state":{"step":1}}'

# 2. 重启容器
docker compose -f deploy/docker-compose.yml restart

# 3. 用同一个项目码续接
curl -s -b cookies.txt -X POST http://localhost:8080/api/projects/resume \
  -H 'Content-Type: application/json' -d '{"code":"<项目码>"}'
```

## CloudBase / 云主机

- CloudBase 云托管：自定义容器，端口 8080；确认是否支持持久卷。**不支持就把 `data/` 挂到支持持久化的路径，或改用云主机。**
- 云主机：2C2G 起，Docker + Caddy 反代 8080，自动 HTTPS；防火墙只开 80/443/22。
- 环境变量见仓库根 `.env.example`；`APP_BASE_URL`、`ZHIHU_OAUTH_REDIRECT_URI` 必须与公网地址一致。

## 部署后验收

- [ ] 手机 4G 打开公网 URL
- [ ] `/api/health` 返回 `ok=true`、`db=ok`
- [ ] 创建项目 → 刷新仍在
- [ ] 重启容器 → 项目码仍能续接
- [ ] `knowledge_items > 0`（C 的 20 条入库后）
- [ ] OAuth 有凭证时登录/退出；没有则入口隐藏
