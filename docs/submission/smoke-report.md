# 冒烟实测报告

- 时间：2026-12-06T01:12:54+08:00
- 环境：local
- Base URL：`http://127.0.0.1:8765`
- 结果：**4/4 通过**
- 本报告只记录本次实际请求，不代表手机 4G、Docker 或 HTTPS 已另行验收。

| 检查 | 结果 | 耗时 ms | 实测详情 |
|---|---|---:|---|
| 首页 HTML | PASS | 16 | HTML page returned (288375 characters) |
| 健康接口 | PASS | 16 | ok=true, db=ok, llm=offline, knowledge_items=145 |
| 规划师对话（要求离线） | PASS | 0 | mode=offline, citations=0, warnings=1 |
| 知识检索 | PASS | 15 | items=3 |
