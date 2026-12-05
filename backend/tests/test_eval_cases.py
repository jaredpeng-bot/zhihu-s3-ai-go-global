"""把 eval/cases.json 的 11 条 case 接进 pytest。

这样改 runtime/tools/guardrails 后，CI 会自动跑一遍产品级路径；
不用记着单独执行 eval/run_cases.py。
"""

import pytest

from app.agent.eval_runner import load_cases, run_case

CASES = load_cases()


@pytest.mark.parametrize("case", CASES, ids=[case["id"] for case in CASES])
def test_offline_case(case):
    result = run_case(case, "offline")
    assert result.passed, result.failures
