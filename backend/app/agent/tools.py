"""tools.py · Agent 的工具层（第 1 讲：update_profile）

=====================================================================
一、这一步在整条开发的哪里
=====================================================================
一次 /api/chat 请求的完整链路：

    浏览器 prototype/index_v5.html
      │  POST /api/chat  { role, step, message, state, facts, history }
      ▼
    backend/app/api/chat.py        ← 接口层：只收 HTTP、回 HTTP
      │
      ▼
    backend/app/agent/runtime.py   ← 编排层：组 context、调 LLM、跑工具循环
      │        │
      │        ├── tools.py        ←【本文件】模型说“要改什么”，这里校验成结构化数据
      │        ├── guardrails.py   ← 护栏：数字有没有来源、有没有禁语
      │        └── trace.py        ← 流水账：每一步调了什么、数字从哪来
      ▼
    ChatResponse { reply, state_patch, citations, finish_step, warnings, mode }

“Agent”和“普通聊天机器人”的区别就在中间那一圈：
  - 普通聊天：模型直接吐一段文字。
  - Agent：模型先决定“调哪个工具、传什么参数”，runtime 执行工具，
    把结果再喂回模型，直到任务完成或到达停止条件（步数/时间）。

本文件负责其中最底下、也最确定的一层：工具。
工具 = 一个纯函数 + 一份给模型看的 JSON Schema。
  - 纯函数：同样的输入永远得到同样的输出；不调 LLM、不读数据库、不发网络请求。
  - Schema：告诉模型“有哪些工具、每个工具收什么参数”。

核心原则：模型只“提议”，工具只“校验”，runtime 才“合并”。
模型永远不能直接改 state，它只能返回一个建议的 patch。

=====================================================================
二、正常开发顺序：为什么先写 tools.py
=====================================================================
Agent 的正确开发顺序不是“先写 prompt”，而是：

  1. 定状态形状    —— 前端 ProjectState 里到底有哪些字段（本文件第 1 节）
  2. 定工具边界    —— 模型允许改哪些字段，哪些只能读（本文件第 1、3 节）
  3. 定统一返回    —— 所有工具都用 ToolResult 说话（本文件第 2 节）
  4. 纯函数 + 单测 —— 不接 LLM 就能验证对错（本文件第 3 节 + tests/test_tools.py）
  5. 再写 runtime  —— 循环、停止条件、patch 合并（第 3 讲）
  6. 再加护栏      —— 数字溯源、禁语、引用（第 5 讲）
  7. 最后接线      —— api/chat.py 变薄，只调 runtime（第 7 讲）

先把“确定性的部分”写好、测绿，再去碰“不确定的模型”。
否则一旦出问题，你分不清是 prompt 的锅、模型的锅，还是代码的锅。

=====================================================================
三、本文件只做三件事
=====================================================================
  1. 定义 ToolResult：所有工具的统一返回格式。
  2. 定义 update_profile 的 JSON Schema：模型看到的那份说明书。
  3. 实现 update_profile：把模型提取的参数校验成合法的 profile 补丁。

本文件不做：
  - 不调 LLM（那是 runtime.py）
  - 不写数据库 / localStorage（state 由前端和 C 的 projects 接口管）
  - 不做数字计算（预算、报价由前端规则算，工具只记录）
  - 不决定 pending 还是 facts（第 4 讲再讲，本讲先统一进 patch）

=====================================================================
四、怎么用这个文件（第 1 讲）
=====================================================================
  1. 先读第 1 节，确认字段口径。
  2. 读第 2 节，看懂 ToolResult 每个字段为什么存在。
  3. 到第 3 节，把注释里的完整代码敲进 TODO 的位置（或取消注释），
     然后删掉 raise NotImplementedError 那一行。
  4. 跑（PowerShell）：
       cd D:\\知乎黑客松_出海\\04_开发\\backend
       python -m pytest tests/test_tools.py -q
     看到 8 passed 就过关；红了先看断言，不要改测试。
  5. 下一讲：select_market / select_category / mark_step_done。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

# =====================================================================
# 第 1 节 · 先对口径：前端到底传什么形状
# =====================================================================
# prototype/index_v5.html 里真实的 profile 对象（约第 1011 行）：
#
#   profile: {
#     budget: 30000,        # 启动资金，人民币元，number
#     time: "part",         # full | part | weekend
#     english: "ok",        # ok | need_translate
#     supply: "none",       # none | 1688 | factory
#     travel: false,        # true | false
#     risk: "low",          # low | mid | high
#     market: "eu",         # eu | us | sea | me | any
#   }
#
# ⚠️ 注意：docs/02_CONTRACTS.md 的示例写的是 time:"part-time"、
# risk:"conservative"、language、supplyChain，和前端实际形状不一致。
# 本文件以“前端实际形状”为准；契约示例由 A 在联调前统一（只有 A 能改契约）。
# 如果这里按契约示例写，B 的前端一接就会全部校验失败——这是联调最常见的炸点。
#
# 为什么这些字段由后端校验、而不是前端？
#   前端可以绕过（改 localStorage、直接调接口），模型也可能被诱导。
#   后端是最后一道确定性关口：不合法就返回 ok=False，绝不写进 state。

# 字段 → 允许的枚举值。以后要加取值，只改这里，校验和测试一起变。
PROFILE_ENUMS: dict[str, set[str]] = {
    "time": {"full", "part", "weekend"},
    "english": {"ok", "need_translate"},
    "supply": {"none", "1688", "factory"},
    "risk": {"low", "mid", "high"},
    "market": {"eu", "us", "sea", "me", "any"},
}

# 布尔字段单独一组：True/False 不是枚举，校验方式不一样。
PROFILE_BOOL_FIELDS = {"travel"}

# 数字字段单独一组：要做范围检查，不能只查类型。
PROFILE_NUMBER_FIELDS = {"budget", "monthlyBudget", "cashReserve"}

# 预算上限：不是业务规则，是防呆。模型把“5 万”听成“5 亿”时能拦住。
BUDGET_MAX = 10_000_000


# =====================================================================
# 第 2 节 · ToolResult：所有工具的统一返回格式（已写好，读懂即可）
# =====================================================================
# 【为什么需要它】
# runtime 要同时对接 4 个工具。如果每个工具返回的格式都不一样，
# runtime 就得为每个工具写一套 if/else。统一成 ToolResult 后，
# runtime 只认这 5 个字段，以后新增工具不用改 runtime。
#
# 【逐行说明】
# @dataclass
#   自动生成 __init__ / __repr__ / __eq__；测试里可以直接比较两个对象。
# ok
#   这次调用成功还是失败。失败时 runtime 不合并 patch，只把 error 记进 trace。
# patch
#   校验通过、可以并进 ProjectState 的字段；
#   形状必须和前端 state 对齐，例如 {"profile": {"budget": 50000}}。
# pending
#   待用户确认的字段。本讲先留空；第 4 讲做“模型推测 → pending → 用户确认 → facts”。
# error
#   失败原因，给日志和前端提示看。工具不抛异常，让 runtime 统一处理。
# facts_used
#   这次引用了哪些已有 facts。第 5 讲做数字溯源时，用它回答“这个数字从哪来”。
# field(default_factory=dict)
#   不能写成 patch: dict = {}。可变默认值会在所有实例之间共享，是 Python 经典坑。
@dataclass
class ToolResult:
    """所有工具的统一返回格式。runtime 只认这个结构，不认工具内部怎么实现。"""

    ok: bool
    patch: dict[str, Any] = field(default_factory=dict)
    pending: dict[str, Any] = field(default_factory=dict)
    error: str | None = None
    facts_used: list[str] = field(default_factory=list)
    # propose_action 专用：待 runtime 做权限/溯源校验的动作候选。
    # 其他工具永远返回空列表；runtime 不把它当业务写入。
    actions: list[dict[str, Any]] = field(default_factory=list)


# =====================================================================
# 第 3 节 · update_profile：把模型的话变成合法的 profile 补丁（你来写）
# =====================================================================
# 【先手算一遍】
# 用户说：“我预算 5 万，每天只有晚上两小时。”
# 模型提取出参数：{"budget": 50000, "time": "part"}
#
# 工具逐个检查：
#   budget → 是数字、> 0、≤ 1000 万  → patch["budget"] = 50000
#   time   → 在 {"full","part","weekend"} 里 → patch["time"] = "part"
#
# 返回：
#   ToolResult(ok=True, patch={"profile": {"budget": 50000, "time": "part"}})
#
# runtime 拿到后，再决定把它并进 state.profile，并回给前端。
#
# 【规则】
#   1. 只认 PROFILE_ENUMS / PROFILE_BOOL_FIELDS / PROFILE_NUMBER_FIELDS 里的字段。
#   2. 未知字段直接忽略，不报错（模型多传一个 age 不该让整次调用失败）。
#   3. 合法字段进 patch；非法字段进 errors。
#   4. 一次返回所有错误，不要遇到第一个就 return。
#   5. 没有任何合法字段 → ok=False，error="没有可更新的字段"。
#   6. 不抛异常，永远返回 ToolResult。
#
# 【完整代码（照抄进下面的函数体，注意缩进 4 空格）】-------------------
#
#     patch: dict[str, Any] = {}
#     errors: list[str] = []
#
#     for key, value in args.items():
#         if key in PROFILE_NUMBER_FIELDS:
#             if isinstance(value, bool) or not isinstance(value, (int, float)):
#                 errors.append("budget 必须是数字")
#             elif value <= 0:
#                 errors.append("budget 必须大于 0")
#             elif value > BUDGET_MAX:
#                 errors.append("budget 超出合理范围（≤ 1000 万）")
#             else:
#                 patch["budget"] = int(value) if float(value).is_integer() else float(value)
#         elif key in PROFILE_BOOL_FIELDS:
#             if not isinstance(value, bool):
#                 errors.append(f"{key} 必须是 true 或 false")
#             else:
#                 patch[key] = value
#         elif key in PROFILE_ENUMS:
#             allowed = PROFILE_ENUMS[key]
#             if value not in allowed:
#                 errors.append(f"{key} 必须是 {sorted(allowed)} 之一")
#             else:
#                 patch[key] = value
#         # 未知字段：不匹配上面任何分支，直接跳过
#
#     if errors:
#         return ToolResult(ok=False, error="；".join(errors))
#
#     if not patch:
#         return ToolResult(ok=False, error="没有可更新的字段")
#
#     return ToolResult(ok=True, patch={"profile": patch})
#

def update_profile(
    args: dict[str, Any],
    state: dict[str, Any] | None = None,
) -> ToolResult:
    """把模型提取的 profile 字段校验成合法补丁。

    输入：模型给的参数字典，例如 {"budget": 50000, "time": "part"}。
    输出：ToolResult；成功时 patch={"profile": {...}}，失败时 error 说明原因。
    state 本工具暂时不用；第 3 讲为了四个工具签名统一，runtime 统一按
    (args, state) 调用。
    """
    patch: dict[str,Any] = {}
    errors: list[str] = []

    for key,value in args.items():
        if key in PROFILE_NUMBER_FIELDS:
             if isinstance(value, bool) or not isinstance(value, (int, float)):
                 errors.append(f"{key} 必须是数字")
             elif value <= 0:
                 errors.append(f"{key} 必须大于 0")
             elif value > BUDGET_MAX:
                 errors.append(f"{key} 超出合理范围（≤ 1000 万）")
             else:
                 patch[key] = int(value) if float(value).is_integer() else float(value)
        elif key in PROFILE_BOOL_FIELDS:
             if not isinstance(value, bool):
                 errors.append(f"{key} 必须是 true 或 false")
             else:
                 patch[key] = value
        elif key in PROFILE_ENUMS:
             allowed = PROFILE_ENUMS[key]
             if value not in allowed:
                 errors.append(f"{key} 必须是 {sorted(allowed)} 之一")
             else:
                 patch[key] = value
    if errors:
        return ToolResult(ok=False,error=";".join(errors))
    if not patch:
        return ToolResult(ok=False,error="没有可更新的字段")
    return ToolResult(ok=True, patch={"profile": patch})
    


# =====================================================================
# 第 4 节 · 给模型看的 Schema（已写好，读懂即可）
# =====================================================================
# 模型不读 Python 代码，它读这份 JSON Schema。
# 注意：description 是写给模型看的“使用说明”，不是写给程序员看的注释。
# 写得越具体，模型越不容易乱填。
#
# 这份 schema 和上面的校验规则必须一致：
#   - schema 里的 enum 少一个值 → 模型不知道能填，但校验会放行（暗坑）。
#   - schema 里的 enum 多一个值 → 模型填了，校验会拒绝（白跑一趟）。
# 所以下一讲加 select_market 时，也要同步检查两处。
UPDATE_PROFILE_SCHEMA: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "update_profile",
        "description": (
            "记录用户亲口说出的个人约束。只填用户明确说过的字段；"
            "没说的不要猜，不要补默认值。金额单位是人民币元。"
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "budget": {
                    "type": "number",
                    "description": "启动资金（人民币元），必须大于 0",
                },
                "monthlyBudget": {
                    "type": "number",
                    "description": "后续每月可投入（人民币元），必须大于 0；没说过不要填",
                },
                "cashReserve": {
                    "type": "number",
                    "description": "可动用的流动资金/储备（人民币元），必须大于 0；没说过不要填",
                },
                "time": {
                    "type": "string",
                    "enum": ["full", "part", "weekend"],
                    "description": "可投入时间：全职 / 兼职 / 仅周末",
                },
                "english": {
                    "type": "string",
                    "enum": ["ok", "need_translate"],
                    "description": "书面英语能力：可沟通 / 完全依赖翻译",
                },
                "supply": {
                    "type": "string",
                    "enum": ["none", "1688", "factory"],
                    "description": "供应链资源：无 / 会用 1688 / 有稳定工厂",
                },
                "travel": {
                    "type": "boolean",
                    "description": "能否频繁出差验厂",
                },
                "risk": {
                    "type": "string",
                    "enum": ["low", "mid", "high"],
                    "description": "风险偏好：保守 / 中等 / 激进",
                },
                "market": {
                    "type": "string",
                    "enum": ["eu", "us", "sea", "me", "any"],
                    "description": "目标市场偏好：欧洲 / 美国 / 东南亚 / 中东 / 都可以",
                },
            },
            "additionalProperties": False,
        },
    },
}


# =====================================================================
# 第 5 节 · 自检（闭卷，先别翻上面的代码）
# =====================================================================
# 1. 为什么工具不能调 LLM？如果工具里调了，会带来什么后果？
# 2. 为什么未知字段要忽略，而不是直接报错？
# 3. 为什么 budget=True 必须被拦住？不拦会发生什么？
# 4. 前端传 time="part-time" 会怎样？应该改前端、改工具，还是改契约？
# 5. 如果模型一次传了 {"budget": -1, "time": "sometimes"}，
#    返回值里的 error 应该包含几条错误？为什么不是遇到第一条就返回？
#
# 先自己写一遍，答案见第 1 讲讲解，不写进代码。
