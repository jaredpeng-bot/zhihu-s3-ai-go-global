# 07 · GitHub 私有仓库初始化

> 版本 v1.0 · 2026-11-29
> 目标：三个人 + 多模型 AI 在 6 天内用一个私有仓库并行开发，不打架、可追溯、每天有可演示版本。

---

## 1. 前置

- 三个人都有 GitHub 账号。
- 本机有 Git；可选安装 `gh`（GitHub CLI）。
- 仓库名建议：`zhihu-s3-ai-go-global`（私有）。

```bash
git config --global user.name  "你的名字"
git config --global user.email "你的邮箱"
git config --global core.quotepath false   # 中文文件名在 git status 里可读
```

---

## 2. 建仓并推第一版

### 方式 A：有 `gh`

```bash
cd /d/知乎黑客松_出海/04_开发
git init -b main
git add .
git commit -m "chore: 工程文档与协作基建"
gh auth login
gh repo create zhihu-s3-ai-go-global --private --source=. --remote=origin --push
```

### 方式 B：网页建仓

1. 打开 <https://github.com/new>，选 **Private**，名字填 `zhihu-s3-ai-go-global`，不要勾 README。
2. 回到本地：

```bash
cd /d/知乎黑客松_出海/04_开发
git init -b main
git add .
git commit -m "chore: 工程文档与协作基建"
git remote add origin https://github.com/<你的用户名>/zhihu-s3-ai-go-global.git
git push -u origin main
```

> 如果公司/学校网络访问 GitHub 不稳，先在能访问的网络下推一次；或临时用 Gitee 镜像，流程不变。

---

## 3. 拉两个人进来

网页：**Settings → Collaborators → Add people**，输入 B、C 的 GitHub 用户名，权限选 **Write**。

或 `gh`：

```bash
gh api -X PUT repos/<你的用户名>/zhihu-s3-ai-go-global/collaborators/<B的用户名> -f permission=push
gh api -X PUT repos/<你的用户名>/zhihu-s3-ai-go-global/collaborators/<C的用户名> -f permission=push
```

---

## 4. 改 CODEOWNERS（第一次 PR 前必须做）

打开 `.github/CODEOWNERS`，把占位符换成真实用户名：

| 占位符 | 换成 |
|---|---|
| `@REPLACE_ARCH` | 架构负责人（你或我用的账号） |
| `@REPLACE_A` | 你（core/agent） |
| `@REPLACE_B` | B（前端） |
| `@REPLACE_C` | C（数据/内容） |

改完提交：

```bash
git add .github/CODEOWNERS
git commit -m "chore: 配置 CODEOWNERS"
git push
```

> 用户名写错时 GitHub 会忽略该行并提示，不会阻塞合并；但就不会自动请求评审。

---

## 5. 保护 main（骨架建好后开）

网页：**Settings → Branches → Add branch protection rule**

- Branch name pattern：`main`
- 勾选 **Require a pull request before merging**
  - Required approvals：**1**
  - Dismiss stale approvals：开
- 勾选 **Require status checks to pass**
  - 添加：`backend`、`frontend`、`contract`
  - 说明：代码还没落地时这三个 job 会跳过；等 T001/T002 完成后再加，避免空仓库被卡。
- 禁止 force push、禁止删除分支。
- 如果当前 GitHub 套餐不支持私有仓库分支保护：用 **CODEOWNERS + 每日 18:00 冒烟** 兜底，或临时升级 Pro。

---

## 6. Issues / Projects

- **Settings → Features → Issues** 打开。
- **Projects → New project → Board**，列：`Todo / In progress / Review / Done`。
- 新建 Issue 用 `.github/ISSUE_TEMPLATE/task.md`（任务卡）。
- PR 描述里写 `Closes #12`，合并后自动关 Issue。
- `docs/04_TASKS.md` 是计划；Issues 是每天的实时状态。两者用任务 ID（T-xxx）关联。

---

## 7. Actions

