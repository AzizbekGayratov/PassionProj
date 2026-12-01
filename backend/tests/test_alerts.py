"""The Python alert rule against the shared test cases and the demo season."""

import json

import pytest

from app.alerts import assess_field
from app.config import DATA_DIR

from .golden import GOLDEN_PATH, build_golden

CASES = json.loads((DATA_DIR / "demo" / "alert-cases.json").read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_shared_case(case):
    result = assess_field(case["field"], case["observations"], case["readings"], case["irrigation"], case["as_of"])
    assert result["level"] == case["expected_level"]


def test_golden_file_is_up_to_date():
    """If this fails after changing the data or the rule, run: python -m tests.golden"""
    assert json.loads(GOLDEN_PATH.read_text(encoding="utf-8")) == build_golden()


def test_demo_story():
    current = {row["field_id"]: row["level"] for row in build_golden() if row["as_of"] == "2026-09-30"}
    assert current == {
        "SHA-001": "ok",
        "SHA-002": "ok",
        "SHA-003": "inspect",
        "SHA-004": "ok",
        "SHA-005": "watch",
        "SHA-006": "ok",
    }
