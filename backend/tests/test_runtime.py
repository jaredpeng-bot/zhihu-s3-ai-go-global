"""第 3 讲的验收：runtime 的工具循环、分发、补丁合并、降级。

用法（PowerShell）：
    cd D:\\知乎黑客松_出海\\04_开发\\backend
    python -m pytest tests/test_runtime.py -q

现在应该 12 passed。
所有测试都用 FakeLLM 脚本化返回，不需要真 key。
"""

import json
from urllib.error import HTTPError

from app.agent.runtime import ALL_SCHEMAS, build_messages, run_chat
from app.models import ChatRequest


class FakeLLM:
    """按脚本依次返回响应的假模型；记录每次收到的 messages / tools。"""

    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def __call__(self, messages, tools):
        self.calls.append({"messages": list(messages), "tools": tools})
        if not self.responses:
            raise AssertionError("FakeLLM 没有更多响应")
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def tool_response(name, args, call_id="call_1"):
    return {
        "choices": [
            {
                "finish_reason": "tool_calls",
                "message": {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [
                        {
                            "id": call_id,
                            "type": "function",
                            "function": {
                                "name": name,
                                "arguments": json.dumps(args, ensure_ascii=False),
                            },
                        }
                    ],
                },
            }
        ]
    }


def multi_tool_response(calls):
    return {
        "choices": [
            {
                "finish_reason": "tool_calls",
                "message": {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": calls,
                },
            }
        ]
    }


def text_response(text):
    return {
        "choices": [
            {
                "finish_reason": "stop",
                "message": {"role": "assistant", "content": text},
            }
        ]
    }


def make_payload(message="我想做德国市场", state=None, role="planner", step=1, facts=None):
    return ChatRequest(
        role=role,
        step=step,
        message=message,
        state=state or {},
        facts=facts or {},
        history=[],
    )


def tool_messages(llm, call_index):
    return [m for m in llm.calls[call_index]["messages"] if m["role"] == "tool"]


# =====================================================================
# 正常路径
# =====================================================================


def test_plain_reply_without_tools():
    llm = FakeLLM([text_response("你好，我是规划师。")])
    result = run_chat(make_payload(), [], llm=llm)

    assert result.mode == "online"
    assert result.reply == "你好，我是规划师。"
    assert result.state_patch == {}
    assert len(llm.calls) == 1
    assert llm.calls[0]["tools"] == ALL_SCHEMAS


def test_runtime_applies_guardrails_to_model_reply():
    # 没有 facts 支撑的报价，必须被 runtime 出口的护栏拦掉
    llm = FakeLLM([text_response("建议报价 120 元。")])
    result = run_chat(make_payload(), [], llm=llm)

    assert "120" not in result.reply
    assert "需核验" in result.reply
    assert any("未溯源金额" in w for w in result.warnings)


def test_build_messages_uses_role_prompt_file():
    payload = ChatRequest(
        role="boss",
        step=1,
        message="hi",
        state={},
        facts={},
        history=[],
    )
    messages = build_messages(payload, [])
    assert "领路总管" in messages[0]["content"]


def test_tool_call_then_reply():
    llm = FakeLLM(
        [
            tool_response("select_market", {"marketId": "DE"}),
            text_response("好，德国。"),
        ]
    )
    result = run_chat(make_payload(), [], llm=llm)

    assert result.reply == "好，德国。"
    assert result.state_patch == {"marketId": "DE"}

    sent = tool_messages(llm, 1)
    assert len(sent) == 1
    assert sent[0]["tool_call_id"] == "call_1"
    body = json.loads(sent[0]["content"])
    assert body["ok"] is True
    assert body["patch"] == {"marketId": "DE"}


def test_tool_sees_state():
    state = {"step": 1, "profile": {"budget": 50000, "time": "part"}}
    llm = FakeLLM(
        [
            tool_response("mark_step_done", {"step": 1}),
            text_response("下一步。"),
        ]
    )
    result = run_chat(make_payload(state=state), [], llm=llm)

    assert result.state_patch == {"step": 2}


# =====================================================================
# 错误路径：工具失败也要回喂模型，不能 500
# =====================================================================


