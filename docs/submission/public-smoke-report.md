# 冒烟实测报告

- 时间：2026-12-05T18:36:48+08:00
- 环境：public
- Base URL：`https://8.218.246.250.sslip.io`
- 结果：**3/4 通过**
- 本报告只记录本次实际请求，不代表手机 4G、Docker 或 HTTPS 已另行验收。

| 检查 | 结果 | 耗时 ms | 实测详情 |
|---|---|---:|---|
| 首页 HTML | PASS | 1500 | HTML page returned (269047 characters) |
| 健康接口 | PASS | 875 | ok=true, db=ok, llm=offline, knowledge_items=27 |
| 规划师对话（要求离线） | PASS | 406 | mode=offline, citations=0, warnings=1 |
| 知识检索 | FAIL | 1016 | expected at least one knowledge hit |
