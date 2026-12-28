"use client";

import { useState } from "react";

interface ColumnValue {
  value: string;
  n: number;
}

interface ConfirmationCardProps {
  filename: string;
  card: {
    outcome: {
      column: string;
      positive_value: string;
      positive_count: number;
      total_rows: number;
    };
    groups: {
      column: string;
      values: Array<{ label: string; n: number }>;
    };
    age_banding: {
      available: boolean;
      column: string | null;
      bands: Array<{ band: string; n: number; positives: number }>;
    };
    factor_columns: string[];
    warnings: Array<{ code: string; message: string }>;
  };
  metadata: {
    column_names: string[];
    dtypes: Record<string, string>;
    rows: number;
    columns: number;
    column_values?: Record<string, ColumnValue[]>;
    nunique?: Record<string, number>;
    parse?: { sheet?: string; sheet_names?: string[] };
  };
  onConfirm: (confirmations: {
    outcome: string;
    positive: string;
    group: string;
    sheet?: string;
    age_banding: boolean;
    sampling?: { enabled: boolean; size: number };
  }) => void;
  onSheetChange?: (sheet: string) => void;
  onCancel: () => void;
}

const POSITIVE_LABELS = [
  "yes", "true", "approved", "awarded", "shortlisted", "accepted", "selected",
  "admitted", "positive", "success", "succeeded", "passed", "pass", "hired",
  "eligible", "win", "won", "1",
];

function defaultPositive(values: ColumnValue[] | undefined): string {
  if (!values || values.length === 0) return "";
  const present = new Set(values.map((item) => item.value));
  const semantic = POSITIVE_LABELS.filter((label) => present.has(label));
  if (semantic.length > 0) {
    return semantic.reduce((best, label) =>
      (values.find((v) => v.value === label)?.n ?? 0) >
      (values.find((v) => v.value === best)?.n ?? 0) ? label : best
    );
  }
  const real = values.filter((item) => item.value !== "unknown");
  const pool = real.length > 0 ? real : values;
  return pool.reduce((best, item) => (item.n > best.n ? item : best)).value;
}