def test_unknown_tool_is_reported_to_model():
    llm = FakeLLM(
        [
            tool_response("drop_database", {}),
            text_response("我换个办法。"),
        ]
    )
    result = run_chat(make_payload(), [], llm=llm)

    body = json.loads(tool_messages(llm, 1)[0]["content"])
    assert body["ok"] is False
    assert "未知工具" in body["error"]
    assert result.state_patch == {}


def test_invalid_arguments_are_reported():
    bad = tool_response("select_market", {})
    bad["choices"][0]["message"]["tool_calls"][0]["function"]["arguments"] = "not-json"

    llm = FakeLLM([bad, text_response("参数不对。")])
    run_chat(make_payload(), [], llm=llm)

    body = json.loads(tool_messages(llm, 1)[0]["content"])
    assert body["ok"] is False
    assert "JSON" in body["error"]


# =====================================================================
# 顺序：模型把 category 写在 market 前面，也要先执行市场
# =====================================================================


def test_tool_calls_are_ordered_by_dependency():
    calls = [
        {
            "id": "c_category",
            "type": "function",
            "function": {
                "name": "select_category",
                "arguments": json.dumps({"categoryId": "pet-leash"}),
            },
        },
        {
            "id": "c_market",
            "type": "function",
            "function": {
                "name": "select_market",
                "arguments": json.dumps({"marketId": "DE"}),
            },
        },
    ]
    llm = FakeLLM([multi_tool_response(calls), text_response("好了。")])
    result = run_chat(make_payload(), [], llm=llm)

    assert result.state_patch == {"marketId": "DE", "categoryId": "pet-leash"}

    sent = tool_messages(llm, 1)
    assert sent[0]["tool_call_id"] == "c_market"
    assert sent[1]["tool_call_id"] == "c_category"
    assert json.loads(sent[0]["content"])["ok"] is True
    assert json.loads(sent[1]["content"])["ok"] is True


# =====================================================================
# 停止条件与降级
# =====================================================================


def test_max_steps_stops_and_returns_patch():
    llm = FakeLLM(
        [
            tool_response("select_market", {"marketId": "DE"}, call_id="c1"),
            tool_response("select_market", {"marketId": "DE"}, call_id="c2"),
        ]
    )
    result = run_chat(make_payload(), [], llm=llm, max_steps=2)

    assert result.state_patch == {"marketId": "DE"}
    assert any("最大" in w for w in result.warnings)
    assert len(llm.calls) == 2


def test_offline_without_llm():
    result = run_chat(make_payload(), [], llm=None)

    assert result.mode == "offline"
    assert result.warnings


def test_llm_exception_falls_back_offline():
    llm = FakeLLM([RuntimeError("boom")])
    result = run_chat(make_payload(), [], llm=llm)

    assert result.mode == "offline"
    assert result.warnings


def test_empty_model_response_falls_back_offline():
    llm = FakeLLM([{"choices": []}])
    result = run_chat(make_payload(), [], llm=llm)

    assert result.mode == "offline"


# =====================================================================
# finish_step 语义（V3）
# =====================================================================


def test_mark_step_done_sets_finish_step_to_completed_step():
    llm = FakeLLM(
        [
            tool_response("mark_step_done", {"step": 2}),
            text_response("市场已确认。"),
        ]
    )
    payload = make_payload(step=2, state={"step": 2, "marketId": "DE"})
    result = run_chat(payload, [], llm=llm)

    assert result.finish_step == 2
    # patch 里是下一步编号；finish_step 是“刚完成第 2 步”，两者含义不同。
    assert result.state_patch.get("step") == 3


def test_other_tools_do_not_set_finish_step():
    llm = FakeLLM(
        [
            tool_response("select_market", {"marketId": "DE"}),
            text_response("已记录德国。"),
        ]
    )
    result = run_chat(make_payload(step=2), [], llm=llm)

    assert result.finish_step is None


# =====================================================================
# 数字来源与错误语义（V3 A03）
# =====================================================================


def test_unsourced_budget_patch_is_dropped():
    llm = FakeLLM(
        [
            tool_response("update_profile", {"budget": 99999, "time": "part"}),
            text_response("记下了。"),
        ]
    )
    result = run_chat(make_payload(message="我想做外贸"), [], llm=llm)

    assert "budget" not in result.state_patch.get("profile", {})
    assert result.state_patch["profile"]["time"] == "part"
    assert any("资金" in warning or "预算" in warning for warning in result.warnings)


