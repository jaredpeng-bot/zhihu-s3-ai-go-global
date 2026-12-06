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


def make_payload(message="我想做德国市场", state=None, role="planner", step=1):
    return ChatRequest(
        role=role,
        step=step,
        message=message,
        state=state or {},
        facts={},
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
    assert any("预算" in warning for warning in result.warnings)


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
