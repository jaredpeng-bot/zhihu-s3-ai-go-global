# R-C3 一次性候选集成复验

日期：2026-12-06
状态：**本地候选复验完成，不是最终集成放行**

## 1. 候选来源与边界

为尽早发现跨分支问题，C 在独立临时工作区组合了以下远程提交：

| 组成 | 完整 SHA |
|---|---|
| A／集成 `origin/develop` | `9470ce1e0167d86c423c64c6bf44a9eaa489f3df` |
| B `origin/feat/b-v3-refactor` | `b5faff446505d226c08b976f93e812972e2bc4c4` |
| C `origin/feat/c-v3-persistence` | `17b9d3e1e3273ae00900f9a61d9939a801dd49c7` |
| C `origin/feat/c-r1-compat-fixtures` | `0a03adf8bd8bb7789fa6106e8652246920c03473` |
| C `origin/feat/c-r2-evidence-audit` | `3e3ea144b85d46a3c06d63bdfe048d7922777cb8` |

本地候选 HEAD：`7ed9d8edc714aa7f15c9c6c3d4c91e4371caa902`。

该候选仅用于本地测试，**没有推送，也不是 A 公布的最终集成 SHA**。测试结束后临时服务和临时工作区均移除。复验没有修改 `prototype/index_v5.html`、`frontend/src` 或 `backend/app`；`git diff --exit-code -- prototype/index_v5.html frontend/src backend/app` 通过。测试产生的截图、报告和 JSON 改动没有提交到 C 功能分支。

## 2. 实际通过项

| 范围 | 执行内容 | 实际结果 |
|---|---|---|
| 后端 | `cd backend && ../.venv/Scripts/python.exe -m pytest -q` | `134 passed, 1 xfailed, 2 warnings in 1.52s` |
| 后端静态检查 | `../.venv/Scripts/python.exe -m ruff check app tests` | 通过 |
| 证据脚本 | 对 ingest、证据检查、演示冒烟运行 pytest | `25 passed in 0.07s` |
| 离线评测 | `.venv/Scripts/python.exe eval/run_cases.py --mode offline --out eval/results-candidate-integration.md` | `21/21` 通过 |
| 引用审计 | `.venv/Scripts/python.exe eval/audit_citations.py` | `knowledge_hits=9, offline_chat_citations=0, empty_cases=2, rows=145` |
| 前端依赖 | `cd frontend && npm ci` | 安装 174 个包，成功 |
| 前端类型 | `npm run typecheck` | 通过 |
| 业务规则 | `npm run test:rules` | 通过；含 `R-B4 product incremental migration passed idempotently` |
| Store 韧性 | 隔离数据库、8771 临时服务下执行 `npm run test:store` | `22 resilience checks passed` |
| 前端构建 | `npm run build` | 2290 个模块；`dist/index.html` 5,270.51 kB，gzip 3,326.97 kB |
| 构建产物边界 | `git diff --exit-code -- prototype/index_v5.html` | 零差异 |
| V3 浏览器 | 临时服务下执行浏览器验收 | `41 V3 browser checks passed` |
| 表格与交互 | 临时服务下执行表格／交互验收 | `17 table/interaction checks passed` |

首次 Store 执行失败仅因 8771 临时服务尚未启动；启动隔离后端后同一验收通过，不记作产品缺陷。两个临时服务在复验后均已停止。

这些结果只覆盖上述本地候选。前端构建体积是实测记录，不代表本轮已做性能优化或达到新的性能门槛。

## 3. 发现的需要 A 修复的一行冒烟选择器

未修改的候选代码运行 `scripts/smoke_ui.mjs` 时失败：

```text
AssertionError [ERR_ASSERTION]: read-only sample customers render
```

定位到 `scripts/smoke_ui.mjs` 第 92 行仍查找旧按钮名：

```diff
- await clickButton('客户');
+ await clickButton('客户管理');
```

为判断这是选择器陈旧还是业务页面失败，C 只在一次性诊断进程的内存中做了上述替换，没有修改或提交 A 的文件。诊断结果为 **7/7 通过**，包括订单选择器和无运行时异常检查。

因此当前结论是：**业务页面在诊断条件下可通过，但原始冒烟脚本本身仍失败**。需要 A 在最终集成代码中修复这一行，并在最终 SHA 上重新运行原始 `ui-smoke`；不得把诊断后的 7/7 写成原脚本或最终 CI 已通过。

## 4. 仍未关闭的风险

1. R-C1 仍有 1 个 intentional xfail：旧客户端取得最新版本号后，可能用完整旧状态覆盖新字段。`134 passed` 和绿色 CI 均不代表此风险已修复。
2. 同一 DE × pet-leash 查询中，知识接口实际命中 9 条，强制离线 `/api/chat` 仍为 `citations=[]`。A 决定离线引用行为，B 验收引用卡与空态；C 不越权修改。
3. 候选中的 B 迁移规则测试通过，不等于 B 已提供最终迁移样例，也不等于 A 已冻结最终契约。
4. 本轮未执行真实在线模型、真实知乎 OAuth、Docker／公网 HTTPS、代码回滚或手机 4G 专项；模拟身份与离线结果不能替代这些项目。

## 5. 最终联验要求

A 合并并公布唯一最终 SHA 后，必须重新执行后端、证据脚本、离线评测、前端 typecheck／rules／store／build／browser、原始 UI smoke 和 C 本地就绪脚本。最终提交材料还需 B 提供对应该 SHA 的新 90 秒视频与桌面关键截图，并完成真实知乎 OAuth 内容保持验收。

本报告证明候选组合可以提前暴露并定位问题，**不证明所有评审项或最终提交门已经通过**。

## 4. A 侧后续处理（2026-12-07）

A 已在 `c2d6e10` 修复原始 `scripts/smoke_ui.mjs`（“客户管理”三标签、只读示例、产品工作区空态），并在最终本地集成 `develop@bc67ac4` 上重跑原始脚本：**12/12 通过**。本节第 3 节记录的诊断替换不再代表待办。
