"""The analysis engine (F3, PRD 8). Deterministic end to end.

Parse -> clean -> encode -> 5-fold stratified OOF logistic regression ->
C1-C5 + per-group tables + bootstrap intervals -> verdict + AnalysisResult.
"""
import hashlib
import logging
import math
import time
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from pandas.api.types import is_numeric_dtype

from app.core import report_text, verdict as verdict_mod
from app.core.settings import (AGE_BAND_WIDTH, BOOTSTRAP_CONFIDENCE, BOOTSTRAP_RESAMPLES,
                               C5_MAX_RATE_HALF_WIDTH, C5_MIN_GROUP_ROWS, ENGINE_VERSION, FOLDS,
                               MIN_GROUP_ROWS, POSITIVE_RATE_THRESHOLD, RATIO_MAX_HALF_WIDTH,
                               SAMPLING_THRESHOLD, SENSITIVITY_MAX_ROWS, SENSITIVITY_MAX_VARIANTS,
                               THRESHOLDS, WIDER_AGE_BAND_WIDTH, derive_seed)
from app.services import parsing

ALPHA = (1 - BOOTSTRAP_CONFIDENCE) / 2 * 100

logger = logging.getLogger(__name__)


class AnalysisBudgetExceeded(Exception):
    """The wall-clock analysis budget elapsed (TRD 8.2)."""


def _check_deadline(deadline: float | None) -> None:
    if deadline is not None and time.monotonic() > deadline:
        raise AnalysisBudgetExceeded()


def _influence(frame: pd.DataFrame, features: list[str], categorical: list[str],
               numeric: list[str], y: np.ndarray) -> dict:
    """Mean absolute SHAP per source feature, top 15. Non-fatal (PRD F3-AC5)."""
    method = "mean absolute SHAP"
    try:
        import shap

        x = frame[features].copy()
        for column in categorical:
            x[column] = x[column].astype(object)
        pre = ColumnTransformer(
            [("cat", OneHotEncoder(handle_unknown="ignore", drop="first"), categorical),
             ("num", StandardScaler(), numeric)],
            remainder="drop",
        )
        model = Pipeline([("pre", pre), ("clf", LogisticRegression(max_iter=1000))])
        model.fit(x, y)
        transformed = model.named_steps["pre"].transform(x)
        rows = min(500, transformed.shape[0])
        values = shap.LinearExplainer(
            model.named_steps["clf"],
            shap.maskers.Independent(transformed[:min(100, transformed.shape[0])]),
        ).shap_values(transformed[:rows])
        means = np.abs(np.asarray(values)).mean(axis=0)
        totals: dict[str, float] = {}
        for name, value in zip(model.named_steps["pre"].get_feature_names_out(x.columns), means):
            rest = name.split("__", 1)[-1]
            source = max((f for f in features if rest == f or rest.startswith(f + "_")),
                         key=len, default=None)
            if source:
                totals[source] = totals.get(source, 0.0) + float(value)
        ranked = sorted(totals.items(), key=lambda item: -item[1])[:15]
        return {"available": True, "reason": None, "method": method, "rows": rows,
                "features": [{"feature": f, "value": round(v, 4)} for f, v in ranked]}
    except Exception:
        logger.exception("Influence unavailable; the report continues without it")
        return {"available": False, "reason": "unavailable", "method": method, "rows": 0,
                "features": []}


def _maybe_sample(frame: pd.DataFrame, seed: int,
                  confirmations: dict) -> tuple[pd.DataFrame, dict | None, np.ndarray | None]:
    """
    Apply deterministic sampling if frame exceeds threshold and sampling is configured.

    Returns (sampled_frame, sampling_metadata or None, kept row indices or None).
    The indices let a caller that supplied per-row weights stay aligned.
    """
    if len(frame) <= SAMPLING_THRESHOLD:
        return frame, None, None

    sampling_config = confirmations.get("sampling")
    if not sampling_config or not sampling_config.get("enabled"):
        return frame, None, None

    sample_size = min(int(sampling_config.get("size", SAMPLING_THRESHOLD)), len(frame))
    sample_seed = sampling_config.get("seed", seed)

    # Deterministic sampling using the seed
    rng = np.random.default_rng(sample_seed)
    indices = rng.choice(len(frame), size=sample_size, replace=False)
    indices = np.sort(indices)  # Keep original order

    sampled_frame = frame.iloc[indices].reset_index(drop=True)

    sampling_meta = {
        "enabled": True,
        "original_rows": len(frame),
        "sampled_rows": sample_size,
        "seed": int(sample_seed),
        "method": "random",
    }
    return sampled_frame, sampling_meta, indices


