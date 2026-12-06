"""tools_selection.py · 工具层第 2 讲：市场、选品、步骤完成

=====================================================================
一、第 2 讲在整条开发的哪里
=====================================================================
第 1 讲写完了 update_profile：把用户的话变成合法的 profile 补丁。
第 2 讲加三个“选择类”工具：

    update_profile    → 改 profile（第 1 讲，已完成）
    select_market     → 改 marketId（本讲）
    select_category   → 改 categoryId（本讲）
    mark_step_done    → 推进 step（本讲）

它们仍然在同一个位置：

    /api/chat → runtime → tools（本文件） → ToolResult → runtime → 前端

本文件不做：调 LLM、写数据库、算市场匹配度。市场匹配是前端的规则引擎
（evalMarket / evalCategory）算的，工具只记录“用户选了哪个”。

=====================================================================
二、三类约束，三个位置（第 2 讲的核心）
=====================================================================
不要把“setter / commit”理解成“setter 什么都不管”。正确分法是：

  1. 数据不变量：状态本身不能非法
     例：categoryId != null ⇒ marketId != null
     放哪：setter。select_category 检查 state.marketId。

  2. 流程完整性：这一步能不能算完成、下一步是几
     例：第 2 步完成要求市场已选；只能标记当前步骤
     放哪：commit。mark_step_done 检查 step == current + 前置条件。

  3. 上游变更的级联失效
     例：改市场后，品类要重算、供应商/报价要标脏
     放哪：runtime / 前端合并。setter 只返回新值，不负责清下游。

为什么级联不放在 setter？
  setter 只回答“这个值合法吗”，它不知道下游有哪些字段；
  把级联塞进 setter，会让工具依赖整个状态图，难测也难改。

为什么顺序不靠模型自觉？
  “①→②→③ 不可跳”是产品硬规则。runtime 会把同轮的 tool_calls
  按依赖排序（update_profile → select_market → select_category →
  mark_step_done），不把顺序交给模型碰运气。

为什么回头改市场可以？
  顺序不可跳 ≠ 不能回头。回头时把下游标脏、重算，不删数据。
  改市场 → 品类用新市场重新评估；供应商/报价失效。
  这就是 ProjectState.pending 和前端 invalidateFacts() 的用途。

=====================================================================
三、数据从哪来
=====================================================================
MARKET_IDS / CATEGORY_IDS 抄自 prototype/index_v5.html 的 MARKETS / CATEGORIES。
它们是“当前前端的真实取值”，不是编的。

⚠️ 这是临时单一来源：等 C 把知识库/市场数据整理成 data/*.json，
这三个常量应该改成从数据文件加载，避免前后端两套 id。
本讲先用常量，保证工具可单测、可离线。

=====================================================================
四、怎么用这个文件
=====================================================================
  1. select_market / select_category 已写好，当示范读。
  2. mark_step_done 是 commit 点：注释里有完整代码 + 逐行解释。
  3. 跑：
       cd D:\\知乎黑客松_出海\\04_开发\\backend
       python -m pytest tests/test_tools_selection.py -q
     应该是 23 passed。
  4. 下一讲：runtime.py，把这些工具接进模型循环。
"""

from __future__ import annotations

from typing import Any

# PROFILE_ENUMS：mark_step_done 复用第 1 讲的枚举表，避免两处维护。
from .tools import PROFILE_ENUMS, ToolResult

# =====================================================================
# 第 1 节 · 当前前端的真实取值（临时单一来源）
# =====================================================================
# 市场：DE 德国 / US 美国 / VN 越南 / SA 沙特 / ID 印尼
MARKET_IDS = {"DE", "US", "VN", "SA", "ID"}

# 品类：9 个。注意其中一些会被前端规则排除（如 earbuds、furniture），
# 但“能选”和“推荐”是两回事：工具只校验 id 存在，排雷是前端规则的事。
CATEGORY_IDS = {
    "pet-leash",
    "fabric-box",
    "silicone-mat",
    "phone-case",
    "earbuds",
    "glass-jar",
    "perfume",
    "toy-blocks",
    "furniture",
}

