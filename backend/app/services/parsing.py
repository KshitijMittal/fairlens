"""Parse, clean and detect (F1-lite, F2-lite for M0). No AI in this step.

Returns a cleaned frame plus the metadata the payload needs. Never retains
rows beyond the caller's request lifetime.
"""
import io
import logging
import unicodedata
from typing import BinaryIO

import pandas as pd
from pandas.api.types import is_bool_dtype, is_numeric_dtype

from app.core.settings import FOLDS

OUTCOME_NAMES = ("decision", "approved", "outcome", "awarded", "shortlisted", "target", "label", "y")
GROUP_NAMES = ("gender", "sex", "ethnicity", "race", "region", "group", "protected")

# Clear positive labels win over raw majority; ties follow priority order.
POSITIVE_LABELS = (
    "yes", "true", "approved", "awarded", "shortlisted", "accepted", "selected",
    "admitted", "positive", "success", "succeeded", "passed", "pass", "hired",
    "eligible", "win", "won", "1",
)


logger = logging.getLogger(__name__)


class ParseError(Exception):
    """Human-readable parse failure (F1-AC6)."""


class ConfirmationError(Exception):
    """Invalid or ambiguous outcome/positive/group confirmation."""

    def __init__(self, code: str, detail: str, field: str | None = None):
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.field = field


def _decoded_text(raw: bytes, encoding: str) -> str:
    """Decode bytes, remove a leading byte-order mark and normalise to NFC."""
    return unicodedata.normalize("NFC", raw.decode(encoding).lstrip("\ufeff"))


def read_csv(raw: bytes) -> tuple[pd.DataFrame, dict]:
    """
    Read a CSV with encoding and delimiter detection.

    Tries utf-8-sig, cp1252 then latin-1 (0x81 and friends are undefined in
    cp1252). Sniffs delimiter from first 8 KB.
    Returns (frame, metadata) where metadata contains encoding, delimiter, etc.
    """
    if b"\x00" in raw:
        raise ParseError("The file is not readable text. Upload a CSV or XLSX file.")

    encodings = ["utf-8-sig", "cp1252", "latin-1"]
    delimiters = [",", ";", "\t"]
    last_error = None

    for encoding in encodings:
        try:
            text = _decoded_text(raw, encoding)
        except UnicodeDecodeError:
            continue

        # Skip leading '#' attribution header lines
        lines = text.splitlines()
        while lines and lines[0].lstrip().startswith("#"):
            lines.pop(0)
        if not lines:
            raise ParseError("The file is empty.")

        # Sniff delimiter from first 8 KB
        sample = "\n".join(lines[:100])  # first ~100 lines or 8KB
        delimiter = _sniff_delimiter(sample, delimiters)

        for sep in [delimiter] + [d for d in delimiters if d != delimiter]:
            try:
                frame = pd.read_csv(io.StringIO("\n".join(lines)), sep=sep, engine="python")
            except Exception:
                continue

            if frame.shape[1] >= 2:
                meta = {
                    "encoding": encoding,
                    "delimiter": sep,
                    "sniffed_delimiter": delimiter,
                }
                return frame, meta

            last_error = "The file has fewer than two columns."

    raise ParseError(last_error or "Could not read the file as a table. Check that it is a CSV file.")


def _sniff_delimiter(sample: str, delimiters: list[str]) -> str:
    """Sniff the most likely delimiter from a text sample."""
    best_delim = ","
    best_score = -1

    for delim in delimiters:
        # Count occurrences per line
        lines = sample.splitlines()
        if not lines:
            continue
        counts = [line.count(delim) for line in lines]
        # Consistent delimiter: similar count across lines, at least 1
        if min(counts) >= 1 and max(counts) - min(counts) <= 2:
            score = sum(counts)
            if score > best_score:
                best_score = score
                best_delim = delim

    return best_delim


def _normalise_columns(columns) -> list[str]:
    """Normalise headers deterministically and make colliding names unique."""
    seen: dict[str, int] = {}
    names: list[str] = []
    for column in columns:
        base = str(column).replace("\ufeff", "").strip().lower().replace(" ", "_") or "column"
        count = seen.get(base, 0) + 1
        seen[base] = count
        names.append(base if count == 1 else f"{base}_{count}")
    return names