def test_sourced_budget_patch_is_kept():
    llm = FakeLLM(
        [
            tool_response("update_profile", {"budget": 50000}),
            text_response("记下了。"),
        ]
    )
    result = run_chat(make_payload(message="我预算五万，兼职做"), [], llm=llm)

    assert result.state_patch["profile"]["budget"] == 50000


def test_llm_rate_limit_has_explicit_warning():
    error = HTTPError(
        "https://api.example.com/chat",
        429,
        "Too Many Requests",
        None,
        None,
    )
    llm = FakeLLM([error])
    result = run_chat(make_payload(), [], llm=llm)

    assert result.mode == "offline"
    assert any("限流" in warning for warning in result.warnings)


def test_role_prompt_files_are_used():
    markers = {"boss": "领路总管", "sales": "外贸业务员", "ops": "外贸运营"}
    for role, marker in markers.items():
        payload = ChatRequest(
            role=role,
            step=1,
            message="hi",
            state={},
            facts={},
            history=[],
        )
        messages = build_messages(payload, [])
        assert marker in messages[0]["content"]


def test_facts_context_is_sent_to_model():
    payload = ChatRequest(
        role="sales",
        step=1,
        message="这个客户下一步做什么？",
        state={},
        facts={
            "context": {
                "entityType": "customer",
                "entityId": "c1",
                "summary": "PawCraft 德国 待报价",
            }
        },
        history=[],
    )
    messages = build_messages(payload, [])
    assert "PawCraft" in messages[1]["content"]


# =====================================================================
# V3 A02：角色权限、动作候选、模式原因、选择依据
# =====================================================================


def test_non_planner_cannot_call_write_tools():
    llm = FakeLLM(
        [
            tool_response("select_market", {"marketId": "DE"}),
            text_response("我只能建议，不能替你改。"),
        ]
    )
    result = run_chat(make_payload(role="sales"), [], llm=llm)

    assert result.state_patch == {}
    body = json.loads(tool_messages(llm, 1)[0]["content"])
    assert body["ok"] is False
    assert "无权" in body["error"]


def test_sales_can_propose_order_draft():
    payload = make_payload(
        role="sales",
        message="客户 c-12 要 500 件，产品 p-1",
        facts={"context": {"entityType": "customer", "entityId": "c-12", "contextVersion": "p1:c12:3"}},
    )
    llm = FakeLLM(
        [
            tool_response(
                "propose_action",
                {
                    "type": "createOrderDraft",
                    "label": "生成订单草稿",
                    "payload": {
                        "productId": "p-1",
                        "customerId": "c-12",
                        "quantity": 500,
                        "unitPrice": None,
                        "deliveryDate": None,
                    },
                },
            ),
            text_response("草稿可以，先确认条款。"),
        ]
    )
    result = run_chat(payload, [], llm=llm)

    assert len(result.actions) == 1
    action = result.actions[0]
    assert action.type == "createOrderDraft"
    assert action.requiresConfirm is True
    assert action.contextVersion == "p1:c12:3"
    assert action.payload["quantity"] == 500
    assert action.payload["unitPrice"] is None
    assert action.id.startswith("act_")
    assert result.state_patch == {}


def test_order_draft_rejects_unsourced_quantity():
    payload = make_payload(role="sales", message="客户 c-12 要下单，产品 p-1")
    llm = FakeLLM(
        [
            tool_response(
                "propose_action",
                {
                    "type": "createOrderDraft",
                    "payload": {
                        "productId": "p-1",
                        "customerId": "c-12",
                        "quantity": 999,
                    },
                },
            ),
            text_response("数量需要你确认。"),
        ]
    )
    result = run_chat(payload, [], llm=llm)

    assert result.actions == []
    assert any("缺少来源" in warning for warning in result.warnings)


def test_order_draft_rejects_date_without_year():
    payload = make_payload(
        role="sales",
        message="客户 c-12 要 500 件，12月20日前到",
    )
    llm = FakeLLM(
        [
            tool_response(
                "propose_action",
                {
                    "type": "createOrderDraft",
                    "payload": {
                        "productId": "p-1",
                        "customerId": "c-12",
                        "quantity": 500,
                        "deliveryDate": "2026-12-20",
                    },
                },
            ),
            text_response("交货是哪一年？"),
        ]
    )
    result = run_chat(payload, [], llm=llm)

    assert result.actions == []
    assert any("deliveryDate" in warning for warning in result.warnings)