// The mapping panel is always editable; the old read/edit toggle added a mode
// for no reason (UI_UX 6.4).
export default function ConfirmationCard({
  filename,
  card,
  metadata,
  onConfirm,
  onSheetChange,
  onCancel,
}: ConfirmationCardProps) {
  const sheetNames = metadata.parse?.sheet_names ?? [];
  const overHardLimit = metadata.rows > 100000;
  const [samplingChoice, setSamplingChoice] = useState<"all" | "sample" | null>(
    metadata.rows <= 50000 ? "all" : overHardLimit ? "sample" : null
  );
  const [confirmations, setConfirmations] = useState({
    outcome: card.outcome.column,
    positive: card.outcome.positive_value,
    group: card.groups.column,
    sheet: metadata.parse?.sheet,
    age_banding: false,
  });

  const outcomeValues = metadata.column_values?.[confirmations.outcome];
  const groupValues = metadata.column_values?.[confirmations.group];
  const outcomeCount = outcomeValues?.length ?? metadata.nunique?.[confirmations.outcome] ?? 2;
  const groupCount = groupValues?.length ?? metadata.nunique?.[confirmations.group] ?? 2;
  const positiveTrimmed = confirmations.positive.trim().toLowerCase();
  const positiveExists = outcomeValues
    ? outcomeValues.some((item) => item.value === positiveTrimmed)
    : true;
  const positiveCount = outcomeValues
    ? (outcomeValues.find((item) => item.value === positiveTrimmed)?.n ?? 0)
    : (confirmations.positive === card.outcome.positive_value
        ? card.outcome.positive_count
        : 0);

  const sameColumn = confirmations.outcome === confirmations.group;
  const outcomeSingle = outcomeCount < 2;
  const groupSingle = groupCount < 2;
  const groupTooMany = groupCount > 10;
  const outcomeSkewed = positiveExists &&
    (positiveCount < 5 || metadata.rows - positiveCount < 5);
  const blocked = sameColumn || outcomeSingle || groupSingle || groupTooMany || outcomeSkewed ||
    !positiveTrimmed || !positiveExists;
  const needsSamplingChoice = metadata.rows > 50000 && samplingChoice === null;

  const warnings: string[] = [];
  if (sameColumn) warnings.push("The outcome and group columns must be different columns.");
  if (outcomeSingle) {
    warnings.push(
      `The outcome column '${confirmations.outcome}' has only one value. ` +
      "Fairness analysis requires two outcomes."
    );
  }
  if (groupSingle) {
    warnings.push(
      `The demographic column '${confirmations.group}' has only one value. ` +
      "Fairness analysis requires at least two groups."
    );
  }
  if (groupTooMany) {
    warnings.push(
      `The demographic column '${confirmations.group}' has ${groupCount} distinct values. ` +
      "Fairness analysis supports at most 10 groups; choose a different group column."
    );
  }
  if (outcomeSkewed) {
    warnings.push(
      `The outcome column '${confirmations.outcome}' needs at least 5 rows of each outcome ` +
      "for 5-fold cross-validation."
    );
  }
  if (!positiveTrimmed) {
    warnings.push("Enter the positive value to treat as the outcome.");
  } else if (!positiveExists) {
    warnings.push(
      `The positive value '${confirmations.positive.trim()}' does not appear in the ` +
      `outcome column '${confirmations.outcome}'.`
    );
  }
  if (groupValues) {
    const small = groupValues.find((item) => item.n < 30);
    if (small) {
      warnings.push(`Group '${small.value}' has only ${small.n} rows. Results may be unreliable.`);
    }
  } else if (confirmations.group === card.groups.column) {
    for (const warning of card.warnings) {
      if (warning.code === "group_too_small") warnings.push(warning.message);
    }
  }

  const groups = groupValues
    ? groupValues.map((item) => ({ label: item.value, n: item.n }))
    : card.groups.values;

  const handleOutcomeChange = (outcome: string) => {
    const values = metadata.column_values?.[outcome];
    const positive = outcome === card.outcome.column
      ? card.outcome.positive_value
      : defaultPositive(values);
    setConfirmations({ ...confirmations, outcome, positive });
  };

  const handleConfirm = () => {
    if (blocked || needsSamplingChoice) return;
    onConfirm({
      ...confirmations,
      positive: confirmations.positive.trim(),
      sampling: samplingChoice === "sample"
        ? { enabled: true, size: 50000 }
        : { enabled: false, size: metadata.rows },
    });
  };

  return (
    <div className="panel confirm">
      <div className="confirm__head">
        <h1>Confirm what this data means</h1>
      </div>

      <div className="confirm__grid">
        <div className="confirm__facts">
          <p className="confirm__file">{filename}</p>
          <p className="small muted">
            {metadata.rows.toLocaleString("en-US")} rows · {metadata.column_names.length} columns
          </p>
          <p className="small muted">
            {groups.length} groups ·{" "}
            {card.factor_columns.length === 1
              ? "1 factor column"
              : `${card.factor_columns.length} factor columns`}
          </p>

          {sheetNames.length > 1 && (
            <div className="field" style={{ marginTop: 16 }}>
              <label htmlFor="confirm-sheet">Sheet</label>
              <select
                id="confirm-sheet"
                className="select"
                value={confirmations.sheet ?? sheetNames[0]}
                onChange={(e) => {
                  setConfirmations({ ...confirmations, sheet: e.target.value });
                  onSheetChange?.(e.target.value);
                }}
              >
                {sheetNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
              <p className="small faint">Choosing another sheet reads it again first.</p>
            </div>
          )}

          <details style={{ marginTop: 16 }}>
            <summary className="small">Show groups</summary>
            <ul className="small muted" style={{ margin: "8px 0 0", paddingLeft: 20 }}>
              {groups.map((group) => (
                <li key={group.label}>
                  {group.label} — {group.n.toLocaleString("en-US")} rows
                </li>
              ))}
            </ul>
          </details>
        </div>

        <div className="confirm__task">
          <div className="field">
            <label htmlFor="confirm-outcome">Outcome column</label>
            <select
              id="confirm-outcome"
              className="select"
              value={confirmations.outcome}
              onChange={(e) => handleOutcomeChange(e.target.value)}
            >
              {metadata.column_names.map((col) => (
                <option key={col} value={col}>{col}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="confirm-positive">Positive value</label>
            <input
              id="confirm-positive"
              className="input"
              type="text"
              value={confirmations.positive}
              onChange={(e) => setConfirmations({ ...confirmations, positive: e.target.value })}
            />
            {positiveCount > 0 && (
              <p className="small faint">
                {positiveCount.toLocaleString("en-US")} of{" "}
                {metadata.rows.toLocaleString("en-US")} rows are positive
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor="confirm-group">Group column</label>
            <select
              id="confirm-group"
              className="select"
              value={confirmations.group}
              onChange={(e) => setConfirmations({ ...confirmations, group: e.target.value })}
            >
              {metadata.column_names.map((col) => (
                <option key={col} value={col}>{col}</option>
              ))}
            </select>
          </div>

          {card.age_banding.available && (
            <label className="small" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input
                type="checkbox"
                checked={confirmations.age_banding}
                onChange={(e) =>
                  setConfirmations({ ...confirmations, age_banding: e.target.checked })}
              />
              Group ages into 10-year bands
            </label>
          )}
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="notice notice--warn confirm__block">
          <p style={{ fontWeight: 500 }}>Warnings</p>
          <ul>
            {warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Sampling is an explicit choice above 50,000 rows (F1-AC3). */}
      {metadata.rows > 50000 && (
        <fieldset
          className="confirm__block"
          style={{ border: "1px solid var(--hairline)", borderRadius: 8, padding: 16 }}
        >
          <legend className="field-label" style={{ padding: "0 6px" }}>
            Rows to analyse
          </legend>
          <p className="small muted">
            This file has {metadata.rows.toLocaleString("en-US")} rows. Choose what to analyse:
          </p>
          <label className="small" style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <input type="radio" name="sampling" checked={samplingChoice === "sample"}
                   onChange={() => setSamplingChoice("sample")} />
            A seeded random sample of 50,000 rows (faster)
          </label>
          {!overHardLimit && (
            <label className="small" style={{ display: "flex", gap: 8, marginTop: 4 }}>
              <input type="radio" name="sampling" checked={samplingChoice === "all"}
                     onChange={() => setSamplingChoice("all")} />
              All {metadata.rows.toLocaleString("en-US")} rows
            </label>
          )}
        </fieldset>
      )}

      {blocked && (
        <p className="notice confirm__block">
          Fix the mapping above to continue: the outcome and group must be different columns, the
          group needs 2 to 10 values, both outcomes need at least 5 rows, and the positive value
          must appear in the outcome column.
        </p>
      )}

      <div className="confirm__actions">
        <button
          onClick={handleConfirm}
          disabled={blocked || needsSamplingChoice}
          className="btn btn--primary"
        >
          Run analysis
        </button>
        <button onClick={onCancel} className="btn btn--secondary">
          Cancel
        </button>
      </div>
    </div>
  );
}
