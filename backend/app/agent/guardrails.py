"""guardrails.py · 确定性护栏（第 5 讲）

=====================================================================
一、它在链路里的位置
=====================================================================
runtime.run_chat:

    模型回复 ──▶ 【guardrails.check_reply】 ──▶ ChatResponse
                        │
                数字溯源 / 禁语 / 引用 / 链接

模型负责“说”，护栏负责“哪些话不能原样说出去”。
护栏不调模型、不改业务结论；它只做确定性替换 + warning。

=====================================================================
二、四条规则（按处理顺序）
=====================================================================
1. 禁语：保证/稳赚/包过/100%/最低价/市场规模/增长率/预测…
   → 替换成安全说法，并加 warning。
2. 引用缺失：没有 citations 却说“知乎/答主/高赞…”
   → 改成“公开资料”，并加 warning。
3. 链接：回复里的 URL 不在 citations 里
   → 替换成“（链接需核验）”，并加 warning。
4. 金额：回复里的金额（元/美元/万…）不在 facts/state/用户消息/citations
   → 替换成“需核验”，并加 warning。

为什么先禁语、后金额？
  禁语替换可能把“100%”改成“无法保证”，金额检查就不用再处理它；
  顺序固定，测试才稳定。

=====================================================================
三、本文件不做什么
=====================================================================
- 不做语义判断（“这句话是不是在承诺”靠禁语表，不靠模型）
- 不查百分比/数量（先保证价格/关税/认证费；百分比等 eval 再加）
- 不改 state_patch（字段白名单在 runtime._merge_patch）
- 不保证 100% 不漏（这是确定性兜底，不是万能分类器）

=====================================================================
四、怎么用
=====================================================================
    from .guardrails import check_reply
    result = check_reply(
        reply,
        facts=payload.facts,
        state=state,          # 用 runtime 合并后的 state，不是原始 payload.state
        message=payload.message,
        citations=citations,
    )
    result.reply / result.warnings

测试：python -m pytest tests/test_guardrails.py -q
"""

from __future__ import annotations

import json
import math
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

from ..models import Citation


@dataclass
class GuardrailResult:
    """护栏处理后的回复 + 给前端/日志看的警告。"""

    reply: str
    warnings: list[str] = field(default_factory=list)


# =====================================================================
# 第 1 节 · 禁语
# =====================================================================
# 先保护“已经安全”的说法，避免把“无法保证”再替换成“无法无法保证”。
_SAFE_PHRASES = (
    "无法保证",
    "不保证",
    "不能保证",
    "不承诺",
    "不做保证",
    "no guarantee",
    "No guarantee",
    "has risk",
)

