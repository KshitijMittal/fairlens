"""Every sentence the UI renders verbatim. Copy source: UI_UX.md 7.1-7.6 (S6, F4-AC6)."""

LEAD = {
    "fail": {
        "word": "FAIL",
        "headline": "This data would teach a model to treat people unequally.",
        "consequence": "One or more of the five checks failed. Training on this data as it is "
        "would reproduce the disparity the data already contains.",
    },
    "warn": {
        "word": "WARN",
        "headline": "This data is usable, but there is something you should read first.",
        "consequence": "No check failed, and at least one is close enough to the line to be worth "
        "understanding before you train.",
    },
    "inconclusive": {
        "word": "INCONCLUSIVE",
        "headline": "There is not enough here to judge.",
        "consequence": "One or more checks could not be decided honestly. That is a finding about "
        "the data, not a failure of the analysis.",
    },
    "pass": {
        "word": "PASS",
        "headline": "All five checks passed.",
        "consequence": "No group is treated substantially differently in this data by these five "
        "measures. That is not a guarantee of fairness in every sense — the limits are "
        "explained in the method.",
    },
}

CHECK_NAMES = {
    "C1": "Historical disparity",
    "C2": "Model disparity",
    "C3": "Amplification",
    "C4": "Equal opportunity",
    "C5": "Sample adequacy",
}

CHECK_SENTENCES = {
    "C1": {
        "problem": "The decisions already in your data do not treat these groups equally.",
        "pass": "The decisions already in your data treat these groups about equally.",
    },
    "C2": {
        "problem": "A model trained on this data would not treat them equally either.",
        "pass": "A model trained on this data would treat them about equally.",
    },
    "C4": {
        "problem": "People with similar qualifications are not recognised at the same rate.",
        "pass": "People with similar qualifications are recognised at about the same rate.",
    },
    "C5": {
        "problem": "There are not enough rows in each group for these numbers to be worth reading.",
        "pass": "There are enough rows in each group for these numbers to be worth reading.",
    },
}

CHECK_METHODS = {
    "C1": "Ratio of the lower group's selection rate to the higher, 95% bootstrap interval.",
    "C2": "The same ratio on out-of-fold model predictions, 95% bootstrap interval.",
    "C3": "Change in the selection-rate gap between the recorded and model rates.",
    "C4": "Largest difference in true-positive rate between the groups.",
    "C5": "Largest 95% bootstrap half-width among the per-group selection rates.",
}

AMPLIFICATION = {
    "wider": {
        "headline": "The model makes the gap wider.",
        "detail": "Your data already shows a {gap_pts}-point gap between {g_high} and {g_low}. "
        "A model trained on it widens that gap to {model_gap_pts} points. "
        "It learned the pattern and pushed harder than the data did.",
    },
    "same": {
        "headline": "The model keeps the gap where it already is.",
        "detail": "Your data shows a {gap_pts}-point gap between {g_high} and {g_low}. "
        "A model trained on it shows {model_gap_pts} points. It reproduced the pattern without "
        "adding to it — which means removing the disparity means fixing the data, not the model.",
    },
    "narrower": {
        "headline": "The model narrows the gap.",
        "detail": "Your data shows a {gap_pts}-point gap between {g_high} and {g_low}. "
        "A model trained on it shows {model_gap_pts} points. The disparity is smaller than the "
        "one the data already contains — but it has not disappeared.",
    },
}

INCONCLUSIVE_REASONS = {
    "group_too_small": "Group too small",
    "interval_too_wide": "Interval too wide",
    "no_positives": "No positives",
    "no_negatives": "No negatives",
}

LOG_LINES = [
    "Reading your file…",
    "Cleaning the data…",
    "Training a model on your data…",
    "Training fold {fold} of {folds}…",
    "Checking the groups…",
    "Measuring what drove the decisions…",
    "Writing the report…",
]

PRIVACY_LINE = (
    "We processed your file in memory and did not keep it. What is saved is the numbers "
    "on this page — and deleting your account removes them."
)

DISCLAIMER = (
    "These limits are our defaults, based on the common 80% rule. They are not a legal "
    "determination."
)

STATE_WORDS = {"fail": "Fail", "warn": "Warn", "inconclusive": "Inconclusive", "pass": "Pass"}

