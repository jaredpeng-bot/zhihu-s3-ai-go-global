"""第 1 讲的验收：update_profile 的 8 条行为。

用法（PowerShell）：
    cd D:\\知乎黑客松_出海\\04_开发\\backend
    python -m pytest tests/test_tools.py -q

现在跑应该是 8 failed（NotImplementedError）；把 tools.py 第 3 节的
TODO 写完后，再跑应该 8 passed。测试不要改，改实现。
"""

from app.agent.tools import update_profile


# ① 正常预算：50000.0 应该被规整成整数 50000，而不是 50000.0
def test_accepts_valid_budget():
    result = update_profile({"budget": 50000.0})
    assert result.ok is True
    assert result.patch == {"profile": {"budget": 50000}}
    assert result.error is None


# ② 只改时间、不带 budget 也应该合法：这是增量更新，不是整份覆盖
def test_accepts_partial_update_without_budget():
    result = update_profile({"time": "part"})
    assert result.ok is True
    assert result.patch == {"profile": {"time": "part"}}


# ③ 什么都没给：没有可更新的字段，应该失败
#    （讲义里写的“缺 budget”，落到代码就是空参数；只改 time 是合法的）
def test_rejects_empty_args():
    result = update_profile({})
    assert result.ok is False
    assert "没有可更新" in result.error
    assert result.patch == {}


# ④ 预算是负数：金额不合法
def test_rejects_negative_budget():
    result = update_profile({"budget": -1})
    assert result.ok is False
    assert "budget" in result.error
    assert result.patch == {}


# ⑤ time 不在枚举里
def test_rejects_unknown_time():
    result = update_profile({"time": "sometimes"})
    assert result.ok is False
    assert "time" in result.error


# ⑥ risk 不在枚举里（前端的取值是 low/mid/high，没有 aggressive）
def test_rejects_unknown_risk():
    result = update_profile({"risk": "aggressive"})
    assert result.ok is False
    assert "risk" in result.error


# ⑦ 模型多传一个 age：忽略它，不要让整次调用失败
def test_ignores_unknown_field():
    result = update_profile({"budget": 50000, "age": 30})
    assert result.ok is True
    assert result.patch == {"profile": {"budget": 50000}}
    assert "age" not in result.patch["profile"]


# ⑧ Python 里 isinstance(True, int) 是 True；预算传布尔值必须被拦住
def test_rejects_bool_budget():
    result = update_profile({"budget": True})
    assert result.ok is False
    assert "budget" in result.error