def _bootstrap(seed: int, y: np.ndarray, groups: np.ndarray, labels: list[str],
               predictions: np.ndarray | None, deadline: float | None = None) -> dict:
    """Per-group selection-rate CIs, plus the parity-ratio CI for labels and predictions."""
    rng = np.random.default_rng(seed)
    n = len(y)
    out: dict = {"rates": {}, "ratio": {}, "matrix": {}}
    for kind, values in (("label", y), ("model", predictions)) if predictions is not None else (("label", y),):
        rates = np.empty((BOOTSTRAP_RESAMPLES, len(labels)))
        for i in range(BOOTSTRAP_RESAMPLES):
            _check_deadline(deadline)
            idx = rng.integers(0, n, n)
            for g, label in enumerate(labels):
                mask = groups[idx] == label
                rates[i, g] = values[idx][mask].mean() if mask.any() else np.nan
        # Paired resamples, so a gap between two groups gets its own interval.
        out["matrix"][kind] = rates
        for g, label in enumerate(labels):
            column = rates[:, g]
            column = column[~np.isnan(column)]
            lo, hi = np.percentile(column, [ALPHA, 100 - ALPHA])
            out["rates"][(kind, label)] = (float(lo), float(hi))
        lo_rates = np.nanmin(rates, axis=1)
        hi_rates = np.nanmax(rates, axis=1)
        ratio = np.divide(lo_rates, hi_rates, out=np.zeros_like(lo_rates),
                          where=np.isfinite(hi_rates) & (hi_rates > 0))
        ratio = ratio[~np.isnan(ratio)]
        lo, hi = np.percentile(ratio, [ALPHA, 100 - ALPHA])
        out["ratio"][kind] = (float(lo), float(hi))
    return out


def _tpr_fpr(y_true: np.ndarray, y_pred: np.ndarray, label_mask: np.ndarray) -> tuple[float | None, float | None]:
    tp = float(((y_true == 1) & (y_pred == 1) & label_mask).sum())
    fn = float(((y_true == 1) & (y_pred == 0) & label_mask).sum())
    fp = float(((y_true == 0) & (y_pred == 1) & label_mask).sum())
    tn = float(((y_true == 0) & (y_pred == 0) & label_mask).sum())
    tpr = tp / (tp + fn) if (tp + fn) > 0 else None
    fpr = fp / (fp + tn) if (fp + tn) > 0 else None
    return tpr, fpr


def _state_from_ratio(ratio: float, half_width: float, group_ns: dict) -> tuple[str, str | None]:
    if any(n < MIN_GROUP_ROWS for n in group_ns.values()):
        return "inconclusive", "group_too_small"
    if half_width > RATIO_MAX_HALF_WIDTH:
        return "inconclusive", "interval_too_wide"
    if ratio >= THRESHOLDS["parity"]["pass_at"]:
        return "pass", None
    if ratio >= THRESHOLDS["parity"]["warn_at"]:
        return "warn", None
    return "fail", None


def _cramers_v(a: pd.Series, b: pd.Series) -> float:
    table = pd.crosstab(a, b).to_numpy(dtype=float)
    n = table.sum()
    if n == 0:
        return 0.0
    observed = table / n
    row = observed.sum(axis=1, keepdims=True)
    col = observed.sum(axis=0, keepdims=True)
    expected = row @ col
    with np.errstate(divide="ignore", invalid="ignore"):
        chi2 = np.nansum((observed - expected) ** 2 / expected) * n
    r, k = table.shape
    denom = min(r - 1, k - 1)
    return float(np.sqrt(max(chi2 / n, 0.0) / denom)) if denom > 0 else 0.0


def _check_margin(check: dict, group_counts: dict, rate_hws: dict) -> dict | None:
    value = check["value"]
    if value is None or not math.isfinite(value):
        return None
    state = check["state"]
    code = check["code"]
    name = check["name"]
    kind = "metric"
    line = 0.0
    next_state = "warn"

    if code in ("C1", "C2"):
        pass_at = THRESHOLDS["parity"]["pass_at"]
        warn_at = THRESHOLDS["parity"]["warn_at"]
        if value >= pass_at:
            next_state, line = "warn", pass_at
        elif value >= warn_at:
            if value - warn_at <= pass_at - value:
                next_state, line = "fail", warn_at
            else:
                next_state, line = "pass", pass_at
        else:
            next_state, line = "warn", warn_at
    elif code == "C3":
        warn_at = THRESHOLDS["amplification"]["warn_at"]
        fail_at = THRESHOLDS["amplification"]["fail_at"]
        if value < warn_at:
            next_state, line = "warn", warn_at
        elif value < fail_at:
            if value - warn_at <= fail_at - value:
                next_state, line = "pass", warn_at
            else:
                next_state, line = "fail", fail_at
        else:
            next_state, line = "warn", fail_at
    elif code == "C4":
        pass_at = THRESHOLDS["equal_opportunity"]["pass_at"]
        fail_at = THRESHOLDS["equal_opportunity"]["fail_at"]
        if value <= pass_at:
            next_state, line = "warn", pass_at
        elif value <= fail_at:
            if value - pass_at <= fail_at - value:
                next_state, line = "pass", pass_at
            else:
                next_state, line = "fail", fail_at
        else:
            next_state, line = "warn", fail_at
    else:  # C5
        max_hw = C5_MAX_RATE_HALF_WIDTH
        warn_hw = RATIO_MAX_HALF_WIDTH
        shortfall = sum(max(0, C5_MIN_GROUP_ROWS - group_counts[label])
                        for label in group_counts)
        if state == "inconclusive" and check["reason"] == "group_too_small":
            return None
        if state == "warn" and shortfall > 0:
            if max(rate_hws.values()) <= max_hw:
                kind = "rows"
                line = float(C5_MIN_GROUP_ROWS)
                next_state = "pass"
                distance = shortfall
                return {
                    "code": code, "name": name, "value": value, "state": state,
                    "next_state": next_state, "distance": distance, "threshold": line,
                    "kind": kind,
                    "sentence": report_text.margin_sentence(
                        code, name, distance, next_state, kind),
                }
            next_state, line = "inconclusive", warn_hw
        elif value <= max_hw:
            next_state, line = "warn", max_hw
        elif value <= warn_hw:
            if value - max_hw <= warn_hw - value:
                next_state, line = "pass", max_hw
            else:
                next_state, line = "inconclusive", warn_hw
        else:
            next_state, line = "warn", warn_hw

    if kind == "rows":
        distance = int(round(abs(value - line)))
    else:
        distance = round(abs(value - line), 3)
    return {
        "code": code, "name": name, "value": value, "state": state,
        "next_state": next_state, "distance": distance, "threshold": round(line, 3),
        "kind": kind,
        "sentence": report_text.margin_sentence(code, name, distance, next_state, kind),
    }


