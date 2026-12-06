# 证据覆盖与演示组合（C · 2026-12-06）

数据源：`data/knowledge.json`（当前 `develop` 工作树）。生成方式：`python scripts/check_evidence.py --min-items 0` + 逐字段统计。

## 总量

- 145 条，全部有 `url` 和 `date`，无缺失。
- 等级：C 级 144 条，B 级 1 条（US × pet-leash）。
- 数据内没有“高赞 / 共识”这类无来源表述（`grep` 命中 0）。

## 市场覆盖

| 市场 | 条数 |
|---|---:|
| DE 德国 | 99 |
| US 美国 | 46 |
| VN 越南 / SA 沙特 / ID 印尼 | 0 |

## 品类分布（DE / US）

| 品类 | DE | US |
|---|---:|---:|
| pet-leash | 9 | 6（含 1 条 B 级） |
| fabric-box | 10 | 5 |
| silicone-mat | 5 | 5 |
| toy-blocks | 12 | 12 |
| earbuds | 11 | 5 |
| perfume | 14 | 13 |
| glass-jar | 9 | 0 |
| furniture | 10 | 0 |
| phone-case | 10 | 0 |
| hand-tools | 9 | 0 |

## 演示组合建议

- 首选 **DE × pet-leash**：9 条 C 级证据，组合检索可用；演示时必须标“C 级 / 待核验”，不得包装成专业结论。
- `POST /api/knowledge`（`marketId=DE`, `categoryId=pet-leash`, `query=德国 宠物牵引绳 外贸 出口 避坑`）在公网实测返回 ≥1 条；本地同数据可复现。
- 不推荐在演示中切到 VN / SA / ID：无证据，必须显示空态与“未收录资料”。

## 边界与已知差异

- 145 条不等于全市场覆盖；美国 glass-jar / furniture / phone-case / hand-tools 为空。
- `hand-tools` 出现在知识库里，但后端可选品类 `CATEGORY_IDS` 没有它；演示不要用它，后续要加需 A 改工具白名单与前端品类表。
- 链接检查：本轮 `check_evidence.py` 只做结构校验（`link checks not run`）；此前的 0 坏链 / 75 个访问受限记录来自 C 的上一轮报告，不能当作本轮实时结论。
- C 级摘要不是专业意见；金额、MOQ、交期必须有输入来源或标“待核验”。
