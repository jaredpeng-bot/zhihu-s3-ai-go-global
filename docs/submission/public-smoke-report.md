# 冒烟实测报告

- 时间：2026-12-06T12:30:08+08:00
- 环境：public
- Base URL：`https://8.218.246.250.sslip.io`
- 结果：**4/4 通过**
- 本报告只记录本次实际请求，不代表手机 4G、Docker 或 HTTPS 已另行验收。

| 检查 | 结果 | 耗时 ms | 实测详情 |
|---|---|---:|---|
| 首页 HTML | PASS | 2016 | HTML page returned (288375 characters) |
| 健康接口 | PASS | 375 | ok=true, db=ok, llm=online, knowledge_items=145 |
| 规划师对话 | PASS | 4531 | mode=online, citations=3, warnings=0 |
| 知识检索 | PASS | 625 | items=3 |
