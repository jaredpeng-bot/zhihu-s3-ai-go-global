"""第 5 讲的验收：guardrails 的禁语、引用、链接、金额溯源。

用法（PowerShell）：
    cd D:\\知乎黑客松_出海\\04_开发\\backend
    python -m pytest tests/test_guardrails.py -q

护栏是确定性替换，不需要真模型；每条测试就是一组输入 → 期望回复。
"""

from app.agent.guardrails import check_reply
from app.models import Citation


def cite(url="https://www.zhihu.com/question/1", snippet="……"):
    return Citation(
        id="zh-001",
        title="德国宠物用品合规",
        snippet=snippet,
        url=url,
        date="2026-11-20",
        grade="B",
    )


# =====================================================================
# 干净回复：不该被改
# =====================================================================


def test_clean_reply_passes_unchanged():
    result = check_reply("先确认预算和时间，再选市场。")
    assert result.reply == "先确认预算和时间，再选市场。"
    assert result.warnings == []


def test_strips_markdown_symbols():
    result = check_reply(
        "## 结论\n**已记下**：预算 5 万。",
        state={"profile": {"budget": 50000}},
    )
    assert "**" not in result.reply
    assert "##" not in result.reply
    assert "已记下" in result.reply


def test_year_hs_and_days_are_not_money():
    text = "2026 年 HS 420100，海运 30 天。"
    result = check_reply(text)
    assert result.reply == text
    assert result.warnings == []


# =====================================================================
# 禁语
# =====================================================================


def test_blocks_guarantee():
    result = check_reply("保证通过 CE 认证。")
    assert result.reply.startswith("无法保证")
    assert any("禁语" in w and "保证" in w for w in result.warnings)


def test_blocks_easy_money():
    result = check_reply("这个品稳赚。")
    assert "稳赚" not in result.reply
    assert "不保证盈利" in result.reply
    assert any("稳赚" in w for w in result.warnings)


def test_blocks_100_percent():
    result = check_reply("100% 通过认证。")
    assert "100%" not in result.reply
    assert "无法保证" in result.reply


def test_blocks_market_size_and_growth():
    result = check_reply("这个市场规模很大，增长率很高。")
    assert "市场规模" not in result.reply
    assert "增长率" not in result.reply
    assert "无来源" in result.reply


def test_protects_deposit_word():
    # “保证金”不是承诺，不能被“保证”规则误伤
    result = check_reply("先付 30% 保证金。")
    assert "保证金" in result.reply


def test_does_not_double_replace_safe_phrase():
    result = check_reply("无法保证通过认证。")
    assert result.reply == "无法保证通过认证。"
    assert result.warnings == []


# =====================================================================
# 引用缺失 / 链接
# =====================================================================


def test_zhihu_claim_without_citations_is_rewritten():
    result = check_reply("知乎上说德国很好做。")
    assert "知乎" not in result.reply
    assert "公开资料" in result.reply
    assert any("无引用" in w for w in result.warnings)


def test_zhihu_claim_with_citations_is_allowed():
    result = check_reply("知乎上说德国很好做。", citations=[cite()])
    assert "知乎" in result.reply
    assert result.warnings == []


def test_fake_url_is_replaced():
    result = check_reply("详见 https://fake.example.com/x 。")
    assert "fake.example.com" not in result.reply
    assert "链接需核验" in result.reply
    assert any("未溯源链接" in w for w in result.warnings)


def test_citation_url_is_allowed():
    citation = cite(url="https://www.zhihu.com/question/1")
    result = check_reply(
        "详见 https://www.zhihu.com/question/1 。",
        citations=[citation],
    )
    assert "zhihu.com/question/1" in result.reply
    assert result.warnings == []


# =====================================================================
# 金额溯源
# =====================================================================


def test_number_from_facts_is_allowed():
    result = check_reply("建议报价 89 元。", facts={"suggestPrice": 89.0})
    assert result.reply == "建议报价 89 元。"
    assert result.warnings == []


def test_number_from_state_is_allowed():
    result = check_reply("预算 50000 元。", state={"profile": {"budget": 50000}})
    assert result.reply == "预算 50000 元。"
    assert result.warnings == []


def test_number_from_user_message_is_allowed():
    result = check_reply("按 5 万预算先做小单。", message="我预算 5 万")
    assert result.reply == "按 5 万预算先做小单。"
    assert result.warnings == []