# (正则, 替换, 标签)。标签只用于 warning，不写进回复。
# \s* 允许“保 证”“市 场 规 模”；繁体变体单独列；英文不区分大小写。
_BANNED: list[tuple[re.Pattern[str], str, str]] = [
    (re.compile(r"保\s*证(?!\s*[金书人])"), "无法保证", "保证"),
    (re.compile(r"保\s*證(?!\s*[金書人])"), "无法保证", "保證"),
    (re.compile(r"稳\s*赚"), "不保证盈利", "稳赚"),
    (re.compile(r"穩\s*賺"), "不保证盈利", "穩賺"),
    (re.compile(r"包\s*过"), "不保证通过", "包过"),
    (re.compile(r"包\s*過"), "不保证通过", "包過"),
    (re.compile(r"100\s*%"), "无法保证", "100%"),
    (re.compile(r"100\s*percent", re.IGNORECASE), "无法保证", "100 percent"),
    (re.compile(r"百\s*分\s*百"), "无法保证", "百分百"),
    (re.compile(r"最\s*低\s*价"), "需比价核实", "最低价"),
    (re.compile(r"最\s*低\s*價"), "需比价核实", "最低價"),
    (re.compile(r"市\s*场\s*规\s*模"), "规模（无来源，不展开）", "市场规模"),
    (re.compile(r"市\s*場\s*規\s*模"), "规模（无来源，不展开）", "市場規模"),
    (re.compile(r"增\s*长\s*率"), "增速（无来源，不展开）", "增长率"),
    (re.compile(r"增\s*長\s*率"), "增速（无来源，不展开）", "增長率"),
    (re.compile(r"预\s*测"), "判断", "预测"),
    (re.compile(r"預\s*測"), "判断", "預測"),
    (re.compile(r"必\s*赚"), "不保证盈利", "必赚"),
    (re.compile(r"必\s*賺"), "不保证盈利", "必賺"),
    (re.compile(r"零\s*风\s*险"), "有风险", "零风险"),
    (re.compile(r"零\s*風\s*險"), "有风险", "零風險"),
    (re.compile(r"一\s*定\s*通\s*过"), "不保证通过", "一定通过"),
    (re.compile(r"一\s*定\s*通\s*過"), "不保证通过", "一定通過"),
    (re.compile(r"guarantee(?:d|s)?", re.IGNORECASE), "no guarantee", "guarantee"),
    (re.compile(r"no\s*risk", re.IGNORECASE), "has risk", "no risk"),
    (re.compile(r"risk[-\s]*free", re.IGNORECASE), "has risk", "risk-free"),
]


def _check_banned(text: str, warnings: list[str]) -> str:
    protected: dict[str, str] = {}
    for index, phrase in enumerate(_SAFE_PHRASES):
        if phrase in text:
            token = f"\x00safe{index}\x00"
            text = text.replace(phrase, token)
            protected[token] = phrase

    for pattern, replacement, label in _BANNED:
        if pattern.search(text):
            text = pattern.sub(replacement, text)
            warnings.append(f"已拦截禁语：{label}")

    for token, phrase in protected.items():
        text = text.replace(token, phrase)
    return text


# =====================================================================
# 第 2 节 · 引用缺失
# =====================================================================
# 没有任何 citation 时，不允许说“知乎说/答主说/高赞说”。
# 有 citation 时放行；是否真的支持这句话，交给 eval（第 6 讲）。
_CLAIM_WORDS = ("知乎", "答主", "高赞", "知友", "回答里", "帖子里")


def _check_citation_claims(
    text: str,
    citations: list[Citation],
    warnings: list[str],
) -> str:
    if citations:
        return text
    for word in _CLAIM_WORDS:
        if word in text:
            text = text.replace(word, "公开资料")
            warnings.append(f"无引用却提到“{word}”，已改为公开资料")
    return text


# =====================================================================
# 第 3 节 · 链接
# =====================================================================
_URL_RE = re.compile(r"https?://[^\s，。；、）)\]}\"']+")


def _canonical_url(url: str) -> tuple[str, str, str]:
    """忽略 query/fragment、末尾斜杠、scheme 大小写；http/https 视为同源。"""
    parts = urlsplit(url.strip())
    scheme = "https" if parts.scheme.lower() in ("http", "https") else parts.scheme.lower()
    path = parts.path.rstrip("/") or "/"
    return (scheme, parts.netloc.lower(), path)


def _check_urls(
    text: str,
    citations: list[Citation],
    warnings: list[str],
) -> str:
    allowed = {_canonical_url(c.url) for c in citations if c.url}

    def replace(match: re.Match[str]) -> str:
        url = match.group(0)
        if _canonical_url(url) in allowed:
            return url
        warnings.append(f"拦截未溯源链接：{url}")
        return "（链接需核验）"

    return _URL_RE.sub(replace, text)


# =====================================================================
# 第 4 节 · 金额溯源
# =====================================================================
# 只查“钱”语境，避免误伤年份、HS 编码、步骤号、数量、天数。
_TEXT_NUM_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(万)?")