def text_labels(series: pd.Series) -> pd.Series:
    """Lowercase, trimmed text with missing/blank cells mapped to 'unknown'.

    Numeric labels are formatted without a trailing '.0' so 1 and 1.0 are the
    same outcome value in validation, the card and the engine.
    """
    if is_numeric_dtype(series) and not is_bool_dtype(series):
        def fmt(value):
            if pd.isna(value):
                return ""
            number = float(value)
            return str(int(number)) if number.is_integer() else str(value)

        raw = series.map(fmt)
    else:
        raw = series.astype(str)
    values = raw.str.strip().str.lower()
    blanks = series.isna() | values.isin(("", "nan", "none", "<na>"))
    return values.mask(blanks, "unknown")


def clean(frame: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Normalise, drop empty columns and exact duplicates, fill blanks (F1-AC5)."""
    originals = list(frame.columns)
    renames = _normalise_columns(frame.columns)
    frame = frame.copy()
    frame.columns = renames

    empty_columns = [c for c in frame.columns if frame[c].isna().all()]
    frame = frame.drop(columns=empty_columns)
    before = len(frame)
    frame = frame.drop_duplicates().reset_index(drop=True)
    dropped_rows = before - len(frame)

    text_columns = [c for c in frame.columns if not is_numeric_dtype(frame[c])]
    for c in text_columns:
        values = frame[c].astype(str).str.strip()
        blanks = frame[c].isna() | values.isin(("", "nan", "None", "<NA>"))
        frame[c] = values.mask(blanks, "unknown")

    numeric_columns = [c for c in frame.columns if c not in text_columns]
    imputed = {}
    for c in numeric_columns:
        frame[c] = pd.to_numeric(frame[c], errors="coerce")
        missing = int(frame[c].isna().sum())
        if missing:
            median = float(frame[c].median())
            frame[c] = frame[c].fillna(median)
            imputed[c] = median

    stats = {
        "originals": originals,
        "dropped_empty_columns": empty_columns,
        "dropped_duplicate_rows": dropped_rows,
        "filled_text_cells": sum(int((frame[c] == "unknown").sum()) for c in text_columns),
        "imputed_medians": imputed,
    }
    return frame, stats


def _candidate_score(frame: pd.DataFrame, column: str) -> tuple:
    """Prefer binary, low-missing columns; ties keep file order."""
    labels = text_labels(frame[column])
    counts = labels.value_counts()
    n = len(counts)
    unknown = int(counts.get("unknown", 0)) / max(len(labels), 1)
    return (n != 2, unknown > 0.5, n, column)


def detect(frame: pd.DataFrame) -> dict:
    """Deterministic candidates for the outcome, positive value and group column (F2)."""
    outcome_col, group_col = None, None
    for c in frame.columns:
        if c in OUTCOME_NAMES:
            outcome_col = c
            break
    if outcome_col is None:
        candidates = [
            c for c in frame.columns
            if 2 <= frame[c].nunique(dropna=True) <= 10 and not is_numeric_dtype(frame[c])
        ]
        if candidates:
            outcome_col = min(candidates, key=lambda c: _candidate_score(frame, c))
    if outcome_col is None:
        candidates = [
            c for c in frame.columns if 2 <= frame[c].nunique(dropna=True) <= 20
        ]
        if candidates:
            outcome_col = min(candidates, key=lambda c: _candidate_score(frame, c))

    for c in frame.columns:
        if c == outcome_col:
            continue
        if c in GROUP_NAMES:
            group_col = c
            break
    if group_col is None:
        candidates = [
            c for c in frame.columns
            if c != outcome_col and 2 <= frame[c].nunique(dropna=True) <= 20
            and not is_numeric_dtype(frame[c])
        ]
        if candidates:
            group_col = min(candidates, key=lambda c: _candidate_score(frame, c))
    if group_col is None:
        candidates = [
            c for c in frame.columns
            if c != outcome_col and 2 <= frame[c].nunique(dropna=True) <= 20
        ]
        if candidates:
            group_col = min(candidates, key=lambda c: _candidate_score(frame, c))
    if outcome_col == group_col:
        group_col = None

    if outcome_col is None or group_col is None:
        raise ParseError("Could not detect an outcome column and a group column in this file.")

    positive = positive_for(frame, outcome_col)
    return {"outcome": outcome_col, "positive": positive, "group": group_col}


def positive_for(frame: pd.DataFrame, outcome_col: str) -> str:
    """Pick the positive outcome label: clear semantic labels first, then majority."""
    counts = text_labels(frame[outcome_col]).value_counts()
    if counts.empty:
        raise ParseError("The outcome column is empty.")
    present = set(str(label) for label in counts.index)
    semantic = [label for label in POSITIVE_LABELS if label in present]
    if semantic:
        return max(semantic, key=lambda label: (int(counts.get(label, 0)),
                                                -POSITIVE_LABELS.index(label)))
    real = counts.drop(labels=["unknown"], errors="ignore")
    pool = real if not real.empty else counts
    return str(pool.idxmax())


def column_summary(frame: pd.DataFrame, max_values: int = 20) -> dict:
    """Column names, dtypes and small value counts for the confirmation UI."""
    columns = list(frame.columns)
    values = {}
    unique = {}
    for c in columns:
        labels = text_labels(frame[c])
        counts = labels.value_counts()
        unique[c] = int(len(counts))
        if len(counts) <= max_values:
            values[c] = [{"value": str(label), "n": int(count)}
                         for label, count in counts.items()]
    return {
        "columns": columns,
        "dtypes": {c: str(frame[c].dtype) for c in columns},
        "nunique": unique,
        "column_values": values,
    }


def validate_confirmations(frame: pd.DataFrame, confirmations: dict) -> tuple[str, str, str]:
    """Validate a confirmation mapping and return (outcome, positive, group)."""
    outcome_raw = confirmations.get("outcome")
    group_raw = confirmations.get("group")
    positive_raw = confirmations.get("positive")

    if not isinstance(outcome_raw, str) or not outcome_raw.strip():
        raise ConfirmationError("validation_error", "Choose an outcome column.", "outcome")
    if not isinstance(group_raw, str) or not group_raw.strip():
        raise ConfirmationError("validation_error", "Choose a group column.", "group")
    outcome_col = outcome_raw.strip()
    group_col = group_raw.strip()
    if outcome_col not in frame.columns:
        raise ConfirmationError(
            "validation_error",
            f"The outcome column '{outcome_col}' is not in this file.", "outcome")
    if group_col not in frame.columns:
        raise ConfirmationError(
            "validation_error",
            f"The group column '{group_col}' is not in this file.", "group")
    if outcome_col == group_col:
        raise ConfirmationError(
            "ambiguous_confirmation",
            "The outcome and group columns must be different columns.", "group")

    outcome_values = text_labels(frame[outcome_col])
    if outcome_values.nunique() < 2:
        raise ConfirmationError(
            "ambiguous_confirmation",
            f"The outcome column '{outcome_col}' has only one value. "
            "Fairness analysis requires two outcomes.", "outcome")
    if not isinstance(positive_raw, str) or not positive_raw.strip():
        raise ConfirmationError(
            "ambiguous_confirmation",
            "Enter the positive value to treat as the outcome.", "positive")
    positive = positive_raw.strip().lower()
    positives = int((outcome_values == positive).sum())
    if positives == 0:
        raise ConfirmationError(
            "ambiguous_confirmation",
            f"The positive value '{positive_raw.strip()}' does not appear in the outcome "
            f"column '{outcome_col}'.", "positive")
    negatives = len(outcome_values) - positives
    if positives < FOLDS or negatives < FOLDS:
        raise ConfirmationError(
            "ambiguous_confirmation",
            f"The outcome column '{outcome_col}' needs at least {FOLDS} rows of each outcome "
            f"for {FOLDS}-fold cross-validation; '{positive}' has {positives} and the rest "
            f"have {negatives}.", "positive")

    group_series = frame[group_col]
    if (confirmations.get("age_banding") and group_col in ("age", "age_years")
            and is_numeric_dtype(group_series)):
        # The engine bands before validating; match that here so a raw numeric
        # age column is accepted when banding is on.
        width = 10
        start = int(group_series.min()) // width * width
        edges = list(range(start, int(group_series.max()) + width + 1, width))
        labels = [f"{a}-{b - 1}" for a, b in zip(edges[:-1], edges[1:])]
        group_values = pd.cut(group_series, bins=edges, right=False,
                              labels=labels).astype(str)
    else:
        group_values = text_labels(group_series)
    n_groups = group_values.nunique()
    if n_groups < 2:
        raise ConfirmationError(
            "ambiguous_confirmation",
            f"The demographic column '{group_col}' has only one value. "
            "Fairness analysis requires at least two groups.", "group")
    if n_groups > 10:
        raise ConfirmationError(
            "ambiguous_confirmation",
            f"The demographic column '{group_col}' has {n_groups} distinct values. "
            "Fairness analysis supports at most 10 groups; choose a different group column.",
            "group")
    return outcome_col, positive, group_col


def build_confirmation_card(frame: pd.DataFrame, detection: dict) -> dict:
    """Build the confirmation card from frame and detection results (F2)."""
    outcome_col = detection["outcome"]
    positive_val = str(detection["positive"]).strip().lower()
    group_col = detection["group"]

    # Outcome column info
    outcome_values = text_labels(frame[outcome_col]).value_counts()
    positive_count = int(outcome_values.get(positive_val, 0))
    total_rows = len(frame)

    # Group labels are case- and whitespace-insensitive in the engine, so the
    # card must merge them too or it counts groups the analysis never sees.
    groups = text_labels(frame[group_col]).value_counts()
    group_values = [
        {"label": str(label), "n": int(count)}
        for label, count in groups.items()
    ]

    # Factor columns (other categoricals with 2-10 unique values)
    factor_columns = []
    for c in frame.columns:
        if c in (outcome_col, group_col):
            continue
        if not is_numeric_dtype(frame[c]):
            n = frame[c].nunique(dropna=True)
            if 2 <= n <= 10:
                factor_columns.append(c)

    # Age banding is offered when an age column is present (never forced).
    age_col = next(
        (c for c in ("age", "age_years") if c in frame.columns and is_numeric_dtype(frame[c])),
        None,
    )
    age_bands = []
    if age_col:
        min_age = int(frame[age_col].min())
        max_age = int(frame[age_col].max())
        start = (min_age // 10) * 10
        for band_start in range(start, max_age + 10, 10):
            band_end = band_start + 9
            mask = (frame[age_col] >= band_start) & (frame[age_col] <= band_end)
            n = int(mask.sum())
            if n > 0:
                pos = int((text_labels(frame.loc[mask, outcome_col]) == positive_val).sum())
                age_bands.append({"band": f"{band_start}-{band_end}", "n": n, "positives": pos})

    # Warnings
    warnings = []
    if len(groups) == 1:
        warnings.append({
            "code": "ambiguous_confirmation",
            "field": "group",
            "message": f"The demographic column '{group_col}' has only one value. "
                       "Fairness analysis requires at least two groups.",
        })
    if len(outcome_values) == 1:
        warnings.append({
            "code": "ambiguous_confirmation",
            "field": "outcome",
            "message": f"The outcome column '{outcome_col}' has only one value. "
                       "Fairness analysis requires two outcomes.",
        })
    if positive_count == 0:
        warnings.append({
            "code": "ambiguous_confirmation",
            "field": "positive",
            "message": f"The positive value '{positive_val}' does not appear in the outcome "
                       f"column '{outcome_col}'.",
        })
    # Minority group too small
    for label, count in groups.items():
        if count < 30:
            warnings.append({
                "code": "group_too_small",
                "message": f"Group '{label}' has only {count} rows. Results may be unreliable.",
            })
            break

    return {
        "outcome": {
            "column": outcome_col,
            "positive_value": positive_val,
            "positive_count": positive_count,
            "total_rows": total_rows,
        },
        "groups": {
            "column": group_col,
            "values": group_values,
        },
        "age_banding": {
            "available": age_col is not None,
            "column": age_col,
            "bands": age_bands,
        },
        "factor_columns": factor_columns,
        "warnings": warnings,
    }
