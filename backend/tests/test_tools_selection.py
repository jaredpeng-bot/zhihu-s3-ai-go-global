"""第 2 讲的验收：select_market / select_category / mark_step_done。

用法（PowerShell）：
    cd D:\\知乎黑客松_出海\\04_开发\\backend
    python -m pytest tests/test_tools_selection.py -q

现在应该是 23 passed（Lesson 2 全部实现后）。
测试不要改，改实现。
"""

from app.agent.tools_selection import (
    mark_step_done,
    select_category,
    select_market,
)

# =====================================================================
# select_market
# =====================================================================


def test_select_market_accepts_known_id():
    result = select_market({"marketId": "DE"})
    assert result.ok is True
    assert result.patch == {"marketId": "DE"}
    assert result.error is None


def test_select_market_normalizes_case_and_space():
    result = select_market({"marketId": " de "})
    assert result.ok is True
    assert result.patch == {"marketId": "DE"}


def test_select_market_rejects_unknown_id():
    result = select_market({"marketId": "FR"})
    assert result.ok is False
    assert "marketId" in result.error
    assert result.patch == {}


def test_select_market_rejects_missing_id():
    result = select_market({})
    assert result.ok is False
    assert "marketId" in result.error


def test_select_market_rejects_non_string():
    result = select_market({"marketId": 123})
    assert result.ok is False


# =====================================================================
# select_category
# =====================================================================


def test_select_category_accepts_known_id():
    result = select_category({"categoryId": "pet-leash"}, {"marketId": "DE"})
    assert result.ok is True
    assert result.patch == {"categoryId": "pet-leash"}


def test_select_category_normalizes_case_and_space():
    result = select_category({"categoryId": " Pet-Leash "}, {"marketId": "DE"})
    assert result.ok is True
    assert result.patch == {"categoryId": "pet-leash"}


def test_select_category_rejects_unknown_id():
    result = select_category({"categoryId": "spaceship"}, {"marketId": "DE"})
    assert result.ok is False
    assert "categoryId" in result.error


def test_select_category_rejects_missing_id():
    result = select_category({}, {"marketId": "DE"})
    assert result.ok is False
    assert "categoryId" in result.error


def test_select_category_rejects_non_string():
    result = select_category({"categoryId": ["pet-leash"]}, {"marketId": "DE"})
    assert result.ok is False


def test_select_category_requires_market():
    # 硬不变量：categoryId 不能脱离 marketId 存在
    result = select_category({"categoryId": "pet-leash"})
    assert result.ok is False
    assert "市场" in result.error


def test_select_category_rejects_invalid_market():
    result = select_category({"categoryId": "pet-leash"}, {"marketId": "FR"})
    assert result.ok is False
    assert "市场" in result.error


# =====================================================================
# mark_step_done
# =====================================================================

STEP1_OK = {"step": 1, "profile": {"budget": 50000, "time": "part"}}
STEP2_OK = {"step": 2, "marketId": "DE"}
STEP3_OK = {"step": 3, "marketId": "DE", "categoryId": "pet-leash"}


def test_mark_step_1_done_moves_to_2():
    result = mark_step_done({"step": 1}, STEP1_OK)
    assert result.ok is True
    assert result.patch == {"step": 2}


def test_mark_step_1_requires_budget():
    state = {"step": 1, "profile": {"time": "part"}}
    result = mark_step_done({"step": 1}, state)
    assert result.ok is False
    assert "预算" in result.error


def test_mark_step_1_requires_time():
    state = {"step": 1, "profile": {"budget": 50000}}
    result = mark_step_done({"step": 1}, state)
    assert result.ok is False
    assert "时间" in result.error


def test_mark_step_2_done_moves_to_3():
    result = mark_step_done({"step": 2}, STEP2_OK)
    assert result.ok is True
    assert result.patch == {"step": 3}


def test_mark_step_2_requires_market():
    result = mark_step_done({"step": 2}, {"step": 2})
    assert result.ok is False
    assert "市场" in result.error


def test_mark_step_3_done_moves_to_4():
    result = mark_step_done({"step": 3}, STEP3_OK)
    assert result.ok is True
    assert result.patch == {"step": 4}


def test_mark_step_3_requires_category():
    result = mark_step_done({"step": 3}, {"step": 3, "marketId": "DE"})
    assert result.ok is False
    assert "选品" in result.error


def test_mark_step_4_done_stays_at_4():
    result = mark_step_done(
        {"step": 4},
        {"step": 4, "marketId": "DE", "categoryId": "pet-leash"},
    )
    assert result.ok is True
    assert result.patch == {"step": 4}


def test_mark_step_4_requires_market_and_category():
    missing_market = mark_step_done(
        {"step": 4}, {"step": 4, "categoryId": "pet-leash"}
    )
    assert missing_market.ok is False
    assert "市场" in missing_market.error

    missing_category = mark_step_done(
        {"step": 4}, {"step": 4, "marketId": "DE"}
    )
    assert missing_category.ok is False
    assert "选品" in missing_category.error


def test_mark_step_beyond_four_is_rejected():
    result = mark_step_done({"step": 5}, {"step": 5})
    assert result.ok is False
    assert "1–4" in result.error


def test_mark_step_3_requires_market():
    # 第二道防线：即使 state 被直接改成第 3 步，也不能缺市场
    result = mark_step_done({"step": 3}, {"step": 3, "categoryId": "pet-leash"})
    assert result.ok is False
    assert "市场" in result.error


def test_rejects_wrong_current_step():
    # 当前第 1 步，却想标记第 3 步：不能跳步
    result = mark_step_done({"step": 3}, STEP1_OK)
    assert result.ok is False
    assert "当前" in result.error


def test_rejects_bool_step():
    # bool 是 int 的子类，True 会被当成 1，必须单独拦
    result = mark_step_done({"step": True}, STEP1_OK)
    assert result.ok is False
    assert "整数" in result.error


def test_rejects_out_of_range_step():
    result = mark_step_done({"step": 0}, {"step": 1})
    assert result.ok is False
    assert "之间" in result.error