def test_order_draft_accepts_fully_sourced_date():
    payload = make_payload(
        role="sales",
        message="客户 c-12 要 500 件，2026年12月20日交货",
    )
    llm = FakeLLM(
        [
            tool_response(
                "propose_action",
                {
                    "type": "createOrderDraft",
                    "payload": {
                        "productId": "p-1",
                        "customerId": "c-12",
                        "quantity": 500,
                        "deliveryDate": "2026-12-20",
                    },
                },
            ),
            text_response("日期已记下。"),
        ]
    )
    result = run_chat(payload, [], llm=llm)

    assert len(result.actions) == 1
    assert result.actions[0].payload["deliveryDate"] == "2026-12-20"


def test_preview_patch_is_planner_only():
    action = {
        "type": "previewPatch",
        "label": "改成两万",
        "payload": {"profile": {"budget": 20000}},
    }
    payload = make_payload(message="预算改成两万")

    planner_llm = FakeLLM([tool_response("propose_action", action), text_response("好的。")])
    planner_result = run_chat(payload, [], llm=planner_llm)
    assert len(planner_result.actions) == 1
    assert planner_result.actions[0].requiresConfirm is True

    sales_payload = make_payload(message="预算改成两万", role="sales")
    sales_llm = FakeLLM([tool_response("propose_action", action), text_response("我不能改。")])
    sales_result = run_chat(sales_payload, [], llm=sales_llm)
    assert sales_result.actions == []
    assert any("不能提议动作" in warning for warning in sales_result.warnings)


def test_mode_reason_is_set_on_degrade_paths():
    not_configured = run_chat(make_payload(), [], llm=None)
    assert not_configured.mode_reason == "not_configured"

    timeout = run_chat(make_payload(), [], llm=FakeLLM([TimeoutError("slow")]))
    assert timeout.mode_reason == "llm_timeout"

    rate_limit = HTTPError("https://api.example.com", 429, "Too Many Requests", None, None)
    limited = run_chat(make_payload(), [], llm=FakeLLM([rate_limit]))
    assert limited.mode_reason == "llm_rate_limit"

    empty = run_chat(make_payload(), [], llm=FakeLLM([{"choices": []}]))
    assert empty.mode_reason == "llm_empty"

    plain = run_chat(make_payload(), [], llm=FakeLLM([RuntimeError("boom")]))
    assert plain.mode_reason == "llm_exception"


def test_online_response_has_no_mode_reason_and_empty_actions():
    llm = FakeLLM([text_response("你好。")])
    result = run_chat(make_payload(), [], llm=llm)

    assert result.mode == "online"
    assert result.mode_reason is None
    assert result.actions == []


def test_selection_explanation_is_rendered_compactly():
    payload = make_payload(
        facts={
            "selectionExplanation": {
                "ruleVersion": "marketScore/v1",
                "markets": [
                    {
                        "marketId": "DE",
                        "total": 82,
                        "factors": [
                            {"key": "base", "label": "基础分", "delta": 65},
                            {"key": "region_match", "label": "地域匹配", "delta": 12},
                        ],
                        "hits": ["地域匹配"],
                    }
                ],
                "category": {
                    "categoryId": "pet-leash",
                    "keep": True,
                    "primary": "R03",
                    "allHits": [
                        {"ruleId": "R03", "severity": "hard", "decision": "exclude"}
                    ],
                },
            }
        }
    )
    messages = build_messages(payload, [])
    content = messages[1]["content"]

    assert "市场 DE：82 分" in content
    assert "地域匹配+12" in content
    assert "品类 pet-leash：保留" in content
    # 原始 JSON 键不应整段塞进上下文
    assert '"selectionExplanation"' not in content