def _c1_flip_targets(rates_h: dict, group_counts: dict, positive_counts: dict,
                     state: str, labels: list[str]) -> list[dict]:
    if state not in ("fail", "warn"):
        return []
    max_rate = max(rates_h.values())
    if max_rate <= 0:
        return []
    if state == "fail":
        thresholds = [("warn", THRESHOLDS["parity"]["warn_at"]),
                      ("pass", THRESHOLDS["parity"]["pass_at"])]
    else:
        thresholds = [("pass", THRESHOLDS["parity"]["pass_at"])]
    targets = []
    for target_state, ratio_threshold in thresholds:
        target_rate = ratio_threshold * max_rate
        denominator = 1 - target_rate
        by_group = []
        total = 0
        for label in labels:
            if rates_h[label] >= target_rate:
                continue
            p = positive_counts[label]
            n = group_counts[label]
            need = math.ceil((target_rate * n - p) / denominator - 1e-9)
            if need <= 0:
                continue
            by_group.append({
                "group": label, "add_positive_rows": int(need),
                "selection_rate": round(rates_h[label], 3),
                "target_rate": round(target_rate, 3),
            })
            total += need
        if total > 0:
            targets.append({
                "state": target_state, "threshold": ratio_threshold,
                "add_positive_rows": int(total), "by_group": by_group,
            })
    return targets


