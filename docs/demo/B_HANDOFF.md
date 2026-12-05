# B 交付与联调记录 · 2026-12-05

## 已实现

- `prototype/index_v5.html` 继续保持单文件，无构建步骤，无新增前端运行依赖。
- 规划师、总管、市场助手和团队对话走同源 `/api/chat`；六秒中断、无 key、错误、断网均切原有本地模板，并标注「离线规则」。财务、法务和客服保留原有确定性规则。
- 引用使用 `url`，检查 HTTP(S) 链接，保留标题、日期、等级。在线测试使用受控响应，未宣称真实模型联调通过。
- ProjectStore 本地立即保存、远端 1.5 秒防抖，15 秒重试，支持保存期间继续编辑、409 载入 latest、项目码确认换绑、连接恢复后补传。
- 页面隐藏/关闭时先保存本地，小于约 60KB 且无进行中请求时使用 keepalive PUT。浏览器可能取消关闭时的网络请求；大项目依靠提前防抖及重新打开后的补传，不承诺关闭瞬间必定上传。
- 项目码仅在服务可用时显示在弹窗内，可复制；离线隐藏入口，避免出现在演示画面。
- 登录入口按 `/api/auth/me.oauth_enabled` 显示；支持 pending 账号二次确认、绑定当前、载入已有和退出。前端不读取 token。真实 OAuth 需要 C 配置并联调。
- RAG 修复全库词频与过滤后文档数混用导致的 BM25 漏检；预缓存词频，中文 bigram 不跨空白边界，损坏文件返回空，拒绝空标题和非 HTTP(S) 来源。
- 三个角色 Prompt 位于 `backend/agent/prompts/{boss,sales_growth,ops}.md`，交由 A 的 runtime 加载；当前 `chat.py` 仍用其内置 SYSTEM_PROMPT，B 未修改 A 的代码。
- 经项目负责人确认，契约 2.1.0 增加可选 `workspace`，保存完整现有界面状态。该字段不发送给 Agent，不接受模型写入。其他顶层契约不变。OpenAPI 已重生成，语义无变化（state 本来就是自由 JSON object）。

## 验证

```powershell
# 仓库根目录；使用 Python 3.11 创建的项目内虚拟环境
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8765

# 另一个终端，backend 目录
..\.venv\Scripts\python.exe -m pytest -q tests app/rag/test_retrieval.py
..\.venv\Scripts\python.exe -m ruff check app tests

# 仓库根目录；需要 Node 22 与已安装的 Chrome
node prototype/browser-check.mjs
.\.venv\Scripts\python.exe scripts/check_evidence.py --min-items 0
```

结果：10 项 Python 测试、Ruff、22 项真实 Chrome 浏览器检查通过。覆盖十轮对话、刷新、独立浏览器项目码续接、409、在线受控响应、引用校验、六秒超时、断网/恢复、并发保存、重置隔离、取消换绑、OAuth 确认弹窗与 390px 布局。浏览器测试使用临时配置，不读取个人 Chrome 配置。

## A/C 接口交接

- **A**：加载三个 Prompt；提供真实在线 Agent 联调。现有模型 patch 只能暂存已知市场/品类建议，不自动改写成本、订单、审批和事实；档案由已有用户文本解析更新，报价仍由代码计算。
- **C**：补充真实 `data/knowledge.json`。当前文件是空数组；证据检查允许空库通过，只代表未引入无来源数据，不代表知识库验收完成。
- **C**：`auth.py` 的 `/zhihu/start` 把 oauth_tx Cookie 写入传入的 `Response`，最后返回另一个 `RedirectResponse`，Cookie 不会随重定向发出。请在实际返回的重定向响应上设置 Cookie 后再测真实登录。B 未修改该文件。
- **A/C**：完整 workspace 含供应商、订单与对话；项目码是访问凭证，不能写进截图、视频、日志或 URL。演示录制时网络已禁用，使用的均为仓库虚构示例。

## 演示视频

- `b-demo-90s.webm`：1920×1080 输出，中间保留 1440×900 原始界面，90 秒，内嵌中文字幕及「界面回放 / 离线示例」角标，无音轨。
- 这是九个真实断网界面的字幕回放，非连续鼠标录屏；未冒充实时服务或真实成交。
- `scene-1.png` 至 `scene-9.png` 为实际界面截图；`video-metadata.json` 为浏览器读取的尺寸/时长。
- 重新生成：后端在本机 8765 端口运行时，执行 `node docs/demo/record-demo.mjs`。
- 视频、截图、虚拟环境和运行时数据库不进入代码 PR。视频由用户另行上传分享给 C；本次未替用户发送消息或上传。
