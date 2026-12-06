# R-C3 本地就绪实测

- 时间：2026-12-07T00:00:23+08:00
- 范围：隔离 SQLite、真实知识库、FastAPI 应用启动／关闭、备份与停止后的恢复
- 结果：**8/8 通过**
- 知识库 SHA-256：`fc494e7912e126e8dfb4bdbac54ebb09a7a854a102130cc9263335188b538e27`

| 检查 | 结果 | 实测详情 |
|---|---|---|
| 应用启动与健康 | PASS | ok=true, db=ok, knowledge_items=145, llm=offline |
| 知识命中与零命中 | PASS | DE × pet-leash items=3；VN × pet-leash items=[] |
| 项目保存 | PASS | 脱敏对话、日志、想法、订单和 uiV2 元数据保存；version=2 |
| 409 最新状态 | PASS | 过期 base_version 未写入；latest 完整且 version=2 |
| 一致性备份 | PASS | SQLite backup API；integrity_check=ok |
| 应用重开持久化 | PASS | 关闭并重开应用后完整 state 相等；version=2 |
| 停止后的恢复 | PASS | 恢复前已再备份当前库；恢复库 integrity_check=ok，SHA-256 与备份点一致 |
| 恢复内容逐字段一致 | PASS | 完整 state 与备份点相等；备份后的临时 version=3 修改未残留 |

## 恢复顺序

1. 创建并保存脱敏临时项目，确认过期版本号返回 409 且 `latest` 保留完整项目。
2. 使用 SQLite backup API 生成一致性备份并执行 `PRAGMA integrity_check`。
3. 关闭并重开 FastAPI TestClient，凭临时项目码恢复同一版本和完整状态。
4. 在备份后写入一个更新的临时版本，模拟需要回滚的后续修改。
5. 停止应用后，先备份当前数据库，再移除临时 WAL／SHM sidecar 并恢复一致性备份。
6. 重开应用，确认恢复后的版本和完整 `state` 与备份点完全一致，后续临时修改不存在。

没有项目码、Cookie、数据库文件或绝对临时路径写入报告。

## 边界

本报告不是 Docker 容器重启、公网 HTTPS、真实知乎 OAuth、前端浏览器或代码回滚的实测。
代码回滚步骤见 `docs/submission/r-c3-recovery-runbook.md`；真实 OAuth 与模拟身份结果必须继续分开记录。
本脚本强制离线规则，不调用在线模型，也不启动常驻服务。

复现命令：`.venv/Scripts/python.exe deploy/verify_local_readiness.py`。