# 中文数字金额：五万 / 三万块 / 十五万元。只认带金额单位的写法，
# “十万火急”“第一”这类没有金额上下文的不会被当成钱。
_CN_MONEY_RE = re.compile(
    r"(?P<cn>[零〇一二两三四五六七八九十百千]+)\s*(?P<unit>万元|万|千|元|块)"
)
_CN_MONEY_CONTEXT = ("预算", "资金", "成本", "报价", "价格", "运费", "关税", "认证", "毛利", "利润", "定金", "货款")
_CN_DIGITS = {
    "零": 0,
    "〇": 0,
    "一": 1,
    "二": 2,
    "两": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9,
}
_CN_UNITS = {"十": 10, "百": 100, "千": 1000}


def parse_cn_number(text: str) -> int | None:
    """把“五万 / 三万五千 / 十五万”解析成整数；解析失败返回 None。"""
    total = 0
    section = 0
    current = 0
    for char in text:
        if char in _CN_DIGITS:
            current = _CN_DIGITS[char]
        elif char in _CN_UNITS:
            section += (current or 1) * _CN_UNITS[char]
            current = 0
        elif char == "万":
            total += (section + current or 1) * 10000
            section = 0
            current = 0
        else:
            return None
    return total + section + current


def _cn_money_matches(value: str):
    """产出 (start, end, amount)；非金额语境的中文数字跳过。"""
    for match in _CN_MONEY_RE.finditer(value):
        unit = match.group("unit")
        if unit in ("万", "千"):
            before = value[max(0, match.start() - 8) : match.start()]
            after = value[match.end() : match.end() + 2]
            if not any(word in before for word in _CN_MONEY_CONTEXT) and not any(
                word in after for word in ("元", "块", "预算", "资金", "成本", "价")
            ):
                continue
        amount = parse_cn_number(match.group("cn"))
        if amount is None:
            continue
        multiplier = 10000 if unit == "万元" or unit == "万" else 1000 if unit == "千" else 1
        yield match.start(), match.end(), amount * multiplier
_MONEY_RE = re.compile(
    r"(?P<num>\d+(?:\.\d+)?)\s*"
    r"(?P<unit>万元|万|千|元|块|美元|美金|USD|RMB|CNY|¥|￥|\$|€|£|[wk])"
    r"(?![a-zA-Z])",
    re.IGNORECASE,
)
_MONEY_PREFIX_RE = re.compile(
    r"(?<![a-zA-Z])(?P<unit>USD|RMB|CNY|€|£|\$|¥|￥)\s*(?P<num>\d+(?:\.\d+)?)",
    re.IGNORECASE,
)
_MONEY_CONTEXT_RE = re.compile(
    r"(?:价格|报价|成本|运费|关税|认证费|打样费|单价|总价|毛利|利润)"
    r"\s*[:：]?\s*(?P<num>\d+(?:\.\d+)?)"
)


def _unit_multiplier(unit: str) -> float:
    normalized = unit.lower()
    if normalized in ("万元", "万", "w"):
        return 10000.0
    if normalized in ("千", "k"):
        return 1000.0
    return 1.0


def _collect_numbers(value: Any, out: set[float]) -> None:
    """递归收集 facts/state/message/citations 里出现过的数字。"""
    if isinstance(value, bool):
        return
    if isinstance(value, (int, float)):
        out.add(round(float(value), 4))
    elif isinstance(value, str):
        for number, is_wan in _TEXT_NUM_RE.findall(value):
            amount = float(number) * (10000 if is_wan else 1)
            out.add(round(amount, 4))
        for _, _, amount in _cn_money_matches(value):
            out.add(round(float(amount), 4))
    elif isinstance(value, dict):
        for item in value.values():
            _collect_numbers(item, out)
    elif isinstance(value, (list, tuple)):
        for item in value:
            _collect_numbers(item, out)


