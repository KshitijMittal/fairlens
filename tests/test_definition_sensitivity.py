"""Definition stress test: plausible alternative definitions under the same seed."""
from pathlib import Path

from app.services import engine

SAMPLES = Path(__file__).resolve().parents[1] / "samples"


def test_binary_without_age_banding_has_no_variants(scholarship_result):
    sensitivity = scholarship_result["definition_sensitivity"]
    assert sensitivity["status"] == "no_variants"
    assert sensitivity["reason"] is None
    assert sensitivity["tested"] == 0
    assert sensitivity["variants"] == []
    assert sensitivity["sentence"].startswith("No plausible alternative definition")


def test_wider_age_bands_run_when_primary_bands_age(loans_result):
    raw = (SAMPLES / "loan_approvals.csv").read_bytes()
    result = engine.run(raw, "loan_approvals.csv",
                        confirmations={"outcome": "decision", "positive": "approved",
                                       "group": "gender", "age_banding": True})
    sensitivity = result["definition_sensitivity"]
    assert sensitivity["status"] == "tested"
    assert sensitivity["tested"] == 1
    assert sensitivity["holds"] in (True, False)
    variant = sensitivity["variants"][0]
    assert variant["kind"] == "wider_age_bands"
    assert variant["definition"] == {"age_band_width": 20}
    assert variant["label"] == "20-year age bands"
    assert "20-year bands" in variant["description"]
    assert set(variant["states"]) == {"C1", "C2", "C3", "C4", "C5"}
    assert variant["same_verdict"] == (variant["verdict"] == result["verdict"])
    assert variant["sentence"].startswith("20-year age bands:")


def test_multi_value_outcome_tests_up_to_two_alternative_positive_labels():
    rng_rows = ["group,outcome,amount"]
    outcomes = ["awarded", "waitlisted", "rejected"]
    for i in range(360):
        group = "a" if i % 2 else "b"
        outcome = outcomes[i % 3]
        if i % 5 == 0 and outcome == "rejected":
            outcome = "waitlisted"
        rng_rows.append(f"{group},{outcome},{i}")
    raw = ("\n".join(rng_rows) + "\n").encode()
    conf = {"outcome": "outcome", "positive": "awarded", "group": "group"}
    first = engine.run(raw, "multi.csv", confirmations=conf)
    sensitivity = first["definition_sensitivity"]
    assert sensitivity["status"] == "tested"
    assert sensitivity["tested"] == 2
    assert [v["kind"] for v in sensitivity["variants"]] == [
        "positive_label", "positive_label"]
    alternatives = {v["definition"]["positive_value"] for v in sensitivity["variants"]}
    assert alternatives <= {"waitlisted", "rejected"}
    assert "awarded" not in alternatives
    for variant in sensitivity["variants"]:
        assert variant["label"].startswith("Positive outcome ")
        assert variant["description"].startswith("Treat ")
        assert set(variant["states"]) == {"C1", "C2", "C3", "C4", "C5"}

    second = engine.run(raw, "multi.csv", confirmations=conf)
    assert second["definition_sensitivity"] == sensitivity
    assert second["stress"] == first["stress"]


def test_changed_verdict_sets_the_callout():
    rows = ["group,outcome,score"]
    for group, counts in (("a", {"yes": 250, "maybe": 300, "no": 450}),
                          ("b", {"yes": 650, "maybe": 300, "no": 50})):
        index = 0
        for outcome, count in counts.items():
            for _ in range(count):
                score = (10 if outcome == "maybe" else 0) + index % 5
                rows.append(f"{group},{outcome},{score}")
                index += 1
    raw = ("\n".join(rows) + "\n").encode()
    result = engine.run(raw, "multi.csv",
                        confirmations={"outcome": "outcome", "positive": "yes",
                                       "group": "group"})
    assert result["verdict"] == "fail"
    sensitivity = result["definition_sensitivity"]
    assert sensitivity["status"] == "tested"
    assert sensitivity["holds"] is False
    assert sensitivity["changed_verdicts"] >= 1
    assert sensitivity["callout"] == "Your verdict depends on how the question is defined."
    assert sensitivity["sentence"].startswith("The verdict changes under")
    changed = [v for v in sensitivity["variants"] if not v["same_verdict"]]
    assert changed and changed[0]["verdict"] != "fail"
    assert "primary: Fail" in changed[0]["sentence"]


def test_large_files_skip_definition_sensitivity_with_a_note(monkeypatch):
    monkeypatch.setattr(engine, "SENSITIVITY_MAX_ROWS", 100)
    raw = (SAMPLES / "loan_approvals.csv").read_bytes()
    result = engine.run(raw, "loan_approvals.csv",
                        confirmations={"outcome": "decision", "positive": "approved",
                                       "group": "gender", "age_banding": True})
    sensitivity = result["definition_sensitivity"]
    assert sensitivity["status"] == "skipped"
    assert sensitivity["reason"] == "file_too_large"
    assert sensitivity["variants"] == []
    assert "skipped" in sensitivity["sentence"]
    assert result["verdict"] == "fail"


def test_disabling_stress_and_sensitivity_is_supported_for_repairs(loans_result):
    raw = (SAMPLES / "loan_approvals.csv").read_bytes()
    result = engine.run(raw, "loan_approvals.csv",
                        confirmations={"outcome": "decision", "positive": "approved",
                                       "group": "gender"},
                        with_stress=False, with_sensitivity=False)
    assert result["stress"] is None
    assert result["definition_sensitivity"] is None
    assert result["verdict"] == loans_result["verdict"]
    assert [c["value"] for c in result["checks"]] == [
        c["value"] for c in loans_result["checks"]]