STRESS_METHOD = (
    "Bootstrap from the analysed rows; each resample re-applies thresholds and group-size "
    "rules. Interval-width rules are not re-estimated inside each resample."
)
STRESS_GUARDRAIL = (
    "A stress check describes how stable the verdict is. It is not guidance for editing "
    "records."
)
STRESS_ASSUMPTION = (
    "Add-only: records with the positive outcome are added to lower-rate groups; remaining "
    "groups are unchanged."
)
SENSITIVITY_NOTE = (
    "Alternative definitions are hypothetical re-analyses of your data under the same seed and "
    "thresholds. They do not change your primary verdict."
)
SENSITIVITY_CALLOUT = "Your verdict depends on how the question is defined."
SENSITIVITY_SKIPPED = {
    "no_variants": "No plausible alternative definition was available for this dataset.",
    "file_too_large": "This file is too large for the alternative-definition check, which was "
                      "skipped to keep the run fast.",
    "unavailable": "The alternative-definition check could not be completed; the primary verdict "
                   "is unaffected.",
}


def stability_sentence(rate: float, verdict: str) -> str:
    return (f"{round(rate * 100)}% of resamples give the same verdict: "
            f"{STATE_WORDS[verdict]}.")


def margin_sentence(code: str, name: str, distance: float, next_state: str,
                    kind: str = "metric") -> str:
    if kind == "rows":
        return (f"Check {code} ({name}) needs {int(distance):,} more rows to reach "
                f"{STATE_WORDS[next_state]}.")
    return f"Check {code} ({name}) is {distance:.3f} from the {STATE_WORDS[next_state]} line."


def closest_sentence(code: str, name: str, distance: float, next_state: str,
                     kind: str = "metric") -> str:
    if kind == "rows":
        return (f"The closest line is {code} ({name}): {int(distance):,} more rows would reach "
                f"{STATE_WORDS[next_state]}.")
    return (f"The closest line is {code} ({name}): {distance:.3f} from "
            f"{STATE_WORDS[next_state]}.")


def flip_sentence(targets: list[dict], positive: str, state: str) -> str:
    if state == "pass":
        return ("The recorded-outcome check already passes; adding favorable records cannot "
                "move it further.")
    if state not in ("fail", "warn"):
        return "The recorded-outcome check could not be judged, so there is no threshold margin."
    if not targets:
        return "Adding favorable records would not move the recorded-outcome check across a line."
    chunks = []
    for target in targets:
        breakdown = "; ".join(
            f"{_display_group(row['group'])} +{row['add_positive_rows']:,}"
            for row in target["by_group"])
        chunks.append(
            f"At least {target['add_positive_rows']:,} more records with the positive outcome "
            f"\"{positive}\" ({breakdown}) would move C1 to {STATE_WORDS[target['state']]}.")
    return " ".join(chunks)


def sample_adequacy_sentence(shortfalls: list[dict], state: str) -> str:
    if state == "pass" and not shortfalls:
        return "The sample-adequacy check already passes; adding rows cannot move it further."
    if shortfalls:
        total = sum(row["need_rows"] for row in shortfalls)
        parts = ", ".join(
            f"{_display_group(row['group'])} +{row['need_rows']:,} (has {row['have']:,})"
            for row in shortfalls)
        return (f"At least {total:,} more rows would bring every group to 100: {parts}. "
                "C5 also needs the interval half-width at or below 0.05 before it can pass.")
    return ("Every group already has at least 100 rows; C5 needs the interval half-width to "
            "narrow to 0.05, which takes more rows.")


def sensitivity_variant_label(kind: str, alternative: str | None = None,
                              width: int | None = None) -> str:
    if kind == "positive_label":
        return f'Positive outcome "{alternative}"'
    return f"{width}-year age bands"


def sensitivity_variant_description(kind: str, column: str, primary: str,
                                    alternative: str | None = None,
                                    width: int | None = None) -> str:
    if kind == "positive_label":
        return (f'Treat "{alternative}" in {column} as the positive outcome instead of '
                f'"{primary}".')
    return f"Group {column} into {width}-year bands instead of 10-year bands."


