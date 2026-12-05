# 评测与验证记录

日期：2026-12-05  
分支：`feat/sherlock-data`  
基线提交：`667c89c`  
本地 Python：3.12.16

## 结论

当前**未达到提交放行条件**。新增脚本测试和规范检查通过；后端既有测试在隔离空知识库下通过；真实本地冒烟为 3/4。A 的 20 条评测、公网 HTTPS、手机 4G 和 Docker 验收均未完成。

## 已实际执行

| 检查 | 实测结果 | 说明 |
|---|---|---|
| 新增单元测试 | **22/22 通过** | 采集 5 项、证据校验 12 项、冒烟 5 项 |
| 新增脚本 Ruff | **通过** | 覆盖本次 6 个脚本文件 |
| 后端既有 Ruff | **通过** | `app tests`，与现有 CI 命令一致 |
| 后端默认数据目录 pytest | **4/5 通过** | `test_empty_knowledge_returns_empty` 因真实知识库已有数据而失败 |
| 后端隔离数据目录 pytest | **5/5 通过** | 使用被 Git 忽略的空知识库 fixture 与真实 schema；有 2 条依赖弃用警告 |
| 证据结构校验 | **27 条通过** | 使用 `--min-items 27`，不冒充 100 条目标通过 |
| 真实链接检查 | **30 条中清理 3 条坏链接** | 1 条 404、1 条 DNS、1 条 TLS；另有 16 条 403、1 条超时 |
| 本地真实冒烟 | **3/4 通过** | 首页、健康、离线规划师通过；过滤知识检索失败 |

真实链接检查后保留的 27 条中，10 条在该次请求中无警告，16 条返回 403，1 条超时。403/超时只表示访问受限或不稳定，不表示全文已人工核验。

## 本地冒烟复现

实际环境：`http://127.0.0.1:8765`，`AGENT_MODE=offline`，临时服务器已在测试结束后停止。

```bash
python scripts/smoke_demo.py \
  --base-url http://127.0.0.1:8765 \
  --environment local \
  --expect-offline \
  --output docs/submission/smoke-report.md
```

结果见 `smoke-report.md`。失败请求：

```json
{
  "query": "德国 宠物牵引绳 外贸 出口 避坑",
  "marketId": "DE",
  "categoryId": "pet-leash",
  "top_k": 3
}
```

知识库已加载 27 条，其中该市场和品类有 2 条；不加过滤时能返回 3 条，加过滤后返回空。诊断显示候选集只有 2 条，但评分仍使用全局文档频率，例如「外贸」全局 DF=27，导致该词在过滤候选集中的 IDF 为负。该问题交给检索负责人 B 修复，本次不改其实现。

## 证据命令

日常结构检查：

```bash
python scripts/check_evidence.py --input data/knowledge.json --min-items 27
```

最终提交门槛（数据补齐后执行）：

```bash
python scripts/check_evidence.py \
  --input data/knowledge.json \
  --min-items 100 \
  --min-per-market 1 \
  --min-per-category 5 \
  --require-all-pairs \
  --check-links
```

最后一个命令在 100 条、五市场、全组合覆盖和真实链接全部满足前必须保持失败，不得降低门槛冒充通过。

## 未执行与阻塞

- **A 的 20 条端到端评测：未执行。** 仓库没有 `eval/cases.yaml`，没有用例内容、请求和断言，不能编造 20 条结果。
- **GitHub Actions：未执行。** 当前改动尚未推送或开 PR；CI 增补需求见 `ci-request.md`。
- **Docker build：未执行。** 本机 `docker` 命令不存在。
- **公网 HTTPS / 手机 4G：未执行。** 当前无 CloudBase 或云主机账号和公网地址。
- **在线模型评测：未执行。** 本次只验证离线规则模式，没有调用真实 LLM。
