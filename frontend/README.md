# 知海 Premium Workspace V2

本轮按用户明确指令使用 React / TypeScript / Tailwind / shadcn 风格组件、Lucide、TanStack Table 与 Recharts。此授权取代旧 AGENTS.md 中的单文件实现方式限制；不改变后端 API 契约。

## 预览与构建

后端仍按原方式运行。本次隔离预览为 `http://127.0.0.1:8770/`。

```powershell
# 仓库根目录；使用项目的 Python 3.11 环境
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8770

# frontend 目录；Node 22
npm ci
npm run dev
# 开发界面 localhost:5173，/api 代理到 127.0.0.1:8770

npm run build
```

构建先做 TypeScript 检查，再生成自包含 HTML，并复制到 `prototype/index_v5.html`。既有 FastAPI 与 Docker 部署仍读取该文件，不需要新增静态资源端点，也不要求生产环境启动 Node。Inter 与 Noto Sans SC 字体已打包，不依赖外部字体 CDN。

`prototype/index_v5.html` 是构建产物，请修改 `frontend/src` 后重新构建，不直接编辑产物。单文件产物约 5.2 MB，主要包含自托管中文字体和依赖，团队的 HTTP 压缩配置由部署负责人处理。

## 状态与业务兼容

- React 提供全局导航、客户表格、详情面板、分析图表、命令面板和上下文 Copilot。
- `prototype/legacy-engine.html` 保留既有状态格式、规则、ProjectStore、角色接口和详细业务流程，包含已验证的对话选择确认修复。
- `src/engine.ts` 以同源 srcDoc iframe 初始化该引擎，通过白名单适配方法和只读快照接入 React。报价、供应商确认、订单节点、单证和历史工具在侧滑工作台中继续使用原业务校验，并应用新版展示样式。
- 这是保留业务行为的渐进迁移，不是将所有旧表单都重写成 React。兼容引擎仍需要保留，不能删除 `legacy-engine.html` 后直接重建。
- 沿用原 localStorage key、Cookie、API 路径与 workspace 项目快照；没有新的项目数据库或身份凭据存储。视图配置存入已有 workspace 的 `uiV2` 展示设置。
- 保存视图恢复筛选、搜索、排序与显示列；客户备注、阶段和批量更新通过原 ProjectStore 持久化。
- 每个客户有独立 AI 沟通线程，切换上下文不会混用客户历史；换项目后旧响应不应用到新项目。

## 功能与数据边界

- 客户表格支持搜索、多维筛选、排序、分页、显示列、保存视图、阶段编辑、批量阶段变更、CSV 导入/导出、客户新增与备注。
- 命令面板使用 Ctrl / ⌘ K；Ctrl / ⌘ + 反斜杠折叠导航。桌面、平板和手机有相应布局，表格在容器内横向滚动。
- 无客户时展示明确标记的虚构示例视图，域名全部使用 `.example`。新增实际客户会展示当前项目；编辑示例会将其加入示例工作区记录，不伪装成真实获客。
- 线索发现提供已有 B2B 探索入口；没有新增实时客户数据库、联网企业背景服务、邮件投递、物流 API 或实时查价服务。
- Copilot 使用既有 `/api/chat` 和来源引用，离线时标注本地规则。评分是示例规则分值，不是信用评分或模型认证结果。
- 邮件为草稿；报价、单证、发布和付款仍由用户核准。操作不会自动联系客户。
- 顶栏没有同步、在线模式、项目码或新手指引；项目恢复与同步状态在设置中。正式和测试入口不自动弹出新手引导。

## 代码位置

| 文件 | 责任 |
|---|---|
| `src/App.tsx` | 工作空间布局、导航、详情与表单 |
| `src/components/customer-table.tsx` | TanStack 客户数据表与保存视图 |
| `src/components/copilot.tsx` | 上下文、对话、引用与选择确认 |
| `src/components/pages.tsx` | 市场、任务、订单、询盘、图表 |
| `src/components/ui/` | 基于 Radix / CVA 的 shadcn/ui 风格基础组件 |
| `src/engine.ts` | 旧业务兼容桥接与白名单操作 |
| `src/styles.css` / `refinements.css` | 设计 token、布局、可读性与响应式样式 |
| `tests/browser.mjs` | 真实 Chrome 交互与响应式回归 |

## 验证

后端在 8770 运行时，从仓库根目录执行：

```powershell
node frontend/tests/browser.mjs
```

测试浏览器使用临时配置，不接触个人 Chrome 登录会话。覆盖客户新增/刷新、保存视图、表格交互、客户独立 AI 历史、选择联动、跨浏览器项目码、详细工作台、导航和响应式布局。截图与结果保存在 `docs/demo/premium-v2/`。

本轮后端基线：108 项测试通过，Ruff 通过；TypeScript 和生产构建通过。真实在线模型、真实 OAuth 与生产发布需要原有凭据和部署环境，React UI 已在 PR #3 中提交；公网部署由 C 确认。

## 合并建议

从最新 develop 建立 `feat/b-premium-ui-v2`，提交 frontend 源码、锁文件、`prototype/legacy-engine.html` 与生成后的 `prototype/index_v5.html`。避免用整包覆盖 A/C 最新代码；让 A 添加前端构建检查到 CI，C 按原流程部署。保留已有接口与持久化验收，后续再逐个替换兼容表单。

## B 工作包功能补齐（2026-12-06）

- 新手起步为原生 React 页面：约束确认 → 市场预览并确认 → 品类匹配 → 当前方案。引导浮层仍关闭，业务起步入口保留。四步为呈现层进度，未修改后端 step 契约。
- 个人档案与规划师共享现有 ProjectState / workspace。五个关键条件未确认时显示待补充；城市、技能、偏好、排除项、验厂放在可选折叠区。
- 在线只接收并校验 API state_patch；离线才使用本地解析，支持多轮候选累积。模糊输入继续追问，确认后才写入档案并让受影响方案重新核查。
- 起步和档案使用同一份规划师对话；按项目隔离，保留刷新/跨浏览器项目码续接。
- 引用保留 url、日期、等级；FOB/MOQ 等术语解释改为可见侧栏。设置中保留同步状态、恢复项目码、按 oauth_enabled 显示登录；远端失效隐藏项目码。

验收：`node frontend/tests/b-work-package.mjs`，与 `node frontend/tests/browser.mjs` 配合运行。真实在线模型与 OAuth 仍需有凭据的环境联调；在线 patch 测试为明确的模拟响应。RAG、角色 prompts、API 路径与后端数据结构未在此次修复中修改。

原 B 包的 90 秒视频要求仍有效：旧视频不是新 React UI 的最终录屏，须在功能冻结后重新录制并交给 C，不把旧视频当作新版验收通过。