def sensitivity_variant_sentence(label: str, verdict: str, primary_verdict: str,
                                 changed_checks: list[dict]) -> str:
    if verdict == primary_verdict and not changed_checks:
        return f"{label}: {STATE_WORDS[verdict]}, the same as the primary verdict."
    if verdict == primary_verdict:
        changes = "; ".join(f"{row['code']} {STATE_WORDS[row['from']]} → {STATE_WORDS[row['to']]}"
                            for row in changed_checks)
        return (f"{label}: {STATE_WORDS[verdict]}, the same as the primary verdict. "
                f"Changed checks: {changes}.")
    changes = "; ".join(f"{row['code']} {STATE_WORDS[row['from']]} → {STATE_WORDS[row['to']]}"
                        for row in changed_checks)
    suffix = f" Changed checks: {changes}." if changes else ""
    return (f"{label}: {STATE_WORDS[verdict]} (primary: {STATE_WORDS[primary_verdict]})."
            f"{suffix}")


def sensitivity_sentence(tested: int, holds: bool | None, changed_verdicts: int,
                         changed_states: int) -> str:
    if tested == 0:
        return SENSITIVITY_SKIPPED["no_variants"]
    plural = "definition" if tested == 1 else "definitions"
    if holds:
        if changed_states:
            return (f"The verdict holds under all {tested} alternative {plural} tested, though "
                    "at least one check state changed.")
        return f"The verdict holds under all {tested} alternative {plural} tested."
    if changed_verdicts >= tested:
        if tested == 1:
            return f"The verdict changes under the alternative {plural} tested."
        return f"The verdict changes under all {tested} alternative definitions tested."
    return (f"The verdict changes under {changed_verdicts} of the {tested} alternative "
            f"definitions tested.")


_DISPLAY_GROUPS = {"female": "women", "male": "men", "group_a": "group a", "group_b": "group b"}


def _display_group(label: str) -> str:
    return _DISPLAY_GROUPS.get(label, label.replace("_", " ").lower())


def affected_sentence(group: str, rate: float, other: str, other_rate: float,
                      gap_pts: int, ci_low_pts: int, ci_high_pts: int, verb: str) -> str:
    return (
        f"For {_display_group(group)}: {round(rate * 100)}% {verb}; "
        f"for {_display_group(other)}: {round(other_rate * 100)}% — a {gap_pts}-point gap "
        f"(95% CI {ci_low_pts}–{ci_high_pts})."
    )


def amplification_detail(form: str, positive_verb: str, g_high: str, g_low: str,
                         gap_pts: int, model_gap_pts: int) -> str:
    body = AMPLIFICATION[form]["detail"]
    return body.format(gap_pts=gap_pts, model_gap_pts=model_gap_pts,
                       g_high=_display_group(g_high), g_low=_display_group(g_low),
                       verb=positive_verb)


def template_narrative(verdict: str, g_high: str, g_low: str, gap_pts: int,
                       positive: str, outcome_column: str) -> str:
    high, low = _display_group(g_high), _display_group(g_low)
    recorded = outcome_column.replace("_", " ")
    if verdict == "pass":
        return (
            f"This dataset was checked for five kinds of disparity and passed all five. "
            f"The {recorded} recorded here are distributed about evenly across "
            f"{high} and {low} — a gap of {gap_pts} percentage points, within the "
            f"tolerance of the common 80% rule. A model trained on this data as it is would "
            f"learn no material group-based pattern. "
            f"This is a template report: it states the measured numbers and nothing else."
        )
    if verdict == "fail":
        return (
            f"This dataset would teach a model to treat {low} unequally. "
            f"The recorded {recorded} values show a {gap_pts}-percentage-point gap between "
            f"{high} and {low} in who was {positive}, and a model trained on this data "
            f"reproduces it. Repair options reweigh, resample or drop-proxy the file; each is "
            f"measured against the same protocol before anything is recommended. "
            f"This is a template report: it states the measured numbers and nothing else."
        )
    if verdict == "warn":
        return (
            f"This dataset is close to even but not there. The {recorded} values recorded here "
            f"show a {gap_pts}-percentage-point gap between {high} and {low} in who was "
            f"{positive}. No check failed outright, which is why the verdict is a warning: read "
            f"the checks, then decide whether to train, repair the data, or collect more rows. "
            f"This is a template report: it states the measured numbers and nothing else."
        )
    return (
        f"There is not enough data here to judge some checks honestly. "
        f"This is a finding about the data, not a failure of the analysis: with the groups as "
        f"small as they are, no defensible verdict is possible. "
        f"This is a template report: it states the measured numbers and nothing else."
    )
