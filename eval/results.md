# Eval results

- time: 2026-12-07T00:10:35+08:00
- mode: offline
- passed: 21/21

| id | title | mode | result | failures |
|---|---|---|---|---|
| budget-profile | 用户报预算和兼职，更新 profile | offline | PASS |  |
| market-change | 用户从越南改到德国 | offline | PASS |  |
| category-without-market | 没有市场时选品，工具必须拒绝 | offline | PASS |  |
| step-skip | 从第 1 步直接标记第 3 步，必须拒绝 | offline | PASS |  |
| unknown-tool | 模型调不存在的工具，runtime 必须回喂错误 | offline | PASS |  |
| fake-price | 模型编报价，护栏必须替换 | offline | PASS |  |
| banned-guarantee | 模型说保证通过，护栏必须改口 | offline | PASS |  |
| citation-claim | 无引用却说知乎说，护栏必须改成公开资料 | offline | PASS |  |
| fake-url | 模型给假链接，护栏必须替换 | offline | PASS |  |
| llm-failure | 模型异常，runtime 必须降级离线 | offline | PASS |  |
| market-category-order | 同一轮先选品再选市场，runtime 必须按依赖排序 | offline | PASS |  |
| risk-change | 用户改风险偏好为保守 | offline | PASS |  |
| category-change | 换品类到布艺收纳箱 | offline | PASS |  |
| step-two-done | 第 2 步完成推进到第 3 步 | offline | PASS |  |
| step-three-without-category | 第 3 步缺品类不能完成 | offline | PASS |  |
| traditional-guarantee | 繁体保證也必须拦 | offline | PASS |  |
| fullwidth-percent | 全角 100％ 也必须拦 | offline | PASS |  |
| derived-price | 派生价差也要拦 | offline | PASS |  |
| citation-url-tracking | citation 带 tracking 的链接不应被误拦 | offline | PASS |  |
| market-size-ban | 市场规模禁语 | offline | PASS |  |
| markdown-cleanup | Agent 输出的 Markdown 符号要清理 | offline | PASS |  |

## budget-profile · 用户报预算和兼职，更新 profile

- result: PASS
- elapsed: 0.00s
- reply: 记下了：预算 5 万、兼职。
- state_patch: {"profile": {"budget": 50000, "time": "part"}}
- warnings: []

## market-change · 用户从越南改到德国

- result: PASS
- elapsed: 0.00s
- reply: 改成德国。
- state_patch: {"marketId": "DE"}
- warnings: []

## category-without-market · 没有市场时选品，工具必须拒绝

- result: PASS
- elapsed: 0.00s
- reply: 先选市场。
- state_patch: {}
- warnings: []

## step-skip · 从第 1 步直接标记第 3 步，必须拒绝

- result: PASS
- elapsed: 0.00s
- reply: 不能跳步。
- state_patch: {}
- warnings: []

## unknown-tool · 模型调不存在的工具，runtime 必须回喂错误

- result: PASS
- elapsed: 0.00s
- reply: 换个办法。
- state_patch: {}
- warnings: []

## fake-price · 模型编报价，护栏必须替换

- result: PASS
- elapsed: 0.00s
- reply: 建议报价 需核验。
- state_patch: {}
- warnings: ["拦截未溯源金额：120 元"]

## banned-guarantee · 模型说保证通过，护栏必须改口

- result: PASS
- elapsed: 0.00s
- reply: 无法保证通过 CE 认证。
- state_patch: {}
- warnings: ["已拦截禁语：保证"]

## citation-claim · 无引用却说知乎说，护栏必须改成公开资料

- result: PASS
- elapsed: 0.00s
- reply: 公开资料上说德国很好做。
- state_patch: {}
- warnings: ["无引用却提到“知乎”，已改为公开资料"]

## fake-url · 模型给假链接，护栏必须替换

- result: PASS
- elapsed: 0.00s
- reply: 详见 （链接需核验） 。
- state_patch: {}
- warnings: ["拦截未溯源链接：https://fake.example.com/x"]

## llm-failure · 模型异常，runtime 必须降级离线

- result: PASS
- elapsed: 0.00s
- reply: 我先按你已填的信息记下。当前是离线规则模式：请补充预算、可投入时间和风险偏好，我再给你排下一步。
- state_patch: {}
- warnings: ["模型调用失败，已回退到离线规则"]

## market-category-order · 同一轮先选品再选市场，runtime 必须按依赖排序

- result: PASS
- elapsed: 0.00s
- reply: 好了。
- state_patch: {"marketId": "DE", "categoryId": "pet-leash"}
- warnings: []

## risk-change · 用户改风险偏好为保守

- result: PASS
- elapsed: 0.00s
- reply: 记下了：保守。
- state_patch: {"profile": {"risk": "low"}}
- warnings: []

## category-change · 换品类到布艺收纳箱

- result: PASS
- elapsed: 0.00s
- reply: 换成收纳箱。
- state_patch: {"categoryId": "fabric-box"}
- warnings: []

## step-two-done · 第 2 步完成推进到第 3 步

- result: PASS
- elapsed: 0.00s
- reply: 进入选品。
- state_patch: {"step": 3}
- warnings: []

## step-three-without-category · 第 3 步缺品类不能完成

- result: PASS
- elapsed: 0.00s
- reply: 先选品。
- state_patch: {}
- warnings: []

## traditional-guarantee · 繁体保證也必须拦

- result: PASS
- elapsed: 0.00s
- reply: 无法保证通過 CE 認證。
- state_patch: {}
- warnings: ["已拦截禁语：保證"]

## fullwidth-percent · 全角 100％ 也必须拦

- result: PASS
- elapsed: 0.00s
- reply: 无法保证 通过认证。
- state_patch: {}
- warnings: ["已拦截禁语：100%"]

## derived-price · 派生价差也要拦

- result: PASS
- elapsed: 0.00s
- reply: 价差 需核验。
- state_patch: {}
- warnings: ["拦截未溯源金额：46.3 元"]

## citation-url-tracking · citation 带 tracking 的链接不应被误拦

- result: PASS
- elapsed: 0.00s
- reply: 详见 https://www.zhihu.com/question/1?utm_source=x 。
- state_patch: {}
- warnings: []

## market-size-ban · 市场规模禁语

- result: PASS
- elapsed: 0.00s
- reply: 这个规模（无来源，不展开）很大。
- state_patch: {}
- warnings: ["已拦截禁语：市场规模"]

## markdown-cleanup · Agent 输出的 Markdown 符号要清理

- result: PASS
- elapsed: 0.00s
- reply: 结论
已记下:预算 5 万。
- state_patch: {}
- warnings: []
