"""F6 repairs: deterministic outputs, the same seed, and the recommendation rule."""
from pathlib import Path

import numpy as np
import pytest

from app.services import repairs
from app.services.parsing import clean, read_csv

SAMPLES = Path(__file__).resolve().parents[1] / "samples"


def _parent():
    checks = [{"code": code, "state": "pass", "value": 0.95}
              for code in ("C1", "C2", "C3", "C4", "C5")]
    return {"checks": checks, "model_card": {"oof_accuracy": 0.80},
            "dataset": {"name": "x.csv", "is_sample": False, "sample": None},
            "confirmation": {"outcome": {"column": "decision", "positive_value": "approved"},
                             "groups": {"column": "gender"},
                             "age_banding": {"applied": False}},
            "seed": 7, "sampling": None}


def _after(states, accuracy=0.79):
    return {"states": states, "accuracy_after": accuracy}


@pytest.fixture(scope="session")
def loan_repairs(loans_result):
    raw = (SAMPLES / "loan_approvals.csv").read_bytes()
    frame, stats = clean(read_csv(raw)[0])
    return frame, repairs.run_all(raw, frame, stats, loans_result, ["purpose"])


def test_recommended_only_when_failing_check_passes_within_two_points():
    parent = _parent()
    parent["checks"][1]["state"] = "fail"
    assert repairs._recommended(parent, _after({"C2": "pass"})) is True
    assert repairs._recommended(parent, _after({"C2": "pass"}, accuracy=0.77)) is False
    assert repairs._recommended(parent, _after({"C2": "warn"})) is False
    assert repairs._recommended(_parent(), _after({"C2": "pass"})) is False


def test_all_three_reuse_the_parent_seed_and_skip_shap(loans_result, loan_repairs):
    _frame, rows = loan_repairs
    assert [row["strategy"] for row in rows] == ["reweigh", "resample", "drop_proxies"]
    for row in rows:
        assert row["payload"]["seed"] == loans_result["seed"]
        assert row["payload"]["influence"]["reason"] == "skipped"
        assert row["payload"]["stress"] is None
        assert row["payload"]["definition_sensitivity"] is None


def test_reweigh_adds_one_column_and_keeps_every_row(loans_result, loan_repairs):
    frame, rows = loan_repairs
    conf = repairs.confirmations_for(loans_result)
    weights = repairs._weights(frame, conf["outcome"], conf["positive"], conf["group"])
    reparsed, _ = read_csv(rows[0]["csv"])

    assert list(reparsed.columns) == list(frame.columns) + ["instance_weight"]
    assert len(reparsed) == len(frame)
    assert np.allclose(reparsed["instance_weight"].to_numpy(), weights)
    assert rows[0]["csv"].startswith(b"# ")
    assert b"not for production inference" in rows[0]["csv"].split(b"\n")[0]


def test_resample_keeps_columns_and_changes_the_mix(loan_repairs):
    frame, rows = loan_repairs
    row = rows[1]
    reparsed, _ = read_csv(row["csv"])

    assert list(reparsed.columns) == list(frame.columns)
    assert len(reparsed) <= len(frame) * repairs.MAX_ROWS_MULTIPLE
    assert row["changed_rows"] > 0  # duplicated and/or dropped rows, not a copy
    assert row["csv"].startswith(b"# ")


def test_resample_is_identical_on_a_second_run():
    raw = (SAMPLES / "scholarship.csv").read_bytes()
    frame, _stats = clean(read_csv(raw)[0])
    first, duplicates, dropped = repairs._resample(frame, "awarded", "yes", "region", 11)
    second, duplicates_two, dropped_two = repairs._resample(frame, "awarded", "yes", "region", 11)
    assert (duplicates, dropped) == (duplicates_two, dropped_two)
    assert repairs._csv(first, "x") == repairs._csv(second, "x")


def test_drop_proxies_removes_the_sensitive_column_and_the_selection(loan_repairs):
    row = loan_repairs[1][2]
    reparsed, _ = read_csv(row["csv"])

    assert "gender" not in reparsed.columns
    assert "purpose" not in reparsed.columns
    assert {"gender", "purpose"} <= set(row["dropped_columns"])
    assert "purpose" in row["summary"]
    assert row["payload"]["encoding"]["dropped"][-1]["reason"] == "dropped by repair"
