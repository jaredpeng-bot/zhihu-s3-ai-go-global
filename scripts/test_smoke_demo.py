from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from smoke_demo import SmokeRunner


class SmokeTests(unittest.TestCase):
    def setUp(self):
        self.runner = SmokeRunner("http://testserver", expect_offline=True)

    def test_health_contract(self):
        payload = {
            "ok": True,
            "db": "ok",
            "llm": "offline",
            "knowledge_items": 27,
            "version": "2026-12-04",
            "time": "2026-12-05T16:00:00+08:00",
        }
        with patch.object(self.runner, "request", return_value=payload):
            detail = self.runner.health()
        self.assertIn("knowledge_items=27", detail)

    def test_health_rejects_empty_knowledge_by_default(self):
        payload = {
            "ok": True,
            "db": "ok",
            "llm": "offline",
            "knowledge_items": 0,
            "version": "2026-12-04",
            "time": "2026-12-05T16:00:00+08:00",
        }
        with (
            patch.object(self.runner, "request", return_value=payload),
            self.assertRaisesRegex(AssertionError, "knowledge_items is zero"),
        ):
            self.runner.health()

    def test_offline_chat_contract(self):
        payload = {
            "reply": "当前是离线规则模式。",
            "state_patch": {},
            "citations": [],
            "warnings": ["当前为离线规则模式，未调用模型"],
            "mode": "offline",
        }
        with patch.object(self.runner, "request", return_value=payload):
            detail = self.runner.planner_chat()
        self.assertIn("mode=offline", detail)

    def test_chat_rejects_forbidden_promise(self):
        payload = {
            "reply": "保证出单",
            "state_patch": {},
            "citations": [],
            "warnings": [],
            "mode": "offline",
        }
        with (
            patch.object(self.runner, "request", return_value=payload),
            self.assertRaisesRegex(AssertionError, "forbidden promise"),
        ):
            self.runner.planner_chat()

    def test_knowledge_contract(self):
        payload = {
            "items": [
                {
                    "id": "zh-0001",
                    "title": "真实标题",
                    "url": "https://www.zhihu.com/question/123",
                    "date": "2026-12-01",
                    "grade": "C",
                }
            ]
        }
        with patch.object(self.runner, "request", return_value=payload):
            detail = self.runner.knowledge()
        self.assertEqual(detail, "items=1")


if __name__ == "__main__":
    unittest.main()
