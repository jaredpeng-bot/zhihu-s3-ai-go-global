# R-C2 来源与数据核对记录

日期：2026-12-06  
分支：`feat/c-r2-evidence-audit`  
基线：`origin/develop@9470ce1`

## 本轮结论

C 侧的数据结构检查、真实链接检查、实际 RAG 引用清单和零命中审计已执行。没有新增、删除或改写 `data/knowledge.json` 的证据条目。

- 正式数据与 RAG 索引均为 **145 条**。
- 数据结构检查通过。
- 真实 HTTP 链接检查通过：**0 个确定坏链，74 个访问受限警告**。
- DE × pet-leash 实际返回 **9 条 C 级引用**，全部带 `url/date/grade`，全部标记“未人工核验全文”。
- 两个零命中场景均返回 `items=[]`，不补推荐或来源。
- `sample=true`、`sample-` 开头 ID 和 `example.com` 占位 URL 均为 **0**。
- 同一查询的离线 `/api/chat` 返回 **`citations=[]`**，不能声称聊天或前端已经展示引用。

本轮只证明当前数据和 API 的实际行为，不证明来源内容真实、专业或适用于具体业务。

## 数据指纹

`data/knowledge.json` SHA-256：

```text
fc494e7912e126e8dfb4bdbac54ebb09a7a854a102130cc9263335188b538e27
```

审计脚本核对数据条数和 `app.knowledge.item_count()` 相等，避免只检查文件而实际索引未加载。

## 真实链接检查

执行命令：

```bash
.venv/Scripts/python.exe scripts/check_evidence.py \
  --min-items 0 --check-links --link-timeout 6 --link-workers 8
```

实际末行：

```text
OK: 145 items; 74 link warning(s)
```

分类统计：

| 分类 | 条数 | 解释 |
|---|---:|---|
| HTTP 403 | 68 | 自动访问受限；不是确定坏链，也不是全文核验 |
| HTTP 429 | 6 | 请求频率受限；不是确定坏链，也不是全文核验 |
| 未产生链接警告 | 71 | 本次 HEAD／GET 未触发检查器警告；不等于内容可信 |
| 确定坏链错误 | 0 | 本次未出现 404／410／DNS／TLS 等失败 |

完整原始输出保存在 `eval/evidence-link-check-20261206.txt`。历史报告中的 75 个警告属于 2026-12-05，不能当作本轮结果；`data/knowledge_report.md` 已分别标注两轮记录。

## 实际引用与零命中

可重复执行：

```bash
.venv/Scripts/python.exe eval/audit_citations.py
```

实际输出：

```text
audit ok: knowledge_hits=9, offline_chat_citations=0, empty_cases=2, rows=145
```

请求使用：

```json
{
  "query": "德国 宠物牵引绳 外贸 出口 避坑",
  "marketId": "DE",
  "categoryId": "pet-leash",
  "top_k": 9
}
```

结果：

1. `/api/knowledge` 返回 9 条，逐条 ID、标题、URL、日期、等级、分数和原始摘要保存在 `eval/citation-audit.json`。
2. 便于评审的清单保存在 `docs/submission/r-c2-actual-citations.md`，不含知乎作者字段或用户项目数据。
3. 这 9 条均为 C 级，且本次链接检查全部为 HTTP 403。因此只能演示“检索到带来源、待核验的资料”，不能演示为已确认合规、价格、关税或市场结论。
4. VN × pet-leash 和 DE × pet-leash 的无匹配查询词均返回 `items=[]`。空结果只说明当前数据未覆盖，不推断市场不存在相关资料。

## 需要 A／B 跟进

### A：引用链口径

同一查询下，知识接口返回 9 条，但强制离线的 `/api/chat` 返回 0 条引用。当前离线降级实现会丢弃路由已检索的 citations。是否应在离线回复中保留这些引用，需要 A 决定并修改 Agent；C 没有越权改动。

### B：界面与演示

- 引用卡片需要展示日期、等级和“未人工核验全文”；不能只显示标题和链接。
- 零命中展示空态和“当前库未收录”，不得用其他市场资料填充。
- 公开摘要中可能含商家宣传、统计数字、价格、认证或关税说法；C 级来源不能作为已核验业务事实。
- 演示使用实际清单中的 ID 对照来源，不伪造成实时搜索；前端实际展示与截图仍需 B 验收。

## 文件

- `eval/audit_citations.py`：隔离数据库、强制离线聊天的实际 API 审计脚本。
- `eval/citation-audit.json`：实际请求与响应，含逐条未核验标签。
- `eval/evidence-link-check-20261206.txt`：145 条链接检查原始输出。
- `docs/submission/r-c2-actual-citations.md`：可读的逐条实际引用清单。
- `docs/submission/r-c2-evidence-audit.md`：本核对记录。
- `data/knowledge_report.md`：追加了带日期的本轮复核结果，保留历史记录。

## 完整回归

```bash
cd backend
../.venv/Scripts/python.exe -m pytest -q
# 130 passed, 2 warnings in 1.07s
../.venv/Scripts/python.exe -m ruff check app tests
# All checks passed!
cd ..

.venv/Scripts/python.exe -m pytest -q \
  scripts/test_ingest_zhihu.py scripts/test_check_evidence.py scripts/test_smoke_demo.py
# 25 passed in 0.10s
.venv/Scripts/python.exe -m ruff check \
  scripts/ingest_zhihu.py scripts/check_evidence.py scripts/smoke_demo.py eval/audit_citations.py
# All checks passed!
.venv/Scripts/python.exe scripts/check_evidence.py --min-items 0
# OK: 145 items; link checks not run
```

最后一条是结构复核；真实链接检查使用前文带 `--check-links` 的命令，不能把两者混为一次执行。

## 未执行与边界

- 未调用真实在线模型，未消耗知乎采集额度。
- 未对第三方页面做全文人工核验；403／429 明确保留为访问受限。
- 未做前端截图、真实知乎 OAuth 或公网验收。
- 未把 R-C1 的示例夹具导入正式知识库，未把示例计入真实资料统计。
- 新 PR CI 仍需以创建后的实际运行结果为准。
