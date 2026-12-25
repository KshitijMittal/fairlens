"""F6 repairs: reweigh, resample, drop proxies.

Every repair is re-run through the same engine under the parent's seed and folds
(F6-AC2); only the training input changes. The three CSVs produced here are held
in memory for download and are never written to the database (F6-AC6).
"""
import numpy as np
import pandas as pd

from app.services import engine

MAX_ROWS_MULTIPLE = 3
ACCURACY_TOLERANCE = 0.02
MODEL_CHECKS = ("C2", "C3", "C4")

LABELS = {
    "reweigh": "Reweight",
    "resample": "Resample",
    "drop_proxies": "Drop sensitive column and proxies",
}

FOR_RETRAINING = ("FairLens repair output. This file is for retraining a model, "
                  "not for production inference.")


def confirmations_for(parent: dict) -> dict:
    """The parent's own choices, so the repair reproduces its folds and seed."""
    confirmation = parent["confirmation"]
    conf = {
        "outcome": confirmation["outcome"]["column"],
        "positive": confirmation["outcome"]["positive_value"],
        "group": confirmation["groups"]["column"],
        "age_banding": bool(confirmation["age_banding"]["applied"]),
    }
    sampling = parent.get("sampling")
    if sampling and sampling.get("sampled_rows"):
        conf["sampling"] = {"enabled": True, "size": sampling["sampled_rows"],
                            "seed": sampling.get("seed", parent["seed"])}
    return conf


def _labels(frame: pd.DataFrame, outcome: str, positive: str, group: str):
    y = (frame[outcome].astype(str).str.strip().str.lower() == positive).astype(int).to_numpy()
    g = frame[group].astype(str).str.strip().str.lower().to_numpy()
    return y, g


def _weights(frame: pd.DataFrame, outcome: str, positive: str, group: str) -> np.ndarray:
    """expected/actual for each group-outcome cell (F6 strategy 1)."""
    y, g = _labels(frame, outcome, positive, group)
    p = float(y.mean())
    weights = np.ones(len(frame))
    for label in np.unique(g):
        in_group = g == label
        n_group = int(in_group.sum())
        for value in (0, 1):
            cell = in_group & (y == value)
            actual = int(cell.sum())
            if actual == 0:
                continue
            expected = n_group * (p if value == 1 else 1 - p)
            weights[cell] = expected / actual
    return np.round(weights, 6)


def _resample(frame: pd.DataFrame, outcome: str, positive: str, group: str,
              seed: int) -> tuple[pd.DataFrame, int, int]:
    """Bring each cell to its expected count by duplicating or dropping rows."""
    rng = np.random.default_rng(seed + 1)
    y, g = _labels(frame, outcome, positive, group)
    p = float(y.mean())
    n = len(frame)
    cells: list[tuple[np.ndarray, int]] = []
    for label in np.unique(g):
        in_group = g == label
        for value in (0, 1):
            idx = np.flatnonzero(in_group & (y == value))
            target = int(round(int(in_group.sum()) * (p if value == 1 else 1 - p)))
            cells.append((idx, 0 if len(idx) == 0 else target))

    total = sum(target for _idx, target in cells)
    cap = n * MAX_ROWS_MULTIPLE
    if total > cap:
        scale = cap / total
        cells = [(idx, max(0, int(target * scale))) for idx, target in cells]

    picked: list[np.ndarray] = []
    duplicated = dropped = 0
    for idx, target in cells:
        if target >= len(idx):
            picked.append(idx)
            extra = target - len(idx)
            if extra:
                picked.append(rng.choice(idx, extra, replace=True))
                duplicated += extra
        else:
            picked.append(rng.choice(idx, target, replace=False))
            dropped += len(idx) - target

    order = np.concatenate(picked) if picked else np.array([], dtype=int)
    repaired = frame.iloc[order].sample(frac=1, random_state=seed).reset_index(drop=True)
    return repaired, duplicated, dropped


def _after(result: dict) -> dict:
    checks = {c["code"]: c for c in result["checks"]}
    return {
        "parity_after": checks["C2"]["value"],
        "amplification_after": checks["C3"]["value"],
        "tpr_gap_after": checks["C4"]["value"],
        "accuracy_after": result["model_card"]["oof_accuracy"],
        "verdict_after": result["verdict"],
        "states": {c["code"]: c["state"] for c in result["checks"]},
    }


def _csv(frame: pd.DataFrame, heading: str) -> bytes:
    body = frame.to_csv(index=False)
    return f"# {heading}\n{body}".encode("utf-8")


def _recommended(parent: dict, after: dict) -> bool:
    states = {c["code"]: c["state"] for c in parent["checks"]}
    failing = [code for code in MODEL_CHECKS if states.get(code) == "fail"]
    if not failing:
        return False
    if not all(after["states"].get(code) == "pass" for code in failing):
        return False
    loss = float(parent["model_card"]["oof_accuracy"]) - float(after["accuracy_after"])
    return loss <= ACCURACY_TOLERANCE + 1e-9


