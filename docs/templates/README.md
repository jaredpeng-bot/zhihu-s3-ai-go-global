# 数据表格模板

> 给 C 用：在飞书多维表格 / Excel 里填，不直接改 JSON。

## 文件

| 文件 | 对应 JSON | 目标量（提交版） |
|---|---|---|
| `categories_template.csv` | `backend/app/data/categories.json` | 24 条 |
| `markets_template.csv` | `backend/app/data/markets.json` | 5 国 |
| `terminology_template.csv` | `backend/app/data/terminology.json` | 20 条 |
| `scams_template.csv` | `backend/app/data/scams.json` | 6 类 |

## 填写规则

1. **一行一条**；不要合并单元格。
2. 多值字段用英文分号 `;` 分隔（如 `general;fragile`、`T/T;L/C`）。
3. `markets_template.csv` 按 `id + tariff_hs` 一行：同一个国家多个 HS 就写多行，导入时按 `id` 合并成 `tariff_by_hs`。
4. 布尔值写 `true` / `false`，不要写「是/否」。
5. 金额单位看列名后缀：`_usd` 美元，`_cny` 人民币；比例用小数（`0.027`，不是 `2.7%`）。
6. **每条必须有 `source_url`、`source_date`、`source_grade`**：
   - `A` 官方可查（海关、认证机构、制裁名单）
   - `B` 平台公开页（需复核）
   - `C` 示例/估算（演示用）
7. 没查到来源的数值留空，不要用「约/大概」填一个数；空字段会让规则返回 `pending`。
8. 示例行标 `demo=true`；UI 会显示「示例」角标。

## 导出流程

1. 飞书多维表格 → 导出 CSV（UTF-8）。
2. 放到 `backend/app/data/_incoming/`（已 gitignore，不提交）。
3. A 运行 `scripts/import_data.py`（T005 创建）：校验 + 生成 JSON。
4. 跑 `python -m app.data.validate`；缺来源会直接失败。
5. 把生成的 JSON 提交进仓库。

> Excel 打开中文 CSV 乱码时：用「数据 → 从文本/CSV」并选 UTF-8，不要直接双击。
