# 证据库复现说明

## 文件

- `knowledge.json`：供后端加载的正式证据，只保留真实返回中字段完整的记录。
- `knowledge_report.md`：当前条数、来源、等级、市场/品类覆盖和失败缺口。
- `raw/`：CLI 原始返回、清单、本地审计与临时测试文件；已被 Git 忽略，不上传。
- `schema.sql`：SQLite schema；`app.db` 等运行数据不进 Git。

## 采集

使用已安装并完成认证的官方 `zhihu-cli`。不要把 Access Secret 写进命令、脚本或仓库。

```bash
# 只查看 60 个计划查询，不调用接口
python scripts/ingest_zhihu.py --dry-run --limit 120

# 正式采集：目标 120，少于 100 返回失败
python scripts/ingest_zhihu.py \
  --cli "C:\Users\19844\AppData\Local\ZhihuCLI\current\zhihu-cli.exe" \
  --limit 120 \
  --min-items 100
```

自定义单条查询必须显式提供市场与品类，输出到 `raw/` 做冒烟，不直接覆盖正式库：

```bash
python scripts/ingest_zhihu.py \
  --cli "C:\Users\19844\AppData\Local\ZhihuCLI\current\zhihu-cli.exe" \
  --query "第一次做外贸 怎么开始" \
  --source zhihu \
  --market-id DE \
  --category-id pet-leash \
  --limit 3 \
  --min-items 0 \
  --output data/raw/smoke/knowledge.json \
  --report data/raw/smoke/report.md \
  --raw-dir data/raw/smoke
```

采集器按 0.4 秒间隔顺序调用，普通失败最多重试 2 次；额度或频率限制会停止。恢复额度后可重跑，现有正式记录会加载并按 URL 去重。每次重跑后仍必须执行真实链接检查，因为搜索可能再次返回已失效页面。

## 校验

结构检查：

```bash
python scripts/check_evidence.py --input data/knowledge.json --min-items 27
```

最终发布门槛：

```bash
python scripts/check_evidence.py \
  --input data/knowledge.json \
  --min-items 100 \
  --min-per-market 1 \
  --min-per-category 5 \
  --require-all-pairs \
  --check-links
```

404、410、DNS 和 TLS 错误是失败；403、429、超时和服务端错误是访问警告。警告不等于全文已人工核验，C 级记录不得写成官方结论。

## 单元测试

```bash
python -m unittest \
  scripts/test_ingest_zhihu.py \
  scripts/test_check_evidence.py \
  scripts/test_smoke_demo.py \
  -q
```

所有测试使用模拟网络响应，不消耗知乎额度。当前实测数量为 22 项；新增测试后以实际命令输出为准。