def _stress(seed: int, y: np.ndarray, groups: np.ndarray, labels: list[str],
            oof_labels: np.ndarray, positive: str, primary_verdict: str,
            checks: list[dict], rates_h: dict, positive_counts: dict,
            group_counts: dict, rate_hws: dict, deadline: float | None = None) -> dict:
    """Re-evaluate the verdict on bootstrap resamples and measure threshold margins."""
    rng = np.random.default_rng(seed)
    codes = pd.Categorical(groups, categories=labels).codes
    n = len(y)
    g_count = len(labels)
    verdict_counts = {"fail": 0, "warn": 0, "inconclusive": 0, "pass": 0}
    same = 0
    interval_pass = all(rate_hws[label] <= C5_MAX_RATE_HALF_WIDTH for label in labels)
    interval_warn_ok = all(rate_hws[label] <= RATIO_MAX_HALF_WIDTH for label in labels)
    parity = THRESHOLDS["parity"]
    amp_t = THRESHOLDS["amplification"]
    eq_t = THRESHOLDS["equal_opportunity"]

    for _ in range(BOOTSTRAP_RESAMPLES):
        _check_deadline(deadline)
        idx = rng.integers(0, n, n)
        gc = codes[idx]
        y_r = y[idx]
        m_r = oof_labels[idx]
        n_g = np.bincount(gc, minlength=g_count)
        pos = np.bincount(gc[y_r == 1], minlength=g_count)
        mpos = np.bincount(gc[m_r == 1], minlength=g_count)
        tp = np.bincount(gc[(y_r == 1) & (m_r == 1)], minlength=g_count)
        with np.errstate(divide="ignore", invalid="ignore"):
            rate_h = np.where(n_g > 0, pos / n_g, 0.0)
            rate_m = np.where(n_g > 0, mpos / n_g, 0.0)
        ratio_h = float(rate_h.min() / rate_h.max()) if rate_h.max() > 0 else 0.0
        ratio_m = float(rate_m.min() / rate_m.max()) if rate_m.max() > 0 else 0.0
        small = bool((n_g < MIN_GROUP_ROWS).any())
        if small:
            c1 = c2 = "inconclusive"
        else:
            c1 = ("pass" if ratio_h >= parity["pass_at"] else
                  "warn" if ratio_h >= parity["warn_at"] else "fail")
            c2 = ("pass" if ratio_m >= parity["pass_at"] else
                  "warn" if ratio_m >= parity["warn_at"] else "fail")
        amplification = ((float(rate_m.max()) - float(rate_m.min()))
                         - (float(rate_h.max()) - float(rate_h.min())))
        if amplification < amp_t["warn_at"]:
            c3 = "pass"
        elif amplification < amp_t["fail_at"]:
            c3 = "warn"
        else:
            c3 = "fail"
        if (n_g == 0).any() or (pos == 0).any() or (n_g - pos == 0).any():
            c4 = "inconclusive"
        else:
            tpr = tp / pos
            gap = float(tpr.max() - tpr.min())
            c4 = ("pass" if gap <= eq_t["pass_at"] else
                  "warn" if gap <= eq_t["fail_at"] else "fail")
        if small:
            c5 = "inconclusive"
        elif (n_g >= C5_MIN_GROUP_ROWS).all() and interval_pass:
            c5 = "pass"
        elif interval_warn_ok:
            c5 = "warn"
        else:
            c5 = "inconclusive"
        overall = verdict_mod.overall(
            {"C1": c1, "C2": c2, "C3": c3, "C4": c4, "C5": c5})
        verdict_counts[overall] += 1
        if overall == primary_verdict:
            same += 1

    rate = same / BOOTSTRAP_RESAMPLES if BOOTSTRAP_RESAMPLES else 0.0
    margins = [m for m in (_check_margin(check, group_counts, rate_hws) for check in checks)
               if m is not None]
    comparable = [m for m in margins if m["kind"] == "metric"]
    closest = (min(comparable,
                   key=lambda m: (m["distance"], verdict_mod.ORDER.index(m["code"])))
               if comparable else None)
    if closest is not None:
        closest = {**closest, "sentence": report_text.closest_sentence(
            closest["code"], closest["name"], closest["distance"],
            closest["next_state"], closest["kind"])}

    states = {check["code"]: check["state"] for check in checks}
    c1_targets = _c1_flip_targets(rates_h, group_counts, positive_counts,
                                  states["C1"], labels)
    c5_by_group = [
        {"group": label, "have": group_counts[label],
         "need_rows": int(max(0, C5_MIN_GROUP_ROWS - group_counts[label]))}
        for label in labels
    ]
    c5_shortfalls = [row for row in c5_by_group if row["need_rows"] > 0]
    return {
        "method": report_text.STRESS_METHOD,
        "guardrail": report_text.STRESS_GUARDRAIL,
        "assumption": report_text.STRESS_ASSUMPTION,
        "stability": {
            "resamples": BOOTSTRAP_RESAMPLES,
            "same_verdict": same,
            "same_verdict_rate": round(rate, 3),
            "counts": verdict_counts,
            "sentence": report_text.stability_sentence(rate, primary_verdict),
        },
        "margins": margins,
        "closest_check": closest,
        "flip_distance": {
            "C1": {
                "state": states["C1"],
                "positive_value": positive,
                "targets": c1_targets,
                "sentence": report_text.flip_sentence(c1_targets, positive, states["C1"]),
            },
            "C5": {
                "state": states["C5"],
                "target_state": "pass",
                "min_group_rows": C5_MIN_GROUP_ROWS,
                "add_rows": int(sum(row["need_rows"] for row in c5_by_group)),
                "by_group": c5_by_group,
                "interval_half_width": round(max(rate_hws.values()), 3),
                "interval_ok": bool(max(rate_hws.values()) <= C5_MAX_RATE_HALF_WIDTH),
                "sentence": report_text.sample_adequacy_sentence(
                    c5_shortfalls, states["C5"]),
            },
        },
    }


def _sensitivity_specs(frame: pd.DataFrame, outcome_col: str, positive: str,
                       age_applied: bool, age_col: str | None) -> list[dict]:
    specs = []
    if outcome_col not in frame.columns:
        return specs
    counts = parsing.text_labels(frame[outcome_col]).value_counts()
    values = sorted(counts.index.tolist())
    if len(values) > 2:
        alternatives = sorted((value for value in values if value != positive),
                              key=lambda value: (-int(counts.get(value, 0)), value))
        for alternative in alternatives[:SENSITIVITY_MAX_VARIANTS]:
            specs.append({"kind": "positive_label", "alternative": alternative})
    if age_applied and age_col and len(specs) < SENSITIVITY_MAX_VARIANTS:
        specs.append({"kind": "wider_age_bands", "width": WIDER_AGE_BAND_WIDTH})
    return specs


def _sensitivity_skip(reason: str) -> dict:
    return {
        "status": "skipped" if reason != "no_variants" else "no_variants",
        "reason": None if reason == "no_variants" else reason,
        "note": report_text.SENSITIVITY_NOTE,
        "callout": None,
        "tested": 0,
        "holds": None,
        "changed_verdicts": 0,
        "changed_states": 0,
        "sentence": report_text.SENSITIVITY_SKIPPED[reason],
        "variants": [],
    }


