@AGENTS.md

# CLAUDE.md · Claude Code 附加规则

本仓库的 AI 总规则在 `AGENTS.md`，上面已导入；以下是 Claude Code 的补充。

- 每个任务开新会话；不要把上一个任务的失败上下文带进来。
- 多文件任务先用 plan 模式；改超过 3 个文件先拆任务。
- 只改自己 owner 的目录；契约只由 A 改，改完更新版本号并重生成 `docs/openapi.json`。
- 前端源码是 `frontend/`（React 19 + Vite）；`prototype/index_v5.html` 是 `npm run build` 生成的产物，不要手改；legacy engine 只做兼容。
- 改前端后跑 `cd frontend && npm ci && npm run build`，再跑 `scripts/check.ps1` 或 `scripts/check.sh`。
- 改完跑 `scripts/check.ps1`（Windows）或 `scripts/check.sh`，把结果贴出来。
- 需要同时开多个窗口时，用 `git worktree` 给每个窗口独立工作目录，不要共用。
- 需要评审时，只把 diff + 任务卡 + 验收给评审模型，不要给作者的推理过程。