# 步骤范围。V3 起 step 只表示新手起步的 4 个业务阶段：
# 1 确认约束 → 2 选择市场 → 3 选择品类 → 4 起步方案。
# 订单/单据/物流阶段是独立实体，不复用这个 step（见 docs/02_CONTRACTS.md 第 3 节）。
STEP_MIN = 1
STEP_MAX = 4


# =====================================================================
# 第 2 节 · select_market（示范：已写好，读懂即可）
# =====================================================================
# 【输入】模型给的参数：{"marketId": "DE"}
# 【输出】ToolResult(ok=True, patch={"marketId": "DE"})
#
# 【逐行说明】
# 1. args.get("marketId")
#      用 get 不用 args["marketId"]：缺字段时返回 None，不会抛 KeyError。
# 2. isinstance(market_id, str)
#      排除数字、布尔、None。bool 不是 str，所以 True 会在这里被拒。
# 3. not market_id.strip()
#      排除空字符串和只有空格的字符串。
# 4. market_id.strip().upper()
#      先清洗再校验：模型可能给 "de " 或 "de"，统一成 "DE" 再查表。
#      这叫“在边界做规范化”，比在业务里到处兼容小写更干净。
# 5. market_id not in MARKET_IDS
#      白名单校验。不在名单里就返回错误，不写进 patch。
# 6. patch={"marketId": market_id}
#      注意这里是顶层字段，不是 {"profile": {...}}。
#      ProjectState 的形状是 { profile, marketId, categoryId, step, ... }，
#      市场是顶层字段。
#
# 【为什么 state 参数没用？】
# setter 不需要知道当前状态，它只回答“这个值合法吗”。
# 参数留着是为了第 3 讲所有工具签名统一成 (args, state)，方便 runtime 分发。
def select_market(
    args: dict[str, Any],
    state: dict[str, Any] | None = None,
) -> ToolResult:
    """记录用户明确选定的目标市场。"""
    market_id = args.get("marketId")

    if not isinstance(market_id, str) or not market_id.strip():
        return ToolResult(ok=False, error="marketId 必须是非空字符串")

    market_id = market_id.strip().upper()
    if market_id not in MARKET_IDS:
        return ToolResult(ok=False, error=f"marketId 必须是 {sorted(MARKET_IDS)} 之一")

    return ToolResult(ok=True, patch={"marketId": market_id})


# =====================================================================
# 第 3 节 · select_category（硬不变量：没有市场不能有品类）
# =====================================================================
# 【规则】
#   1. 硬不变量：state.marketId 必须在 MARKET_IDS 里；没有市场不能有品类。
#   2. categoryId 必须是非空字符串。
#   3. 先 strip().lower()：品类 id 是小写 slug，模型可能给 "Pet-Leash"。
#   4. 必须在 CATEGORY_IDS 里。
#   5. 成功返回 patch={"categoryId": "pet-leash"}。
#
# 【完整代码】---------------------------------------------------------
#
#     state = state or {}
#
#     market_id = state.get("marketId")
#     if not isinstance(market_id, str) or market_id not in MARKET_IDS:
#         return ToolResult(ok=False, error="还没选市场，不能选品")
#
#     category_id = args.get("categoryId")
#     if not isinstance(category_id, str) or not category_id.strip():
#         return ToolResult(ok=False, error="categoryId 必须是非空字符串")
#
#     category_id = category_id.strip().lower()
#     if category_id not in CATEGORY_IDS:
#         return ToolResult(
#             ok=False,
#             error=f"categoryId 必须是 {sorted(CATEGORY_IDS)} 之一",
#         )
#
#     return ToolResult(ok=True, patch={"categoryId": category_id})
#
# 【为什么这里要检查“先选市场”？】
# 产品硬规则：没有市场就没有认证/关税条件，categoryId 不能脱离
# marketId 存在。这是数据不变量，不是流程偏好，所以放在 setter。
#
# 回头改市场仍然允许：runtime/前端会把品类和下游标脏，不在这里删数据。
# 如果模型同一轮同时调 select_market 和 select_category，runtime 会按
# 依赖顺序先执行 select_market，所以这里的检查不会误伤。
def select_category(
    args: dict[str, Any],
    state: dict[str, Any] | None = None,
) -> ToolResult:
    """记录用户明确选定的品类；没有市场时拒绝。"""
    state = state or {}

    market_id = state.get("marketId")
    if not isinstance(market_id, str) or market_id not in MARKET_IDS:
        return ToolResult(ok=False, error="还没选市场，不能选品")

    category_id = args.get("categoryId")
    if not isinstance(category_id, str) or not category_id.strip():
        return ToolResult(ok=False, error="categoryId 必须是非空字符串")

    category_id = category_id.strip().lower()
    if category_id not in CATEGORY_IDS:
        return ToolResult(
            ok=False,
            error=f"categoryId 必须是 {sorted(CATEGORY_IDS)} 之一",
        )

    return ToolResult(ok=True, patch={"categoryId": category_id})