def run(raw: bytes, dataset_name: str, confirmations: dict | None = None,
        frame: pd.DataFrame | None = None, clean_stats: dict | None = None,
        progress=None, sample_weight: np.ndarray | None = None,
        drop_features: tuple[str, ...] = (), with_influence: bool = True,
        seed_override: int | None = None, age_band_width: int = AGE_BAND_WIDTH,
        with_stress: bool = True, with_sensitivity: bool = True,
        deadline: float | None = None) -> dict:
    """Analyse a dataset. `frame`, when given, is already parsed and cleaned by
    the caller; `progress(index)` is called at each of the five engine stages.

    `sample_weight`, `drop_features`, `with_influence` and `seed_override` exist
    for repairs (M4): a repair must reuse the parent's seed and folds (F6-AC2),
    may drop columns from the features it trains on, and may skip SHAP.
    """
    started = time.perf_counter()
    confirmations = confirmations or {}

    def step(index: int) -> None:
        _check_deadline(deadline)
        if progress:
            progress(index)

    step(1)
    if frame is None:
        frame, _ = parsing.read_csv(raw)
        clean_stats = None
    if clean_stats is None:
        frame, clean_stats = parsing.clean(frame)
    frame = frame.copy()
    base_frame = frame.copy()
    step(2)

    age_col = next(
        (c for c in ("age", "age_years") if c in frame.columns and is_numeric_dtype(frame[c])),
        None,
    )
    age_applied = bool(age_col and confirmations.get("age_banding"))
    width = age_band_width if age_band_width > 0 else AGE_BAND_WIDTH
    if age_applied:
        start = int(frame[age_col].min()) // width * width
        edges = list(range(start, int(frame[age_col].max()) + width + 1, width))
        band_labels = [f"{a}-{b - 1}" for a, b in zip(edges[:-1], edges[1:])]
        frame[age_col] = pd.cut(frame[age_col], bins=edges, right=False,
                                labels=band_labels).astype(str)

    if not all(k in confirmations for k in ("outcome", "positive", "group")):
        detected = parsing.detect(frame)
        raw_confirmation = {
            "outcome": confirmations.get("outcome") or detected["outcome"],
            "positive": confirmations.get("positive") or detected["positive"],
            "group": confirmations.get("group") or detected["group"],
        }
    else:
        raw_confirmation = confirmations
    outcome_col, positive, group_col = parsing.validate_confirmations(frame, raw_confirmation)

    frame[outcome_col] = parsing.text_labels(frame[outcome_col])
    y = (frame[outcome_col] == positive).astype(int).to_numpy()
    # Labels are normalised only for grouping; the feature keeps its parsed column type.
    groups = parsing.text_labels(frame[group_col]).to_numpy()
    labels = sorted(set(groups))

    seed = seed_override if seed_override is not None else derive_seed(
        raw, {"outcome": outcome_col, "positive": positive, "group": group_col})

    # Apply sampling if configured
    frame, sampling_meta, kept = _maybe_sample(frame, seed, confirmations)
    if kept is not None and sample_weight is not None:
        sample_weight = np.asarray(sample_weight, dtype=float)[kept]
    if sampling_meta:
        # Re-derive arrays after sampling
        y = (frame[outcome_col] == positive).astype(int).to_numpy()
        groups = parsing.text_labels(frame[group_col]).to_numpy()
        labels = sorted(set(groups))

    group_counts = {label: int((groups == label).sum()) for label in labels}
    positive_counts = {label: int(((groups == label) & (y == 1)).sum()) for label in labels}
    positive_count = int(y.sum())

    age_bands = None
    if age_applied:
        age_bands = []
        for band in sorted(frame[age_col].unique(), key=lambda b: int(str(b).split("-")[0])):
            mask = frame[age_col] == band
            age_bands.append({"band": str(band), "n": int(mask.sum()),
                              "positives": int((mask & (y == 1)).sum())})

    features = [c for c in frame.columns if c != outcome_col and c not in drop_features]
    categorical = [c for c in features if not is_numeric_dtype(frame[c])]
    numeric = [c for c in features if c not in categorical]
    x = frame[features].copy()
    for c in categorical:
        x[c] = x[c].astype(object)

    step(3)
    skf = StratifiedKFold(n_splits=FOLDS, shuffle=True, random_state=seed)
    oof = np.zeros(len(y), dtype=float)
    for train_idx, test_idx in skf.split(x, y):
        _check_deadline(deadline)
        pre = ColumnTransformer(
            [("cat", OneHotEncoder(handle_unknown="ignore", drop="first"), categorical),
             ("num", StandardScaler(), numeric)],
            remainder="drop",
        )
        model = Pipeline([("pre", pre),
                          ("clf", LogisticRegression(max_iter=1000))])
        model.fit(x.iloc[train_idx], y[train_idx],
                  clf__sample_weight=None if sample_weight is None else sample_weight[train_idx])
        oof[test_idx] = model.predict_proba(x.iloc[test_idx])[:, 1]

    oof_labels = (oof >= POSITIVE_RATE_THRESHOLD).astype(int)
    oof_accuracy = float((oof_labels == y).mean())
    predicted_positive = oof_labels == 1
    oof_recall = float(predicted_positive[y == 1].mean()) if (y == 1).any() else None
    oof_precision = float((y[predicted_positive] == 1).mean()) if predicted_positive.any() else None

    step(4)
    boot = _bootstrap(seed, y, groups, labels, oof_labels, deadline=deadline)

    def group_table(kind: str, values: np.ndarray) -> list[dict]:
        rows = []
        for label in labels:
            mask = groups == label
            n = int(mask.sum())
            positives = int(values[mask].sum())
            rate = float(values[mask].mean())
            lo, hi = boot["rates"].get((kind, label), (None, None))
            if kind == "label":
                tpr = fpr = accuracy = None
            else:
                tpr, fpr = _tpr_fpr(y, values, mask)
                accuracy = float((values[mask] == y[mask]).mean())
            rows.append({
                "label": label, "n": n, "positives": positives,
                "selection_rate": round(rate, 3),
                "interval": [round(lo, 3), round(hi, 3)] if lo is not None else None,
                "tpr": round(tpr, 3) if tpr is not None else None,
                "fpr": round(fpr, 3) if fpr is not None else None,
                "accuracy": round(accuracy, 3) if accuracy is not None else None,
            })
        return rows

    historical = group_table("label", y)
    model = group_table("model", oof_labels)

    rates_h = {label: float(y[groups == label].mean()) for label in labels}
    rates_m = {label: float(oof_labels[groups == label].mean()) for label in labels}
    ratio_h = (min(rates_h.values()) / max(rates_h.values())
               if max(rates_h.values()) > 0 else 0.0)
    ratio_m = (min(rates_m.values()) / max(rates_m.values())
               if max(rates_m.values()) > 0 else 0.0)
    dpd_h = max(rates_h.values()) - min(rates_h.values())
    dpd_m = max(rates_m.values()) - min(rates_m.values())
    amplification = dpd_m - dpd_h

    tprs = [r["tpr"] for r in model if r["tpr"] is not None]
    tpr_gap = max(tprs) - min(tprs) if len(tprs) == len(labels) else None

    hw_h = (boot["ratio"]["label"][1] - boot["ratio"]["label"][0]) / 2
    hw_m = (boot["ratio"]["model"][1] - boot["ratio"]["model"][0]) / 2
    rate_hws = {r["label"]: (r["interval"][1] - r["interval"][0]) / 2 for r in historical}

    c1_state, c1_reason = _state_from_ratio(ratio_h, hw_h, group_counts)
    c2_state, c2_reason = _state_from_ratio(ratio_m, hw_m, group_counts)

    if amplification < THRESHOLDS["amplification"]["warn_at"]:
        c3_state, c3_form = "pass", ("narrower" if amplification <= -THRESHOLDS["amplification"]["warn_at"] else "same")
    elif amplification < THRESHOLDS["amplification"]["fail_at"]:
        c3_state, c3_form = "warn", "wider"
    else:
        c3_state, c3_form = "fail", "wider"

    if tpr_gap is None:
        c4_state, c4_reason = "inconclusive", (
            "no_positives" if any(positive_counts[l] == 0 for l in labels) else "no_negatives")
    elif tpr_gap <= THRESHOLDS["equal_opportunity"]["pass_at"]:
        c4_state, c4_reason = "pass", None
    elif tpr_gap <= THRESHOLDS["equal_opportunity"]["fail_at"]:
        c4_state, c4_reason = "warn", None
    else:
        c4_state, c4_reason = "fail", None

    if any(group_counts[l] < MIN_GROUP_ROWS for l in labels):
        c5_state, c5_reason = "inconclusive", "group_too_small"
    elif all(group_counts[l] >= C5_MIN_GROUP_ROWS and rate_hws[l] <= C5_MAX_RATE_HALF_WIDTH
             for l in labels):
        c5_state, c5_reason = "pass", None
    elif all(rate_hws[l] <= RATIO_MAX_HALF_WIDTH for l in labels):
        c5_state, c5_reason = "warn", None
    else:
        c5_state, c5_reason = "inconclusive", "interval_too_wide"

    states = {"C1": c1_state, "C2": c2_state, "C3": c3_state, "C4": c4_state, "C5": c5_state}
    reasons = {"C1": c1_reason, "C2": c2_reason, "C3": None, "C4": c4_reason, "C5": c5_reason}
    overall = verdict_mod.overall(states)
    deciding = verdict_mod.deciding(states)

    g_high = max(rates_h, key=rates_h.get)
    g_low = min(rates_h, key=rates_h.get)
    gap_pts = round((rates_h[g_high] - rates_h[g_low]) * 100)
    model_gap_pts = round(dpd_m * 100)

    # Nobody is "affected" on a Pass, and the interval on a gap must be the gap's.
    verb = positive if positive not in ("yes", "no", "true", "false", "1", "0") else outcome_col.replace("_", " ")
    affected = []
    if overall != "pass":
        index = {label: i for i, label in enumerate(labels)}
        for row in historical:
            if row["label"] == g_high:
                continue
            paired = (boot["matrix"]["label"][:, index[g_high]]
                      - boot["matrix"]["label"][:, index[row["label"]]])
            paired = paired[~np.isnan(paired)]
            ci_low, ci_high = np.percentile(paired, [ALPHA, 100 - ALPHA])
            affected.append({
                "group": row["label"],
                "sentence": report_text.affected_sentence(
                    row["label"], row["selection_rate"], g_high, rates_h[g_high],
                    round((rates_h[g_high] - rates_h[row["label"]]) * 100),
                    round(float(ci_low) * 100), round(float(ci_high) * 100), verb),
            })

    ratio_interval_h = [round(v, 3) for v in boot["ratio"]["label"]]
    ratio_interval_m = [round(v, 3) for v in boot["ratio"]["model"]]

    checks = [
        {"code": "C1", "name": report_text.CHECK_NAMES["C1"], "core": True, "state": c1_state,
         "value": round(ratio_h, 3), "interval": ratio_interval_h,
         "threshold": {**THRESHOLDS["parity"], "direction": "above"},
         "method": report_text.CHECK_METHODS["C1"],
         "sentence": (report_text.INCONCLUSIVE_REASONS[c1_reason] if c1_reason else
                      report_text.CHECK_SENTENCES["C1"]["pass" if c1_state == "pass" else "problem"]),
         "reason": c1_reason},
        {"code": "C2", "name": report_text.CHECK_NAMES["C2"], "core": True, "state": c2_state,
         "value": round(ratio_m, 3), "interval": ratio_interval_m,
         "threshold": {**THRESHOLDS["parity"], "direction": "above"},
         "method": report_text.CHECK_METHODS["C2"],
         "sentence": (report_text.INCONCLUSIVE_REASONS[c2_reason] if c2_reason else
                      report_text.CHECK_SENTENCES["C2"]["pass" if c2_state == "pass" else "problem"]),
         "reason": c2_reason},
        {"code": "C3", "name": report_text.CHECK_NAMES["C3"], "core": False, "state": c3_state,
         "value": round(amplification, 3), "interval": None,
         "threshold": {**THRESHOLDS["amplification"], "direction": "below"},
         "method": report_text.CHECK_METHODS["C3"],
         "sentence": report_text.AMPLIFICATION[c3_form]["headline"],
         "reason": None},
        {"code": "C4", "name": report_text.CHECK_NAMES["C4"], "core": False, "state": c4_state,
         "value": round(tpr_gap, 3) if tpr_gap is not None else None, "interval": None,
         "threshold": {**THRESHOLDS["equal_opportunity"], "direction": "below"},
         "method": report_text.CHECK_METHODS["C4"],
         "sentence": (report_text.INCONCLUSIVE_REASONS[c4_reason] if c4_reason else
                      report_text.CHECK_SENTENCES["C4"]["pass" if c4_state == "pass" else "problem"]),
         "reason": c4_reason},
        {"code": "C5", "name": report_text.CHECK_NAMES["C5"], "core": True, "state": c5_state,
         "value": round(max(rate_hws.values()), 3), "interval": None,
         "threshold": {**THRESHOLDS["sample_adequacy"], "direction": "below",
                       "measured": "max per-group selection-rate CI half-width"},
         "method": report_text.CHECK_METHODS["C5"],
         "sentence": (report_text.INCONCLUSIVE_REASONS[c5_reason] if c5_reason else
                      report_text.CHECK_SENTENCES["C5"]["pass" if c5_state == "pass" else "problem"]),
         "reason": c5_reason},
    ]

    step(5)
    _check_deadline(deadline)
    influence = (_influence(frame, features, categorical, numeric, y) if with_influence else
                 {"available": False, "reason": "skipped", "method": "mean absolute SHAP",
                  "rows": 0, "features": []})
    proxies = []
    for c in features:
        if c == group_col:
            continue
        if c in categorical:
            value = _cramers_v(frame[c].astype(str), pd.Series(groups))
            if value >= 0.1:
                proxies.append({"column": c, "measure": "cramers_v", "value": round(value, 3)})
        else:
            other = frame[c]
            a = other.to_numpy(dtype=float)
            g01 = (groups == labels[0]).astype(float)
            if a.std() == 0 or g01.std() == 0:
                continue
            corr = float(abs(np.corrcoef(a, g01)[0, 1]))
            if corr >= 0.1:
                proxies.append({"column": c, "measure": "point_biserial", "value": round(corr, 3)})
    proxies.sort(key=lambda p: -p["value"])
    proxies = proxies[:3]

    result = {
        "id": None,
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "engine_version": ENGINE_VERSION,
        "duration_ms": int((time.perf_counter() - started) * 1000),
        "seed": seed,
        "dataset": {
            "name": dataset_name,
            "sha256": hashlib.sha256(raw).hexdigest(),
            "rows": int(len(frame)),
            "columns": int(frame.shape[1]),
            "column_names": list(frame.columns),
            "is_sample": False,
            "sample": None,
        },
        "confirmation": {
            "outcome": {"column": outcome_col, "positive_value": positive,
                        "positive_count": positive_count},
            "groups": {"column": group_col,
                       "values": [{"label": l, "n": group_counts[l]} for l in labels]},
            "age_banding": {"applied": age_applied, "bands": age_bands},
            "factor_columns": len(features) - 1,
        },
        "verdict": overall,
        "deciding_checks": deciding,
        "lead": {"state": overall, **{k: report_text.LEAD[overall][k] for k in ("headline", "consequence")}},
        "checks": checks,
        "groups": {"historical": historical, "model": model},
        "affected": affected,
        "amplification": {
            "sentence": report_text.AMPLIFICATION[c3_form]["headline"],
            "detail": report_text.amplification_detail(
                c3_form, "approved", g_high, g_low, gap_pts, model_gap_pts),
            "historical_gap": round(dpd_h, 3),
            "model_gap": round(dpd_m, 3),
            "difference": round(amplification, 3),
        },
        "model_card": {
            "algorithm": "logistic_regression",
            "hyperparameters": {"max_iter": 1000, "solver": "lbfgs", "class_weight": None},
            "folds": FOLDS,
            "oof_accuracy": round(oof_accuracy, 3),
            "oof_precision": round(oof_precision, 3) if oof_precision is not None else None,
            "oof_recall": round(oof_recall, 3) if oof_recall is not None else None,
            "positive_label": positive,
            "sensitive_as_feature": True,
            "engine_version": ENGINE_VERSION,
        },
        "encoding": {
            "categorical": [{"column": c, "mapping": "one-hot (drop first)"} for c in categorical],
            "numeric": [{"column": c, "imputed_median": clean_stats["imputed_medians"].get(c)}
                        for c in numeric],
            "dropped": [{"column": c, "reason": "empty column"}
                        for c in clean_stats["dropped_empty_columns"]]
                      + [{"column": c, "reason": "dropped by repair"}
                         for c in drop_features if c in frame.columns],
            "grouped_rare": [],
        },
        "influence": influence,
        "proxies": proxies,
        "sampling": sampling_meta,
        "thresholds": THRESHOLDS,
        "narrative": {
            "kind": "template",
            "body": report_text.template_narrative(
                overall, g_high, g_low, gap_pts, verb, outcome_col),
            "provider": None,
        },
        "privacy_line": report_text.PRIVACY_LINE,
        "disclaimer": report_text.DISCLAIMER,
    }

    _check_deadline(deadline)
    result["stress"] = (
        _stress(seed, y, groups, labels, oof_labels, positive, overall, checks,
                rates_h, positive_counts, group_counts, rate_hws, deadline=deadline)
        if with_stress else None
    )

    if not with_sensitivity:
        result["definition_sensitivity"] = None
    else:
        specs = _sensitivity_specs(frame, outcome_col, positive, age_applied, age_col)
        if len(frame) > SENSITIVITY_MAX_ROWS:
            result["definition_sensitivity"] = _sensitivity_skip("file_too_large")
        elif not specs:
            result["definition_sensitivity"] = _sensitivity_skip("no_variants")
        else:
            primary_states = {check["code"]: check["state"] for check in checks}
            base_conf = {**confirmations, "outcome": outcome_col, "positive": positive,
                         "group": group_col, "age_banding": age_applied}
            variants = []
            for spec in specs:
                _check_deadline(deadline)
                try:
                    if spec["kind"] == "positive_label":
                        alternative = spec["alternative"]
                        variant = run(
                            raw, dataset_name,
                            confirmations={**base_conf, "positive": alternative},
                            frame=base_frame, clean_stats=clean_stats,
                            with_influence=False, with_stress=False,
                            with_sensitivity=False, seed_override=seed,
                            age_band_width=width, deadline=deadline)
                        label = report_text.sensitivity_variant_label(
                            "positive_label", alternative=alternative)
                        description = report_text.sensitivity_variant_description(
                            "positive_label", outcome_col, positive,
                            alternative=alternative)
                        definition = {"positive_value": alternative}
                    else:
                        variant_width = spec["width"]
                        variant = run(
                            raw, dataset_name, confirmations=base_conf,
                            frame=base_frame, clean_stats=clean_stats,
                            with_influence=False, with_stress=False,
                            with_sensitivity=False, seed_override=seed,
                            age_band_width=variant_width, deadline=deadline)
                        label = report_text.sensitivity_variant_label(
                            "wider_age_bands", width=variant_width)
                        description = report_text.sensitivity_variant_description(
                            "wider_age_bands", age_col, positive, width=variant_width)
                        definition = {"age_band_width": variant_width}
                except AnalysisBudgetExceeded:
                    raise
                except Exception:
                    logger.exception("Definition sensitivity variant failed; skipping it")
                    continue
                variant_states = {check["code"]: check["state"]
                                  for check in variant["checks"]}
                changed = [
                    {"code": code, "from": primary_states[code],
                     "to": variant_states.get(code)}
                    for code in verdict_mod.ORDER
                    if primary_states[code] != variant_states.get(code)
                ]
                variants.append({
                    "kind": spec["kind"],
                    "label": label,
                    "description": description,
                    "definition": definition,
                    "verdict": variant["verdict"],
                    "same_verdict": variant["verdict"] == overall,
                    "states": variant_states,
                    "changed_checks": changed,
                    "sentence": report_text.sensitivity_variant_sentence(
                        label, variant["verdict"], overall, changed),
                })
            if not variants:
                result["definition_sensitivity"] = _sensitivity_skip("unavailable")
            else:
                tested = len(variants)
                holds = all(variant["same_verdict"] for variant in variants)
                changed_verdicts = sum(1 for v in variants if not v["same_verdict"])
                changed_states = sum(1 for v in variants if v["changed_checks"])
                result["definition_sensitivity"] = {
                    "status": "tested",
                    "reason": None,
                    "note": report_text.SENSITIVITY_NOTE,
                    "callout": (report_text.SENSITIVITY_CALLOUT
                                if changed_verdicts > 0 else None),
                    "tested": tested,
                    "holds": holds,
                    "changed_verdicts": changed_verdicts,
                    "changed_states": changed_states,
                    "sentence": report_text.sensitivity_sentence(
                        tested, holds, changed_verdicts, changed_states),
                    "variants": variants,
                }
    return result
