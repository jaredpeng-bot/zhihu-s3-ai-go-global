# 知海 React V3 · B 交付说明

基线已合入最新 `develop 3cbe9ec`，包含 A 的四步语义、上下文字段、数字来源防护和 CI 更新。源码在 `frontend/`，构建后仍由 FastAPI 提供 `prototype/index_v5.html`；不要手改产物。本轮只做本地验收，不部署，不合并 main/test。

## 本轮功能

| 任务 | 实现与文件 |
|---|---|
| B02 | `workspaces-v3.tsx` 的统一客户/供应商/订单详情与报价草稿；`bridge-v3.ts` 的 `openEntity / startQuote / saveQuoteDraft / approveDraft`。草稿允许资料不齐，批准沿用原核验、MOQ、毛利和询盘规则。 |
| B03 | `workspace-rules.ts` 幂等迁移未知值；空预算/市场/品类及成本不参与确认与报价；旧未确认值留作恢复参考。真实项目空态，客户示例只读，不创建示例项目，不导入整套样例，不新增项目切换器。 |
| B04 | 与规划师对话：展开、切 planner、聚焦；`agentChat` 10 秒；401/403/422/429 保留错误，不执行本地档案抽取。 |
| B05 | 七项主导航：概览、客户与发现、供应商与发现、订单追踪、市场与选品、数据分析、个人档案；询盘/触达及物流归入子模块或订单详情。市场页提供不要求客户的独立成本测算，复用原公式且不改现有报价；原复杂表单继续复用。 |
| B06 | 四角色可主动切换；项目/对象类型/对象ID/角色隔离线程；仅裁剪摘要传 `facts.context`。历史滚动锚点、“有新回复”和确定性总管提醒；已读不代表完成。 |
| B07 | 首次轻量身份问题可跳过，旧 guideMask 关闭；设置可继续起步；step 1–4 与 A 口径一致；同输入生成方案幂等，档案修改使新方案待复核，历史订单价格保持。 |
| B08 | `tests/` 中的完整主链、表格、异常/恢复和录屏脚本；新版回放明确标离线、示例和回放。 |
| B01（并行修复） | ProjectStore 等待当前项目 hydrate 后再进入 ready；OAuth pending 暂停自动远端保存；绑定时重读版本，有脏数据需明确同意后保存；冲突/载入其他项目前留恢复草稿；启动渲染不写默认快照，手动保存等待在途修改，旧项目响应不能改写新项目版本。 |

匿名用户显示访客，客户负责人缺失显示未分配。无外部来源的旧“知乎高赞/共识/实操”背书改为内置规则示例；实际证据与等级由现有知识接口返回。

## 状态与边界

- 业务状态仍只有引擎中的 ProjectState，ProjectStore 写本地与 SQLite。React 不另建持久业务 store；`uiV2` 增量保存起步入口、草稿和提醒已读元数据，`workspace.version` 保持 2。
- 引用使用 `url/date/grade`；不发送整个 workspace、项目码、Cookie、Token 或真实 UID 给模型。
- 当前仅单产品；没有新增服务、实时买家搜索、真实邮件发送或实时承运商接口。检索式、草稿、人工物流节点都有明确边界。
- 新界面默认隐藏 OAuth 登录入口。后续需队长放行、C 完成真实回归后才以 `VITE_ENABLE_OAUTH=true` 构建启用；已登录用户仍可退出，已有 pending 仍需明确确认。
- OAuth 浏览器测试使用模拟身份响应，真实项目保存/读取/恢复接口；不构成真实知乎授权通过。C 仍需验收真实绑定、再次登录和手机网络。
- 冲突恢复草稿是显式备份，不自动覆盖服务端。可在设置导出；不把它当第二个自动同步状态源。

## 本地启动与验收

使用现有 Python 3.11 虚拟环境，在 `backend/` 启动：

```powershell
$env:APP_DB_PATH='完整路径\data\v3-local.db'
$env:APP_BASE_URL='http://127.0.0.1:8771'
$env:AGENT_MODE='offline'
python -m uvicorn app.main:app --host 127.0.0.1 --port 8771
```

独立终端在 `frontend/`：

```powershell
npm ci
npm run typecheck
npm run build
npm run test:browser
npm run test:store
```

浏览器测试使用 Node 22 的原生 WebSocket 与本机 Chrome，不增加依赖。可用 `BASE_URL` 改服务地址、`CHROME_PATH` 改 Chrome 路径、`TEST_TMP_DIR` 改临时目录。默认临时配置位于已忽略的 `frontend/.browser-tmp/`，结束时清理，不接触个人浏览器登录资料。

`test:browser` 为业务主链＋表格交互；`test:store` 为纯规则＋绑定/恢复/错误态。证据输出在 `docs/demo/v3/`。A 已增加 Node22＋Chrome 的 ui-smoke job；原脚本仍使用旧菜单选择器。已提供 B 所属的 tests/smoke-v3.mjs 及 tests/A-smoke-ui.patch，供 A 审查后更新 scripts/smoke_ui.mjs；本轮不直接修改 A 的脚本。完整回归可另行纳入流水线。

在 `backend/` 执行 `python -m pytest -q`。源码与生成 HTML 一起提交后，在干净检出再 `npm run build`，`git diff --exit-code -- prototype/index_v5.html` 应为空。

## 90 秒演示

```powershell
$env:DEMO_OUTPUT='完整路径\交付目录'
node frontend/tests/record-v3-demo.mjs
```

从仓库根运行，或按脚本位置调整路径。脚本采集1440×900的真实UI状态，合成1920×1080、90秒带中文字幕的 WebM 回放；九个场景走新用户→约束候选→市场证据→品类→方案→客户→供应商核验→报价→订单物流。全程标“界面回放 / 离线规则 / 示例资料”。录制使用隔离测试项目和明确的演示夹具，不是真实在线模型或真实交易演示。元数据验证尺寸、时长和1/45/85秒可解码。

视频及逐场景大图放本地交付目录，不提交大视频到 Git。交给 C 的应是新版视频，不复用旧 HTML 版录屏。

## 给 A / C 的交接

- A：本分支已合入 `3cbe9ec`，请审查 B 差异并套用上述 UI smoke 适配补丁；本轮 B 没有改 `backend/app/agent/*`、契约、CI 或 C 的后端文件。保留四步和 `facts.context` 口径，按同一 SHA 验收源码、产物与材料。
- C：使用6条历史、6条日志、4条想法和订单的夹具，继续真实 OAuth 内容保持与再次登录恢复；确认新线程/草稿/关联字段均保存。真实凭据不交给前端、不写日志。部署仍等待队长放行。
- 回退：回退本轮 B 提交及对应生成 HTML；不清库、不删工作区、不反向迁移未知字段。既有未确认值与冲突草稿仅供人工核对恢复。