# =====================================================================
# 第 4 节 · mark_step_done（commit 点：顺序和前置条件都在这里）
# =====================================================================
# 【它和 setter 的区别】
# setter 只记录值；mark_step_done 决定“这一步能不能算完成、下一步是哪一步”。
# 所以它需要看 state：当前第几步、预算填了没、市场选了没、品类选了没。
#
# 【输入】
#   args  = {"step": 1}          # 要标记完成的步骤
#   state = {
#     "step": 1,
#     "profile": {"budget": 50000, "time": "part"},
#     "marketId": "DE",
#     "categoryId": "pet-leash",
#   }
#
# 【手算两个例子】
#
# 例 1：state.step=1，profile 有预算和时间
#   step=1 是当前步骤 → 前置条件满足 → patch={"step": 2}
#
# 例 2：state.step=1，profile 缺预算
#   step=1 是当前步骤 → 前置条件不满足 → ok=False,
#   error="第 1 步还缺预算，不能标记完成"
#
# 【规则】
#   1. step 必须是整数，且不是 bool。
#   2. step 必须在 STEP_MIN–STEP_MAX。
#   3. 只能标记“当前步骤”：state.step 是多少，就只能传多少。
#   4. 第 1 步完成：profile.budget > 0 且 profile.time 合法。
#   5. 第 2 步完成：marketId 在 MARKET_IDS。
#   6. 第 3 步完成：marketId 在 MARKET_IDS 且 categoryId 在 CATEGORY_IDS。
#   7. 第 4–9 步：后端暂时没有前置条件，只校验范围。
#      回头改市场后 step 是否回退/标脏，由 runtime/前端决定；工具只守
#      “当前 step 的前置条件”。
#   8. 成功返回 patch={"step": 下一步}；第 9 步封顶。
#
# 【完整代码（照抄进下面的函数体，注意缩进 4 空格）】-------------------
#
#     state = state or {}
#     step = args.get("step")
#
#     if isinstance(step, bool) or not isinstance(step, int):
#         return ToolResult(ok=False, error="step 必须是整数")
#     if step < STEP_MIN or step > STEP_MAX:
#         return ToolResult(
#             ok=False,
#             error=f"step 必须在 {STEP_MIN}–{STEP_MAX} 之间",
#         )
#
#     current = state.get("step", STEP_MIN)
#     if isinstance(current, bool) or not isinstance(current, int):
#         current = STEP_MIN
#     if current < STEP_MIN or current > STEP_MAX:
#         current = STEP_MIN
#
#     if step != current:
#         return ToolResult(
#             ok=False,
#             error=f"只能标记当前步骤：当前是第 {current} 步",
#         )
#
#     profile = state.get("profile") or {}
#
#     if step == 1:
#         budget = profile.get("budget")
#         if (
#             isinstance(budget, bool)
#             or not isinstance(budget, (int, float))
#             or budget <= 0
#         ):
#             return ToolResult(ok=False, error="第 1 步还缺预算，不能标记完成")
#         if profile.get("time") not in PROFILE_ENUMS["time"]:
#             return ToolResult(ok=False, error="第 1 步还缺可投入时间，不能标记完成")
#     elif step == 2:
#         if state.get("marketId") not in MARKET_IDS:
#             return ToolResult(ok=False, error="第 2 步还没选市场，不能标记完成")
#     elif step == 3 and state.get("marketId") not in MARKET_IDS:
#         return ToolResult(ok=False, error="第 3 步前还没选市场，不能标记完成")
#     elif step == 3 and state.get("categoryId") not in CATEGORY_IDS:
#         return ToolResult(ok=False, error="第 3 步还没选品，不能标记完成")
#
#     next_step = min(step + 1, STEP_MAX)
#     return ToolResult(ok=True, patch={"step": next_step})
#
# 【逐行解释】
# 1. state = state or {}
#      runtime 可能没传 state（比如单测只测参数）。给一个空字典，
#      后面 state.get(...) 不会 AttributeError。
#
# 2. isinstance(step, bool) or not isinstance(step, int)
#      和第 1 讲的 budget=True 同一个坑：bool 是 int 的子类。
#      不拦的话 step=True 会被当成 1。
#
# 3. state.get("step", STEP_MIN)
#      缺省从第 1 步开始。state 来自前端/SQLite，不能假设它一定合法，
#      所以下面还要再检查类型和范围。
#
# 4. if step != current
#      只允许标记当前步骤。想跳步（当前 1，传 3）直接拒绝。
#      这样“不能跳步”只写一处，不散落在每个 setter 里。
#
# 5. profile = state.get("profile") or {}
#      同样防御：profile 可能是 None 或缺失。
#
# 6. isinstance(budget, bool) or not isinstance(...)
#      第 1 讲已经讲过：True 会被当成 1。这里再挡一次，
#      因为 state 可能被前端直接改过，不能信任。
#
# 7. profile.get("time") not in PROFILE_ENUMS["time"]
#      复用第 1 讲的枚举表，避免这里再写一遍 {"full","part","weekend"}。
#      单一来源：改枚举只改 tools.py。
#
# 8. next_step = min(step + 1, STEP_MAX)
#      第 9 步标记完成后仍停在 9；MVP 用前端的 approvals 判断全部完成。
#
# 【为什么第 4–9 步不检查前置条件？】
# 后端只知道自己管的字段（profile/marketId/categoryId/step）。
# 供应商、报价、单证这些在别的模块，后端没有权威数据；
# 在这里硬写只会造出第二份状态。等这些字段进了 ProjectState 再加。
def mark_step_done(
    args: dict[str, Any],
    state: dict[str, Any] | None = None,
) -> ToolResult:
    """标记当前步骤完成，并把 step 推进到下一步。"""
    # TODO(你)：把上面「完整代码」敲到这里，然后删掉下面这行。
    state = state or {}
    step = args.get("step")

    if isinstance(step, bool) or not isinstance(step, int):
         return ToolResult(ok=False, error="step 必须是整数")
    if step < STEP_MIN or step > STEP_MAX:
        return ToolResult(
            ok=False,
             error=f"step 必须在 {STEP_MIN}–{STEP_MAX} 之间",
         )

    current = state.get("step", STEP_MIN)
    if isinstance(current, bool) or not isinstance(current, int):
         current = STEP_MIN
    if current < STEP_MIN or current > STEP_MAX:
         current = STEP_MIN

    if step != current:
         return ToolResult(
             ok=False,
             error=f"只能标记当前步骤：当前是第 {current} 步",
         )

    profile = state.get("profile") or {}

    if step == 1:
         budget = profile.get("budget")
         if (
             isinstance(budget, bool)
             or not isinstance(budget, (int, float))
             or budget <= 0
         ):
             return ToolResult(ok=False, error="第 1 步还缺预算，不能标记完成")
         if profile.get("time") not in PROFILE_ENUMS["time"]:
             return ToolResult(ok=False, error="第 1 步还缺可投入时间，不能标记完成")
    elif step == 2:
         if state.get("marketId") not in MARKET_IDS:
                          return ToolResult(ok=False, error="第 2 步还没选市场，不能标记完成")
    elif step == 3 and state.get("marketId") not in MARKET_IDS:
        return ToolResult(ok=False, error="第 3 步前还没选市场，不能标记完成")
    elif step == 3 and state.get("categoryId") not in CATEGORY_IDS:
        return ToolResult(ok=False, error="第 3 步还没选品，不能标记完成")
    elif step == 4:
        if state.get("marketId") not in MARKET_IDS:
            return ToolResult(ok=False, error="第 4 步前还没选市场，不能标记完成")
        if state.get("categoryId") not in CATEGORY_IDS:
            return ToolResult(ok=False, error="第 4 步前还没选品，不能标记完成")

    # 第 4 步是最后一步：完成即停在 4，不再往上加。
    next_step = min(step + 1, STEP_MAX)
    return ToolResult(ok=True, patch={"step": next_step})