- 私有仓库默认开启 Actions；免费额度 2,000 分钟/月，够用。
- 本仓库自带 `.github/workflows/ci.yml`：
  - `backend`：ruff + pytest + 数据校验
  - `frontend`：pnpm + tsc + build
  - `contract`：重生成 `openapi.json` / `schema.d.ts`，有 diff 就失败
- **CI 不需要 LLM Key**。如果以后加在线冒烟测试，在 **Settings → Secrets and variables → Actions** 加 `LLM_API_KEY`，并且不要对来自 fork 的 PR 注入密钥。

---

## 8. 每天怎么用 Git

```bash
# 1. 同步
git switch main
git pull --rebase

# 2. 开短分支（活不过 1 天）
git switch -c feat/a/t101-selection-rules

# 3. 干活，提交
git add -A
git commit -m "feat(T101): 实现 R01-R05 选品规则"
git push -u origin HEAD

# 4. 网页开 PR：标题带任务 ID，描述用模板，指定跨模型评审
# 5. 评审通过 + CI 绿 → Squash merge
# 6. 回 main 同步
git switch main
git pull --rebase
git branch -d feat/a/t101-selection-rules
```

**规则：**

- 一个任务一个 PR；一个 PR 最多 3 个文件。
- 每天 18:00 前合回 `main`，跑冒烟，打 tag `demo-green-YYYYMMDD`。
- 12/4 18:00 打 `submission-v1`，之后只修阻断。

---

## 9. 多开 AI 时用 worktree

同一个人开两个 AI 窗口改两个任务时，不要共用一个工作目录：

```bash
git worktree add ../wt-a-t101 -b feat/a/t101
git worktree add ../wt-a-t102 -b feat/a/t102
```

每个窗口进自己的目录；任务完成、分支合并后：

```bash
git worktree remove ../wt-a-t101
```

---

## 10. 数据怎么协作（C 不写代码）

1. 打开 `docs/templates/categories_template.csv`，导入飞书多维表格或 Excel。
2. C 按列填写；**每一行必须有 `source_url`、`source_date`、`source_grade`**。
3. 导出 CSV，放到 `backend/app/data/_incoming/`（已在 `.gitignore`，不会提交）。
4. A 运行 `scripts/import_data.py`（T005 创建）：校验 + 生成 `backend/app/data/categories.json`。
5. CI 再跑一次 `python -m app.data.validate`；缺来源直接失败。

**不要**让 C 手改 JSON；**不要**把 `_incoming` 提交进仓库。

---

## 11. 常见问题

| 问题 | 处理 |
|---|---|
| `git push` 被拒 | `git pull --rebase` 再 push；不要 force push main |
| 中文文件名显示乱码 | `git config --global core.quotepath false` |
| 视频/大文件进不了仓库 | 不要提交视频；上传飞书/网盘，把链接写进 `05_SUBMISSION.md` |
| AI 改错目录 | `git restore <file>`；不要用 `git reset --hard` 清掉别人工作 |
| CI 因契约 diff 失败 | 本地跑 `python scripts/export_openapi.py` + `npx openapi-typescript@7 ...`，一起提交；契约改动需架构批准 |
| 私有仓库分支保护不可用 | CODEOWNERS + 每日冒烟兜底；或升级套餐 |
| 密钥误提交 | 立刻在平台撤销 Key；清理历史（`git filter-repo`）并通知全员 |

---

## 12. 一次性检查清单

- [ ] 私有仓库已建，`main` 已推送
- [ ] B、C 已受邀（Write）
- [ ] `CODEOWNERS` 占位符已替换
- [ ] Issues 已开，Projects 看板已建
- [ ] Actions 第一次跑通（或确认空仓库跳过）
- [ ] `main` 保护规则已配（骨架完成后）
- [ ] 三人本地都能 `git clone` + `scripts/check.ps1`
- [ ] 没有 `.env`、Key、视频进入仓库

---

## 变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2026-11-29 | 首版：建仓、邀请、CODEOWNERS、分支保护、Issues、Actions、worktree、数据协作、排障 |