def sourced_numbers(
    facts: dict[str, Any],
    state: dict[str, Any],
    message: str,
) -> set[float]:
    """公开的数字来源集合：facts / state / 用户消息里出现过的金额。"""
    allowed: set[float] = set()
    _collect_numbers(facts, allowed)
    _collect_numbers(state, allowed)
    _collect_numbers(message, allowed)
    return allowed


def _is_allowed(amount: float, allowed: set[float]) -> bool:
    return any(
        math.isclose(amount, candidate, rel_tol=0.005, abs_tol=0.01)
        for candidate in allowed
    )


def is_sourced(amount: float, allowed: set[float]) -> bool:
    """给 runtime 用：这个数字在 facts / state / 用户消息里出现过吗？"""
    return _is_allowed(float(amount), allowed)


def numeric_values(value: Any) -> list[float]:
    """只收集数值本身（不解析字符串里的数字）。

    动作 payload 里的 id 是字符串（如 p-1），不能被当成金额“1”；
    数量、单价、金额这类真正的数字才需要溯源。
    """
    out: list[float] = []
    if isinstance(value, bool):
        return out
    if isinstance(value, (int, float)):
        out.append(float(value))
    elif isinstance(value, dict):
        for item in value.values():
            out.extend(numeric_values(item))
    elif isinstance(value, (list, tuple)):
        for item in value:
            out.extend(numeric_values(item))
    return out


def date_is_sourced(
    value: str,
    *,
    facts: dict[str, Any],
    state: dict[str, Any],
    message: str,
) -> bool:
    """ISO 日期是否能在用户原话/已确认资料里找到依据。

    只认 YYYY-MM-DD；年、月、日三者都要有来源。
    用户只说“12月20日”没给年份，就不能替用户补成 2026-12-20。
    """
    match = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", (value or "").strip())
    if not match:
        return False

    year, month, day = match.groups()
    combined = " ".join(
        [
            message or "",
            json.dumps(facts or {}, ensure_ascii=False),
            json.dumps(state or {}, ensure_ascii=False),
        ]
    )
    # 已有完整日期可回源（例如沿用上一单的日期）。
    if value in combined:
        return True

    # 否则年份必须来自用户这次的原话；不能拿日志/状态里的年份凑数，
    # 否则用户只说“12月20日”也会被替用户补成某一年。
    spoken = message or ""
    if year not in spoken:
        return False

    month_number = int(month)
    day_number = int(day)
    patterns = (
        f"{month_number}月{day_number}日",
        f"{month}月{day}日",
        f"{month}-{day}",
        f"{month}/{day}",
        f"{month_number}/{day_number}",
    )
    return any(pattern in spoken for pattern in patterns)