# =====================================================================
# 第 5 节 · 给模型看的 Schema
# =====================================================================
# 和第 1 讲一样：schema 是菜单，函数是后厨，两者必须同步。
# 注意 select_market / select_category / mark_step_done 都有 required 字段，
# 而 update_profile 没有——因为前者是“选定一个值”，后者是“增量更新”。
SELECT_MARKET_SCHEMA: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "select_market",
        "description": (
            "用户明确选定目标市场时调用。只记录用户已经拍板的市场；"
            "用户还在比较、或者只是问某个市场怎么样时，不要调用。"
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "marketId": {
                    "type": "string",
                    "enum": sorted(MARKET_IDS),
                    "description": "市场代码：DE 德国 / US 美国 / VN 越南 / SA 沙特 / ID 印尼",
                },
            },
            "required": ["marketId"],
            "additionalProperties": False,
        },
    },
}

SELECT_CATEGORY_SCHEMA: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "select_category",
        "description": (
            "用户明确选定品类时调用。只记录用户已经拍板的品类；"
            "用户只是问“这个品能不能做”时，不要调用。"
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "categoryId": {
                    "type": "string",
                    "enum": sorted(CATEGORY_IDS),
                    "description": "品类 id，例如 pet-leash（宠物牵引绳）、fabric-box（布艺收纳箱）",
                },
            },
            "required": ["categoryId"],
            "additionalProperties": False,
        },
    },
}

