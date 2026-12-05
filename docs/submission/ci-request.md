# 给 A 的 CI 增补请求（历史记录）

> 2026-12-06 更新：本请求中的 CI 增补已落地，PR #4 的 backend、contract、container、detect 均已实际通过。本文保留下方决策过程；当前测试数、证据数量和发布状态以 `eval-report.md` 为准。

`.github/` 由 A 负责，本文件不是对 CI 的直接修改。以下为提出请求时的旧状态，不再代表当前阻塞。

## 1. 保留现有后端检查，但先修测试隔离

现有 `backend` job 已有 Ruff、pytest 和基础证据检查。请先处理 `test_empty_knowledge_returns_empty` 对正式空库的依赖，详见 `integration-handoff.md`。不能通过清空正式知识库让测试变绿。

本地已实测：

- `python -m ruff check app tests`：通过。
- 使用独立空知识库 fixture 后 `python -m pytest -q`：5/5 通过。
- 直接使用正式数据目录：4/5，通过数不能写成 5/5。

## 2. 增加 C 的脚本单元测试

在 `backend` job 的 `Test` 后增加：

```yaml
      - name: Data and deployment script unit tests
        run: >-
          python -m unittest
          scripts/test_ingest_zhihu.py
          scripts/test_check_evidence.py
          scripts/test_smoke_demo.py
          -q

      - name: Data and deployment script lint
        run: >-
          python -m ruff check
          scripts/ingest_zhihu.py
          scripts/check_evidence.py
          scripts/smoke_demo.py
          scripts/test_ingest_zhihu.py
          scripts/test_check_evidence.py
          scripts/test_smoke_demo.py
```

上述两条已于本地 Python 3.12.16 实际通过；CI 使用项目现有的 Python 3.11，仍需 Actions 验证。

## 3. 区分 PR 结构门和发布数据门

PR 可继续运行不依赖公网的结构检查：

```yaml
      - name: Knowledge evidence structure
        run: python scripts/check_evidence.py --min-items 0
```

最终数据补齐后，发布前手动执行完整门槛，不建议在普通 PR 中访问 100 个外站：

```bash
python scripts/check_evidence.py \
  --input data/knowledge.json \
  --min-items 100 \
  --min-per-market 1 \
  --min-per-category 5 \
  --require-all-pairs \
  --check-links
```

403、429 和超时会作为警告显示；404、410、DNS/TLS 错误会失败。当前只有 27 条，发布门必须保持未通过。

## 4. 增加 Docker build

在独立 job 或后端测试后增加：

```yaml
  container:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Build deployment image
        run: docker build -f deploy/Dockerfile -t zhihu-s3-ai-go-global:ci .
```

这只能证明镜像可构建。容器健康、重启持久化、公网 HTTPS 和手机 4G 仍需单独验收。

## 5. 前端检查不要套旧 React 命令

当前前端是单个 `prototype/index_v5.html`，没有独立前端 JS 文件。不要直接写 `node --check prototype/index_v5.html`，它不是合法 JavaScript 输入。若需要检查内联脚本，请 B 提供与当前单文件结构匹配的抽取/检查方式，再由 A 加入 CI。

## 6. 密钥与外部服务

- CI 不调用真实 LLM，不运行真实 OAuth，不打印 Secret。
- 不为冒烟脚本配置任何密钥；离线模式即可。
- 真实公网冒烟只在部署后显式运行，报告写实际 URL、时间和失败原因。