def _parity_pair(parent: dict, after: dict) -> str:
    before = next(c["value"] for c in parent["checks"] if c["code"] == "C2")
    return f"{float(before):.2f} → {float(after['parity_after']):.2f}"


def _run(raw: bytes, name: str, frame: pd.DataFrame, clean_stats: dict, parent: dict,
         conf: dict, *, weight=None, drop=()) -> dict:
    result = engine.run(raw, name, confirmations=conf, frame=frame, clean_stats=clean_stats,
                        sample_weight=weight, drop_features=tuple(drop),
                        with_influence=False, seed_override=parent["seed"],
                        with_stress=False, with_sensitivity=False)
    result["dataset"]["is_sample"] = bool(parent["dataset"]["is_sample"])
    result["dataset"]["sample"] = parent["dataset"].get("sample")
    return result


def _row(parent: dict, strategy: str, after: dict, *, changed_rows: int,
         changed_columns: list[str], dropped_columns: list[str], summary: str,
         payload: dict, filename: str, csv: bytes) -> dict:
    return {
        "strategy": strategy, "label": LABELS[strategy],
        "changed_rows": changed_rows, "changed_columns": changed_columns,
        "dropped_columns": dropped_columns,
        "accuracy_before": parent["model_card"]["oof_accuracy"],
        "parity_after": after["parity_after"],
        "amplification_after": after["amplification_after"],
        "tpr_gap_after": after["tpr_gap_after"],
        "accuracy_after": after["accuracy_after"],
        "verdict_after": after["verdict_after"],
        "recommended": _recommended(parent, after),
        "summary": summary,
        "payload": payload,
        "filename": filename,
        "csv": csv,
    }


def run_all(raw: bytes, frame: pd.DataFrame, clean_stats: dict, parent: dict,
            drop_columns: list[str]) -> list[dict]:
    """Run the three strategies. Returns rows plus the child payload and CSV bytes."""
    conf = confirmations_for(parent)
    outcome = conf["outcome"]
    positive = conf["positive"]
    group = conf["group"]
    stem = str(parent["dataset"]["name"]).rsplit(".", 1)[0]
    stem = "".join(ch for ch in stem if ch.isalnum() or ch in "-_ ").strip()[:60] or "repair"

    dropped = []
    for column in [group, *drop_columns]:
        if column in frame.columns and column != outcome and column not in dropped:
            dropped.append(column)

    rows: list[dict] = []

    # 1. Reweight: same rows, one extra column.
    weights = _weights(frame, outcome, positive, group)
    weighted = frame.copy()
    weighted["instance_weight"] = weights
    payload = _run(raw, f"{stem} [reweigh]", frame, clean_stats, parent, conf, weight=weights)
    after = _after(payload)
    rows.append(_row(
        parent, "reweigh", after, changed_rows=0, changed_columns=["instance_weight"],
        dropped_columns=[],
        summary=("No rows changed; instance_weight gives each group-outcome cell its expected "
                 f"share. Model parity ratio {_parity_pair(parent, after)}."),
        payload=payload, filename=f"{stem}-reweighted.csv",
        csv=_csv(weighted, f"{FOR_RETRAINING} Strategy: reweigh. Adds instance_weight.")))

    # 2. Resample: same columns, different row count, capped at 3x.
    repaired, duplicated, dropped_rows = _resample(frame, outcome, positive, group, parent["seed"])
    payload = _run(raw, f"{stem} [resample]", repaired, clean_stats, parent, conf)
    after = _after(payload)
    rows.append(_row(
        parent, "resample", after, changed_rows=int(duplicated + dropped_rows),
        changed_columns=[], dropped_columns=[],
        summary=(f"{duplicated:,} rows duplicated and {dropped_rows:,} dropped to match the "
                 f"expected mix ({len(frame):,} → {len(repaired):,} rows). Model parity ratio "
                 f"{_parity_pair(parent, after)}."),
        payload=payload, filename=f"{stem}-resampled.csv",
        csv=_csv(repaired, f"{FOR_RETRAINING} Strategy: resample. Contains duplicated rows.")))

    # 3. Drop the sensitive column and any correlates the user chose.
    payload = _run(raw, f"{stem} [drop proxies]", frame, clean_stats, parent, conf, drop=dropped)
    after = _after(payload)
    rows.append(_row(
        parent, "drop_proxies", after, changed_rows=0, changed_columns=dropped,
        dropped_columns=dropped,
        summary=(f"Removed {len(dropped)} column(s): {', '.join(dropped)}. Historical C1 is "
                 f"unchanged by definition. Model parity ratio {_parity_pair(parent, after)}."),
        payload=payload, filename=f"{stem}-drop-proxies.csv",
        csv=_csv(frame.drop(columns=dropped),
                 f"{FOR_RETRAINING} Strategy: drop_proxies. Removed: {', '.join(dropped)}.")))
    return rows
