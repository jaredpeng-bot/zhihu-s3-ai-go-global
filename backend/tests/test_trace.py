"""第 6 讲的验收：trace 写 JSONL，且 run_chat 真的落了事件。"""

import json

from app.agent.eval_runner import ScriptedLLM
from app.agent.runtime import run_chat
from app.agent.trace import Trace
from app.models import ChatRequest


def test_trace_writes_jsonl(tmp_path):
    path = tmp_path / "trace.jsonl"
    trace = Trace(path=path, enabled=True)

    trace.event("request", role="planner", message="hi")
    trace.event("final", mode="online", warnings=[])

    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
    assert [row["event"] for row in rows] == ["request", "final"]
    assert rows[0]["trace_id"] == trace.trace_id
    assert rows[0]["message"] == "hi"
    assert "ts" in rows[0]


def test_trace_disabled_writes_nothing(tmp_path):
    path = tmp_path / "none.jsonl"
    trace = Trace(path=path, enabled=False)

    trace.event("request", role="planner")

    assert not path.exists()


def test_run_chat_writes_trace(tmp_path):
    path = tmp_path / "run.jsonl"
    trace = Trace(path=path, enabled=True)
    llm = ScriptedLLM(
        [
            {
                "type": "tool",
                "name": "select_market",
                "args": {"marketId": "DE"},
                "call_id": "c1",
            },
            {"type": "text", "content": "好。"},
        ]
    )
    payload = ChatRequest(
        role="planner",
        step=2,
        message="德国",
        state={},
        facts={},
        history=[],
    )

    result = run_chat(payload, [], llm=llm, trace=trace)

    assert result.state_patch == {"marketId": "DE"}
    events = [
        json.loads(line)["event"]
        for line in path.read_text(encoding="utf-8").splitlines()
    ]
    assert "request" in events
    assert "iteration" in events
    assert "llm_response" in events
    assert "tool_result" in events
    assert "guardrails" in events
    assert "final" in events
