@AGENTS.md

# CLAUDE.md · Claude Code 附加规则

本仓库的 AI 总规则在 `AGENTS.md`，上面已导入；以下是 Claude Code 的补充。

- 每个任务开新会话；不要把上一个任务的失败上下文带进来。
- 多文件任务先用 plan 模式；改超过 3 个文件先拆任务。
- 只改自己 owner 的目录；不改 `docs/02_CONTRACTS.md`、别人的目录。
- 当前前端是 `prototype/index_v5.html` 单文件；不要创建 React/Vite/frontend。
- 改完跑 `scripts/check.ps1`（Windows）或 `scripts/check.sh`，把结果贴出来。
- 需要同时开多个窗口时，用 `git worktree` 给每个窗口独立工作目录，不要共用。
- 需要评审时，只把 diff + 任务卡 + 验收给评审模型，不要给作者的推理过程。