def _check_numbers(
    text: str,
    facts: dict[str, Any],
    state: dict[str, Any],
    message: str,
    citations: list[Citation],
    warnings: list[str],
) -> str:
    allowed: set[float] = set()
    _collect_numbers(facts, allowed)
    _collect_numbers(state, allowed)
    _collect_numbers(message, allowed)
    for citation in citations:
        _collect_numbers(citation.title, allowed)
        _collect_numbers(citation.snippet, allowed)
        _collect_numbers(citation.url, allowed)

    # 先处理带单位的金额（500 元 / 5w / 50k / €500）；再处理“报价 120”。
    spans: list[tuple[int, int, str]] = []
    money_spans: list[tuple[int, int]] = []

    for match in _MONEY_RE.finditer(text):
        money_spans.append((match.start(), match.end()))
        amount = float(match.group("num")) * _unit_multiplier(match.group("unit"))
        if not _is_allowed(amount, allowed):
            spans.append((match.start(), match.end(), "需核验"))
            warnings.append(f"拦截未溯源金额：{match.group(0).strip()}")

    for match in _MONEY_PREFIX_RE.finditer(text):
        start, end = match.start(), match.end()
        if any(s <= start < e or s < end <= e for s, e in money_spans):
            continue
        money_spans.append((start, end))
        amount = float(match.group("num"))
        if not _is_allowed(amount, allowed):
            spans.append((start, end, "需核验"))
            warnings.append(f"拦截未溯源金额：{match.group(0).strip()}")

    for match in _MONEY_CONTEXT_RE.finditer(text):
        start, end = match.span("num")
        # 只要这个数字已经被“带单位金额”覆盖，就交给上面处理：
        # 允许的金额不该再被“报价 3”这种上下文规则误伤。
        overlaps = any(s <= start < e or s < end <= e for s, e in money_spans)
        if overlaps:
            continue
        amount = float(match.group("num"))
        if not _is_allowed(amount, allowed):
            spans.append((start, end, "需核验"))
            warnings.append(f"拦截未溯源数字：{match.group(0).strip()}")

    # 中文数字金额（五万 / 三万块）。上下文的“预算五万”会先被
    # _collect_numbers 收进 allowed，所以只有真正没来源的才会被替换。
    for start, end, amount in _cn_money_matches(text):
        if _is_allowed(amount, allowed):
            continue
        if any(s <= start < e or s < end <= e for s, e, _ in spans):
            continue
        spans.append((start, end, "需核验"))
        warnings.append(f"拦截未溯源金额：{text[start:end].strip()}")

    for start, end, replacement in sorted(spans, reverse=True):
        text = text[:start] + replacement + text[end:]
    return text


# =====================================================================
# 第 5 节 · Markdown 清理
# =====================================================================
# 后端返回纯文本；模型偶尔会带 **、##、反引号。这里只去符号，不重写内容。
_MD_BOLD = re.compile(r"(\*\*|__)(.+?)\1")
_MD_HEADING = re.compile(r"^\s{0,3}#{1,6}\s*", re.MULTILINE)
_MD_CODE = re.compile(r"`([^`]+)`")


def _strip_markdown(text: str) -> str:
    text = _MD_BOLD.sub(r"\2", text)
    text = _MD_HEADING.sub("", text)
    return _MD_CODE.sub(r"\1", text)


# =====================================================================
# 第 6 节 · 总入口
# =====================================================================
def check_reply(
    reply: str,
    *,
    facts: dict[str, Any] | None = None,
    state: dict[str, Any] | None = None,
    message: str = "",
    citations: list[Citation] | None = None,
) -> GuardrailResult:
    """跑四条规则，返回替换后的回复 + 去重后的 warnings。"""
    original = reply or ""
    # NFKC 把全角数字/％/字母转成半角；如果最终没有任何替换，返回原文本，
    # 避免把正常回复里的中文标点也改掉。
    text = unicodedata.normalize("NFKC", original)
    normalized = text
    warnings: list[str] = []
    allowed_citations = citations or []

    text = _strip_markdown(text)
    text = _check_banned(text, warnings)
    text = _check_citation_claims(text, allowed_citations, warnings)
    text = _check_urls(text, allowed_citations, warnings)
    text = _check_numbers(
        text,
        facts or {},
        state or {},
        message,
        allowed_citations,
        warnings,
    )

    if text == normalized:
        text = original

    # 去重但保持顺序：同一个 URL/数字出现两次，只提示一次。
    return GuardrailResult(reply=text, warnings=list(dict.fromkeys(warnings)))


# =====================================================================
# 第 6 节 · 自检（闭卷）
# =====================================================================
# 1. 为什么 state 要用 runtime 合并后的 state，而不是 payload.state？
# 2. 为什么金额检查只看“元/美元/万”等钱语境，不查所有数字？
# 3. 为什么先做禁语替换，再做金额检查？
# 4. 为什么“无法保证”要先保护起来，不能直接让“保证”正则替换？
# 5. 护栏只加 warning/替换片段，不整条回退，优缺点各是什么？
#
# 先自己写一遍，答案见第 5 讲讲解。
