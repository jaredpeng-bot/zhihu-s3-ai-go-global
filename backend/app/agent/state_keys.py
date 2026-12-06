"""state_keys.py · /api/chat 允许写入的 ProjectState 顶层字段。

runtime 的补丁合并、动作预览（previewPatch）都从这里取同一份白名单，
避免两处各写一份、改一处漏一处。
"""

from __future__ import annotations

# 与 docs/02_CONTRACTS.md 第 4 节一致。
PATCH_KEYS = {
    "profile",
    "facts",
    "pending",
    "decisions",
    "marketId",
    "categoryId",
    "step",
}
