# 知识库证据覆盖报告

生成时间：2026-12-05T18:32:02+08:00

- 有效条目：**145**
- 来源：{'zhihu_search': 68, 'global_search': 77}
- 等级：{'C': 144, 'B': 1}
- 等级含义：A=官方机构域名；B=达到公开点赞阈值的社区内容；C=已回源但待人工核验。等级不是内容正确性的保证。
- 摘要仅做空白清理与长度截断，不改写事实；原始返回位于被 Git 忽略的 `data/raw/`。

## 市场覆盖

| 市场 | 条数 |
|---|---:|
| DE | 99 |
| US | 46 |
| VN | 0 |
| SA | 0 |
| ID | 0 |

## 品类覆盖

| 品类 | 条数 |
|---|---:|
| pet-leash | 15 |
| fabric-box | 15 |
| silicone-mat | 10 |
| toy-blocks | 24 |
| earbuds | 16 |
| perfume | 27 |
| glass-jar | 9 |
| furniture | 10 |
| phone-case | 10 |
| hand-tools | 9 |

## 市场 × 品类

| 市场 | 品类 | 条数 |
|---|---|---:|
| DE | pet-leash | 9 |
| DE | fabric-box | 10 |
| DE | silicone-mat | 5 |
| DE | toy-blocks | 12 |
| DE | earbuds | 11 |
| DE | perfume | 14 |
| DE | glass-jar | 9 |
| DE | furniture | 10 |
| DE | phone-case | 10 |
| DE | hand-tools | 9 |
| US | pet-leash | 6 |
| US | fabric-box | 5 |
| US | silicone-mat | 5 |
| US | toy-blocks | 12 |
| US | earbuds | 5 |
| US | perfume | 13 |
| US | glass-jar | 0 |
| US | furniture | 0 |
| US | phone-case | 0 |
| US | hand-tools | 0 |
| VN | pet-leash | 0 |
| VN | fabric-box | 0 |
| VN | silicone-mat | 0 |
| VN | toy-blocks | 0 |
| VN | earbuds | 0 |
| VN | perfume | 0 |
| VN | glass-jar | 0 |
| VN | furniture | 0 |
| VN | phone-case | 0 |
| VN | hand-tools | 0 |
| SA | pet-leash | 0 |
| SA | fabric-box | 0 |
| SA | silicone-mat | 0 |
| SA | toy-blocks | 0 |
| SA | earbuds | 0 |
| SA | perfume | 0 |
| SA | glass-jar | 0 |
| SA | furniture | 0 |
| SA | phone-case | 0 |
| SA | hand-tools | 0 |
| ID | pet-leash | 0 |
| ID | fabric-box | 0 |
| ID | silicone-mat | 0 |
| ID | toy-blocks | 0 |
| ID | earbuds | 0 |
| ID | perfume | 0 |
| ID | glass-jar | 0 |
| ID | furniture | 0 |
| ID | phone-case | 0 |
| ID | hand-tools | 0 |

## 缺口与失败

- 无证据组合：US/glass-jar, US/furniture, US/phone-case, US/hand-tools, VN/pet-leash, VN/fabric-box, VN/silicone-mat, VN/toy-blocks, VN/earbuds, VN/perfume, VN/glass-jar, VN/furniture, VN/phone-case, VN/hand-tools, SA/pet-leash, SA/fabric-box, SA/silicone-mat, SA/toy-blocks, SA/earbuds, SA/perfume, SA/glass-jar, SA/furniture, SA/phone-case, SA/hand-tools, ID/pet-leash, ID/fabric-box, ID/silicone-mat, ID/toy-blocks, ID/earbuds, ID/perfume, ID/glass-jar, ID/furniture, ID/phone-case, ID/hand-tools
- 采集中断：rate/quota limit: quota exceeded
- 清理来源类型不匹配：web-0002、web-0014（全网搜索返回知乎 URL）
- 清理坏链接：web-0001 TLS certificate hostname mismatch https://shenzhen01136945.11467.com/news/12058094.asp
- 清理坏链接：web-0004 DNS resolution failed https://chinatinyfinds.com/toy/transporting-wooden-building-blocks-from-china-to-germany-safety-and-documentation
- 清理坏链接：web-0012 HTTP 404 https://www.eurofins.com/textile-leather/articles/mastering-us-cpsia-certification-for-children-s-products-a-compliance-manager-s-guide
- 重放复核清理：HTTP 404 https://www.eurofins.com/toys-hardlines/resources/articles/exploring-food-contact-materials-migration-testing-for-kitchenware
- 重放复核清理：TLS validation failed https://www.accio.com/plp/resin-curing-mat
- 重放复核清理：DNS resolution failed https://cn.cblueasia.com/xingyexinwen/1408.html
- 重放复核清理：TLS certificate hostname mismatch https://shenzhen0669086.11467.com/news/7556575.asp
- 重放复核清理：TLS certificate hostname mismatch https://220500888.b2b.11467.com/product/45463962.asp
- 重放复核清理：TLS certificate hostname mismatch https://95875761.b2b.11467.com/product/10048538.asp
- 重放复核清理：HTTP 404 https://www.jjrlab.com/news/tiny-toys-bus-pass-astm-f963.html
- 历史正式库链接复核（2026-12-05）：145 条，0 个确定坏链接，75 个访问受限或超时警告；403/429/超时不作为坏链接删除。本轮结果见下方 R-C2 复核，不沿用旧警告数。
- 重放跳过 017_zhihu_b2346031a4_a0.json：quota exceeded
- 离线重放新增 118 条；处理统计：{"manifest": 17, "files": 16, "seen": 240, "invalid": 61, "duplicate": 49, "rejected_link": 12, "unmapped": 0, "invalid_manifest": 0, "invalid_cache": 1}

## R-C2 复核（2026-12-06）

- 结构复核：145 条通过；数据与 RAG 索引均为 145 条。
- 本轮真实链接检查：0 个确定坏链，74 个访问受限警告（68 个 HTTP 403、6 个 HTTP 429）；其余 71 条未产生链接警告。
- 原始输出：`eval/evidence-link-check-20261206.txt`；403/429 不代表坏链，也不代表全文已人工核验。
- DE × pet-leash 实际 RAG 返回 9 条，均为 C 级、未人工核验全文，且本轮自动访问均为 HTTP 403。逐条清单：`docs/submission/r-c2-actual-citations.md`。
- 两个零命中请求均返回 `items=[]`；正式库中 `sample=true`、`sample-` ID 和 `example.com` 占位 URL 均为 0。
- 离线 `/api/chat` 对同一查询返回 `citations=[]`，不能声称聊天或前端已展示引用；该链路待 A／B 确认。
