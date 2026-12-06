# R-C1 兼容性夹具与旧客户端回写风险

日期：2026-12-06  
分支：`feat/c-r1-compat-fixtures`  
基线：`origin/develop@9470ce1`

## 本轮边界

本轮只准备脱敏夹具和持久化风险回归，不宣称完整 R-C1 完成：

- R-A1 尚未冻结产品／关系／草稿的最终路径、迁移标记及旧客户端写入策略。
- B 尚未提供最终迁移输入／输出样例；本轮不实现或验证前端幂等迁移。
- PR #6 尚未集成到 `develop`，本轮没有复制其 OAuth 绑定／取消／载入测试。
- 不改契约、Agent、前端和项目保存实现，不部署、不合并。

夹具里的 `uiV2.products`、`uiV2.productSuppliers`、`uiV2.productCustomers` 与 `quoteDrafts`、`orders` 路径已按 R-A1 契约 2.3.0 对齐（2026-12-06 A 冻结）；文件顶层标记为 `FIXTURE_FOR_CONTRACT_2_3_0`。所有 ID、名称和消息均为虚构脱敏示例，不含真实客户、供应商或业务数值。

## 文件

- `backend/tests/fixtures/project_state_compatibility.json`：旧档、混合档和新字段草案夹具。
- `backend/tests/test_project_compatibility.py`：保存／恢复、409 保护和旧客户端回写反例。
- `docs/submission/r-c1-compatibility-fixtures.md`：本说明。

## 覆盖场景

| 场景 | 当前验证 |
| --- | --- |
| 旧档缺少 `workspace` | 创建和跨浏览器恢复后保持原样；不补 `workspace`、预算、市场或确认事实 |
| 新旧混合档 | 现有 `uiV2` 产品链、未关联订单及无 `mode` 的旧消息原样恢复 |
| 产品链草案 | 两个产品不串 ID；供应关系、客户关系、报价草稿、订单、对象线程和离线模式元数据跨两次浏览器恢复保持一致 |
| 未关联与孤立数据 | 未关联订单的 `productId=null`、孤立供应关系原样保留；仅证明透明持久化，不代表 UI 处理策略已完成 |
| 旧客户端使用过期 `base_version` | 返回 409，`detail.latest` 和新浏览器恢复均保留完整新状态 |
| 旧客户端使用最新 `base_version` | 预期失败：当前整份替换 `state_json`，会静默删除新字段 |

## 实际结果

在项目虚拟环境中执行：

```bash
cd backend
../.venv/Scripts/python.exe -m pytest -q tests/test_project_compatibility.py
# 4 passed, 1 xfailed, 2 warnings in 0.73s

../.venv/Scripts/python.exe -m ruff check tests/test_project_compatibility.py
# All checks passed!

../.venv/Scripts/python.exe -m pytest -q
# 134 passed, 1 xfailed, 2 warnings in 1.51s

../.venv/Scripts/python.exe -m ruff check app tests
# All checks passed!
```

两个 warning 来自已安装的 FastAPI／Starlette 依赖弃用提示，不是测试失败。

`test_latest_legacy_client_must_not_silently_drop_new_fields` 使用 `strict=True` 的 `xfail` 记录真实风险。**1 xfailed 不是通过项，也不是已修复声明。** 后续若实现保护，该用例出现 XPASS 时会令测试失败，提醒移除标记并把保护纳入普通回归。

## 已确认风险

`backend/app/api/projects.py::save_project` 在版本号匹配时直接写入整个 `payload.state`。乐观锁可以挡住过期版本号，但不能识别“最新版本号 + 旧状态结构”的客户端。因此，仅让旧页面先读取最新版本号，再提交其旧快照，仍可能覆盖产品、关系、草稿、线程和模式元数据。

本轮没有擅自做字段级 deep merge：数组合并、删除语义、关系去重和迁移标记均需要 A 冻结规则，盲目合并可能阻止合法删除或制造重复关系。

## 后续交接

1. A：冻结字段路径、客户端兼容／拒绝策略、删除与数组合并语义，给出合法／拒绝 JSON。
2. B：提供真实迁移前后样例、幂等迁移实现及旧页面回写样本；验证重复迁移不增殖、切产品使在途请求失效。
3. C：在集成后的 `develop` 上把最终样例替换草案路径，补绑定／取消／载入与迁移重复执行验收；保护实现后将 `xfail` 转为普通通过用例。
4. 三方：另测跨浏览器同一产品链、409 本地稿保留、未关联记录可见和孤立关系处理；不以透明 JSON 保存代替业务验收。

本轮结果仅来自本地测试，未触发或引用新 PR CI，未做公网或真实知乎 OAuth 验收。