MARK_STEP_DONE_SCHEMA: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "mark_step_done",
        "description": (
            "把当前步骤标记为完成，并推进到下一步。"
            "只能标记当前步骤；前置条件不满足时工具会返回错误，不要跳过。"
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "step": {
                    "type": "integer",
                    "minimum": STEP_MIN,
                    "maximum": STEP_MAX,
                    "description": "要标记完成的步骤号（必须等于当前步骤）",
                },
            },
            "required": ["step"],
            "additionalProperties": False,
        },
    },
}

SELECTION_SCHEMAS = [
    SELECT_MARKET_SCHEMA,
    SELECT_CATEGORY_SCHEMA,
    MARK_STEP_DONE_SCHEMA,
]


# =====================================================================
# 第 6 节 · 自检（闭卷）
# =====================================================================
# 1. 为什么 select_market 不需要 state，mark_step_done 需要？选市场时只需要模型返回的marketid就能知道用户选的什么，更新state即可，

# 2. 为什么 select_category 要检查 marketId？这和“顺序不可跳”是什么关系？
# 3. 用户回头改市场时，哪些下游要失效？这个级联为什么放在 runtime，不放在 setter？
# 4. 为什么 step=True 要单独拦？它和第 1 讲的 budget=True 是同一个坑吗？
# 5. 如果 state.step 是字符串 "2"，工具会怎么处理？应该改前端还是改工具？
#
# 先自己写一遍，答案见第 2 讲讲解。