def test_number_from_citation_is_allowed():
    citation = cite(snippet="德国关税约 3 万")
    result = check_reply("关税约 3 万元。", citations=[citation])
    assert result.reply == "关税约 3 万元。"
    assert result.warnings == []


def test_fake_price_is_blocked():
    result = check_reply("建议报价 120 元。", facts={"suggestPrice": 89.0})
    assert "120" not in result.reply
    assert "需核验" in result.reply
    assert any("未溯源金额" in w for w in result.warnings)


def test_fake_number_without_any_source_is_blocked():
    result = check_reply("认证费大概 8000 元。")
    assert "8000" not in result.reply
    assert "需核验" in result.reply


# =====================================================================
# 加固：全角、空格、繁体、URL 规范化、w/k/货币前缀
# =====================================================================


def test_fullwidth_percent_is_blocked():
    result = check_reply("100％ 通过认证。")
    assert "100" not in result.reply
    assert "无法保证" in result.reply


def test_spaced_guarantee_is_blocked():
    result = check_reply("保 证通过 CE。")
    assert "无法保证" in result.reply
    assert "保 证" not in result.reply


def test_traditional_market_size_is_blocked():
    result = check_reply("市場規模很大。")
    assert "市場規模" not in result.reply
    assert "无来源" in result.reply


def test_fullwidth_digits_are_matched():
    result = check_reply("预算 ５万。", state={"profile": {"budget": 50000}})
    assert result.warnings == []


def test_citation_url_with_tracking_is_allowed():
    citation = cite(url="https://www.zhihu.com/question/1")
    result = check_reply(
        "详见 https://www.zhihu.com/question/1?utm_source=x 。",
        citations=[citation],
    )
    assert "utm_source" in result.reply
    assert result.warnings == []


def test_citation_url_with_trailing_slash_is_allowed():
    citation = cite(url="https://www.zhihu.com/question/1")
    result = check_reply(
        "详见 https://www.zhihu.com/question/1/ 。",
        citations=[citation],
    )
    assert "zhihu.com/question/1" in result.reply
    assert result.warnings == []


def test_w_unit_is_matched():
    result = check_reply("预算 5w 以内。", state={"profile": {"budget": 50000}})
    assert result.reply == "预算 5w 以内。"
    assert result.warnings == []


def test_k_unit_is_blocked_when_unsourced():
    result = check_reply("报价 50k。")
    assert "50k" not in result.reply
    assert "需核验" in result.reply


def test_currency_prefix_is_blocked():
    result = check_reply("报价 €500。")
    assert "€500" not in result.reply
    assert "需核验" in result.reply


def test_context_number_after_colon_is_blocked():
    result = check_reply("报价：120")
    assert "120" not in result.reply
    assert "需核验" in result.reply


def test_list_number_after_keyword_is_not_flagged():
    # 回归：列表编号 2 不是“报价后的金额”，不能被误伤
    text = "回英文报价;还是2基本靠翻译工具?"
    result = check_reply(text)
    assert result.reply == text
    assert result.warnings == []


# =====================================================================
# 中文数字金额（V3 A03）
# =====================================================================


def test_chinese_money_is_blocked_when_unsourced():
    result = check_reply("建议预算五万，先做小单。")
    assert "五万" not in result.reply
    assert "需核验" in result.reply
    assert any("五万" in warning for warning in result.warnings)


def test_chinese_money_is_allowed_from_user_message():
    result = check_reply("预算五万可以起步。", message="我预算五万，兼职做")
    assert "五万" in result.reply
    assert not any("五万" in warning for warning in result.warnings)


def test_chinese_money_is_allowed_from_state():
    result = check_reply(
        "预算五万可以起步。",
        state={"profile": {"budget": 50000}},
    )
    assert "五万" in result.reply


def test_chinese_money_without_money_context_is_not_flagged():
    # “十万个为什么”不是金额，不能误伤
    text = "十万个为什么里也有答案。"
    result = check_reply(text)
    assert result.reply == text


def test_chinese_money_with_yuan_unit_is_blocked():
    result = check_reply("成本三万块。")
    assert "三万块" not in result.reply
    assert "需核验" in result.reply


def test_percentage_is_a_documented_gap():
    # V3 已知边界：百分比不在金额护栏里，先用测试记录，不假装已覆盖。
    result = check_reply("毛利率大约 30%。")
    assert "30%" in result.reply
