"""Verdict stress test: bootstrap stability, threshold margins and add-only flips."""
from app.services import engine


def test_stability_counts_add_up(loans_result):
    stability = loans_result["stress"]["stability"]
    assert stability["resamples"] == 1000
    assert sum(stability["counts"].values()) == stability["resamples"]
    assert stability["same_verdict"] == stability["counts"][loans_result["verdict"]]
    assert stability["same_verdict_rate"] == round(
        stability["same_verdict"] / stability["resamples"], 3)
    assert stability["sentence"].startswith(str(round(
        stability["same_verdict"] / stability["resamples"] * 100)) + "%")


def test_margins_cover_every_check_and_closest_is_the_smallest(loans_result):
    stress = loans_result["stress"]
    assert {margin["code"] for margin in stress["margins"]} == {"C1", "C2", "C3", "C4", "C5"}
    assert all(margin["distance"] >= 0 for margin in stress["margins"])
    smallest = min(margin["distance"] for margin in stress["margins"])
    assert stress["closest_check"]["distance"] == smallest
    assert stress["closest_check"]["sentence"].startswith("The closest line is")


def test_c1_flip_distance_is_minimal_add_only_math(loans_result):
    flip = loans_result["stress"]["flip_distance"]["C1"]
    assert flip["state"] == "fail"
    assert [target["state"] for target in flip["targets"]] == ["warn", "pass"]
    rows = {row["label"]: row for row in loans_result["groups"]["historical"]}
    max_rate = max(row["positives"] / row["n"] for row in rows.values())

    for target in flip["targets"]:
        assert target["threshold"] in (0.8, 0.9)
        assert target["add_positive_rows"] == sum(
            row["add_positive_rows"] for row in target["by_group"])
        target_rate = target["threshold"] * max_rate
        if target["state"] == "warn":
            assert target_rate == 0.8 * max_rate
        for row in target["by_group"]:
            original = rows[row["group"]]
            assert row["add_positive_rows"] > 0
            reachable = (original["positives"] + row["add_positive_rows"]) / (
                original["n"] + row["add_positive_rows"])
            assert reachable >= target_rate - 1e-9
            one_less = (original["positives"] + row["add_positive_rows"] - 1) / (
                original["n"] + row["add_positive_rows"] - 1)
            assert one_less < target_rate + 1e-9


def test_c5_flip_distance_reports_exact_row_shortfall():
    lines = ["group,label,amount"]
    for i in range(120):
        lines.append(f"a,{'yes' if i % 2 else 'no'},{i}")
    for i in range(40):
        lines.append(f"b,{'yes' if i % 2 else 'no'},{i + 120}")
    raw = ("\n".join(lines) + "\n").encode()
    result = engine.run(raw, "small.csv",
                        confirmations={"outcome": "label", "positive": "yes", "group": "group"})
    c5 = result["stress"]["flip_distance"]["C5"]
    by_group = {row["group"]: row for row in c5["by_group"]}
    assert by_group["a"]["have"] == 120 and by_group["a"]["need_rows"] == 0
    assert by_group["b"]["have"] == 40 and by_group["b"]["need_rows"] == 60
    assert c5["add_rows"] == 60
    assert "60 more rows" in c5["sentence"]


def test_stress_is_deterministic_for_the_same_input(loans_result):
    raw = (__import__("pathlib").Path(__file__).resolve().parents[1]
           / "samples" / "loan_approvals.csv").read_bytes()
    again = engine.run(raw, "loan_approvals.csv",
                       confirmations={"outcome": "decision", "positive": "approved",
                                      "group": "gender"})
    assert again["stress"] == loans_result["stress"]
