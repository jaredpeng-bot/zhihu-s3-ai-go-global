"""Run with: python -m pytest app/rag/test_retrieval.py -q."""

import json

import pytest

from app import knowledge


@pytest.fixture(autouse=True)
def restore_index():
    yield
    knowledge.reload()


def load(tmp_path, rows):
    path = tmp_path / "knowledge.json"
    path.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    knowledge.reload(path)


def row(index, market="DE", category="pet-leash"):
    return {
        "id": str(index), "title": "宠物认证 REACH", "snippet": "核实合规要求",
        "url": "https://www.zhihu.com/question/1", "marketId": market,
        "categoryId": category, "date": "2026-12-04", "grade": "C",
    }


def test_common_term_still_matches_after_filter(tmp_path):
    load(tmp_path, [row(0), *[row(i, "US") for i in range(1, 12)]])
    hits = knowledge.search("REACH", market_id="DE", category_id="pet-leash")
    assert len(hits) == 1
    assert hits[0]["id"] == "0"
    assert hits[0]["score"] > 0


def test_category_and_empty_matches(tmp_path):
    load(tmp_path, [row(0), row(1, category="storage")])
    assert knowledge.search("REACH", category_id="storage")[0]["id"] == "1"
    assert knowledge.search("unrelated") == []
    assert knowledge.search("") == []
    assert knowledge.search("REACH", market_id="JP") == []
    assert knowledge.search("REACH", top_k=0) == []


def test_invalid_sources_are_skipped(tmp_path):
    rows = [
        row(0), {**row(1), "title": "  "}, {**row(2), "url": "javascript:alert(1)"},
        {**row(3), "url": "https://[invalid"},
    ]
    load(tmp_path, rows)
    assert [hit["id"] for hit in knowledge.search("REACH")] == ["0"]


def test_chinese_bigrams_do_not_cross_words():
    assert "国宠" not in knowledge._tokens("德国 宠物")
    assert "德国" in knowledge._tokens("德国 宠物")


def test_broken_data_fails_closed(tmp_path):
    path = tmp_path / "broken.json"
    path.write_text("{broken", encoding="utf-8")
    assert knowledge.reload(path) == 0
    assert knowledge.search("REACH") == []
