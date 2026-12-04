# prototype

- `index_v5.html`：**唯一前端基线**（桌面 v4 / Fusion Demo v4.0，2026-12-03）。B 只改这一份。
- `index_20261129_legacy.html`：11/29 七屏旧版，仅作历史参考，不要再基于它开发。

## 本地打开

不要用 `file://` 直接调 API（Origin 为 null，容易触发 CORS 问题）。用后端：

```bash
cd ..
uvicorn app.main:app --reload --app-dir backend --port 8000
# 打开 http://localhost:8000/
```

## 约束

- 单文件 HTML；不要拆 React/Vite。
- 数字由前端现有规则计算；模型只做叙述与提议。
- 不可用时回退离线模板，标「离线规则」。
- 名词高亮/抽屉的 `WIKI_DB` 与 `GLOSSARY_TERMS5` 保持同步。