def test_order_draft_year_must_come_from_user_message():
    # state 里带 2026 的时间戳，不能成为“替用户补年份”的依据。
    payload = make_payload(
        role="sales",
        message="客户 c-12 要 500 件，12月20日前到",
        state={
            "decisions": [
                {"at": "2026-12-04T15:00:00+08:00", "key": "market", "value": "DE"}
            ]
        },
    )
    llm = FakeLLM(
        [
            tool_response(
                "propose_action",
                {
                    "type": "createOrderDraft",
                    "payload": {
                        "productId": "p-1",
                        "customerId": "c-12",
                        "quantity": 500,
                        "deliveryDate": "2026-12-20",
                    },
                },
            ),
            text_response("交货是哪一年？"),
        ]
    )
    result = run_chat(payload, [], llm=llm)

    assert result.actions == []
    assert any("deliveryDate" in warning for warning in result.warnings)


def test_selection_explanation_supports_frontend_shape():
    payload = make_payload(
        facts={
            "selectionExplanation": {
                "ruleVersion": "v3-market-1",
                "currentProductId": "prod-primary",
                "topMarkets": [
                    {
                        "id": "DE",
                        "name": "德国",
                        "score": 82,
                        "reason": "认证可控",
                        "factors": ["基础分+65", "地域匹配+12"],
                    }
                ],
                "categoryHits": ["R03:认证成本高"],
            }
        }
    )
    content = build_messages(payload, [])[1]["content"]

    assert "市场 德国：82 分" in content
    assert "基础分+65" in content
    assert "品类命中：R03:认证成本高" in content


def test_sales_can_propose_create_customer():
    llm = FakeLLM(
        [
            tool_response(
                "propose_action",
                {
                    "type": "createCustomer",
                    "label": "新建客户",
                    "payload": {"name": "PawCraft", "country": "德国"},
                },
            ),
            text_response("客户候选已生成。"),
        ]
    )
    result = run_chat(make_payload(role="sales"), [], llm=llm)

    assert len(result.actions) == 1
    assert result.actions[0].type == "createCustomer"
    assert result.actions[0].requiresConfirm is True
    assert result.state_patch == {}


def test_legal_role_is_read_only_and_can_open_entities():
    llm = FakeLLM(
        [
            tool_response(
                "propose_action",
                {
                    "type": "openEntity",
                    "label": "查看订单",
                    "target": {"entityType": "order", "entityId": "o-1"},
                },
            ),
            text_response("先看付款凭证。"),
        ]
    )
    result = run_chat(make_payload(role="legal"), [], llm=llm)

    assert len(result.actions) == 1
    assert result.actions[0].type == "openEntity"
    assert result.state_patch == {}


def test_memory_excerpts_are_rendered_with_sources():
    payload = make_payload(
        role="legal",
        facts={
            "memoryExcerpts": [
                {
                    "id": "order:o-1",
                    "sourceType": "order",
                    "sourceId": "o-1",
                    "at": "2026-12-06T18:00:00+08:00",
                    "snippet": "订单 o-1 条款 T/T 30% 定金",
                }
            ]
        },
    )
    content = build_messages(payload, [])[1]["content"]

    assert "项目记忆摘录" in content
    assert "[order o-1" in content
    assert "T/T 30% 定金" in content
    assert '"memoryExcerpts"' not in content


def test_unsourced_monthly_budget_is_dropped():
    payload = make_payload(message="每月投入三千元")
    llm = FakeLLM(
        [
            tool_response(
                "update_profile",
                {"monthlyBudget": 3000, "cashReserve": 99999},
            ),
            text_response("记下了。"),
        ]
    )
    result = run_chat(payload, [], llm=llm)

    assert result.state_patch.get("profile", {}).get("monthlyBudget") == 3000
    assert "cashReserve" not in result.state_patch.get("profile", {})
    assert any("资金" in warning for warning in result.warnings)


def test_empty_body_with_valid_action_stays_online_and_keeps_action():
    llm = FakeLLM(
        [
            tool_response(
                "propose_action",
                {
                    "type": "createCustomer",
                    "label": "新建客户",
                    "payload": {"name": "PawCraft"},
                },
            ),
            text_response(""),
        ]
    )
    result = run_chat(make_payload(role="sales"), [], llm=llm)

    assert result.mode == "online"
    assert "核对" in result.reply
    assert len(result.actions) == 1
    assert result.actions[0].type == "createCustomer"


def test_empty_body_without_business_output_degrades_with_llm_empty():
    llm = FakeLLM([text_response("")])
    result = run_chat(make_payload(), [], llm=llm)

    assert result.mode == "offline"
    assert result.mode_reason == "llm_empty"
    assert result.actions == []
