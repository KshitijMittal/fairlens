"use client";

import { useEffect, useState } from "react";

import { apiError } from "@/lib/apiError";

import { type Analysis, STATE, fixed } from "./types";

interface RepairRow {
  strategy: string;
  label: string;
  changed_rows: number;
  changed_columns: string[];
  dropped_columns: string[];
  accuracy_before: number;
  parity_after: number | null;
  amplification_after: number | null;
  tpr_gap_after: number | null;
  accuracy_after: number;
  verdict_after: keyof typeof STATE;
  recommended: boolean;
  summary: string;
  download_token?: string;
}

interface Comparison {
  analysis_id: string;
  strategies: RepairRow[];
  recommended: string[];
  notice: string | null;
  note: string;
}

const MODEL_CHECKS = ["C2", "C3", "C4"];

function changed(row: RepairRow): string {
  if (row.strategy === "reweigh") return "+ instance_weight, no rows change";
  if (row.strategy === "resample") {
    return `${row.changed_rows.toLocaleString("en-US")} row changes`;
  }
  return row.dropped_columns.length
    ? `Removed ${row.dropped_columns.join(", ")}`
    : "Removed the sensitive column";
}

function figure(value: number | null): string {
  return value === null ? "—" : fixed(value);
}

function downloadUrl(id: string, row: RepairRow): string | null {
  return row.download_token
    ? `/api/v1/analyses/${id}/repairs/${row.strategy}/download?token=${row.download_token}`
    : null;
}

export default function Repairs({ result, viewer = false, token }: {
  result: Analysis;
  viewer?: boolean;
  token?: string;
}) {
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const offered = result.verdict === "fail" || result.verdict === "warn";
  const unjudged = result.checks.filter((check) => check.state === "inconclusive");

  useEffect(() => {
    let live = true;
    const url = viewer
      ? `/api/v1/shared/${token}/repairs`
      : `/api/v1/analyses/${result.id}/repairs`;
    fetch(url, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => { if (live && body) setComparison(body); })
      .catch(() => undefined)
      .finally(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, [result.id, viewer, token]);

  const toggle = (column: string) => {
    setSelected((current) =>
      current.includes(column) ? current.filter((item) => item !== column) : [...current, column]);
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    const form = new FormData();
    if (file) form.append("file", file);
    form.append("drop_columns", JSON.stringify(selected));
    try {
      const res = await fetch(`/api/v1/analyses/${result.id}/repairs`, {
        method: "POST",
        body: form,
      });
      const body = await res.json();
      if (!res.ok) {
        setError(apiError(body, res.status));
        return;
      }
      setComparison(body);
      setFile(null);
    } catch {
      setError("The repair could not run. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const needsFile = !result.dataset.sample;

  return (
    <div className="repairs" data-testid="repairs">
      <p className="muted">
        A repair changes the training data, not the past. Each option below is re-scored with
        the same folds and seed as the report above, so the comparison is like for like.
      </p>

      {!viewer && !offered && (
        <p className="small muted" data-testid="repairs-not-offered">
          {result.verdict === "pass"
            ? "All five checks passed, so there is nothing to repair. Download the report if you need a record."
            : `This report is inconclusive${unjudged.length > 0
                ? `: ${unjudged.map((check) => `${check.code} ${check.name}`).join(", ")} could not be judged`
                : ""}. A repair cannot create the rows or outcomes the data is missing.`}
        </p>
      )}

      {viewer && loaded && !(comparison && comparison.strategies.length > 0) && (
        <p className="small muted" data-testid="repairs-readonly-empty">
          This dataset was not stored, so repairs can only be run by the person who uploaded it.
        </p>
      )}

      {!viewer && offered && (
        <div className="repairs__controls">
          {!comparison && (
            <ul className="repairs__options small muted">
              <li><strong>Reweigh</strong> — no rows change; adds instance_weight = expected/actual for each group-outcome cell.</li>
              <li><strong>Resample</strong> — duplicates or drops rows to reach the expected group-outcome mix; capped at three times the original rows.</li>
              <li><strong>Drop sensitive column and proxies</strong> — retrains without the group column and any correlates you select. Historical checks (C1) cannot change.</li>
            </ul>
          )}
          {needsFile ? (
            <label className="repairs__file">
              <span>Upload the same file again</span>
              <input type="file" accept=".csv,.xlsx" onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
              }} />
              <span className="small muted">
                FairLens never stores your rows. This upload is checked against the report
                by SHA-256 and is used only for this repair.
              </span>
            </label>
          ) : (
            <p className="small muted">
              This is a bundled sample, so FairLens can re-run it without an upload.
            </p>
          )}

          {result.proxies.length > 0 && (
            <details className="repairs__proxies">
              <summary>Flagged correlates to drop as well</summary>
              <p className="small muted">
                The third option always drops the sensitive column. Add any flagged correlates
                above that you want removed with it.
              </p>
              {result.proxies.map((proxy) => (
                <label key={proxy.column} className="repairs__check">
                  <input type="checkbox" checked={selected.includes(proxy.column)}
                    onChange={() => toggle(proxy.column)} />
                  <span>
                    {proxy.column} · {proxy.measure === "cramers_v" ? "Cramér's V" : "correlation"}{" "}
                    {fixed(proxy.value)}
                  </span>
                </label>
              ))}
            </details>
          )}

          <button type="button" className="btn btn--primary" onClick={run}
            disabled={busy || (needsFile && !file)} data-testid="repair-run">
            {busy ? "Running three repairs…" : "Run repairs"}
          </button>
          {busy && (
            <p className="small muted" role="status">
              Three models are being trained. This takes a few seconds.
            </p>
          )}
        </div>
      )}

      {!viewer && error && (
        <p className="notice notice--mark" role="alert" data-testid="repair-error">{error}</p>
      )}

      {(viewer || offered) && comparison && comparison.strategies.length > 0 && (
        <>
          <div style={{ overflowX: "auto" }}>
            <table data-testid="repair-table">
              <caption>Repair comparison</caption>
              <thead>
                <tr>
                  <th scope="col">Option</th>
                  <th scope="col">What changed</th>
                  <th scope="col" className="numeric">Model parity</th>
                  <th scope="col" className="numeric">Amplification</th>
                  <th scope="col" className="numeric">Equal-opportunity gap</th>
                  <th scope="col" className="numeric">Accuracy</th>
                  <th scope="col">Verdict after</th>
                  {!viewer && <th scope="col">File</th>}
                </tr>
              </thead>
              <tbody>
                {comparison.strategies.map((row) => {
                  const token = downloadUrl(result.id, row);
                  const state = STATE[row.verdict_after];
                  return [
                    <tr key={row.strategy} data-testid={`repair-row-${row.strategy}`}>
                      <th scope="row">
                        {row.label}
                        {row.recommended && (
                          <span className="repairs__badge" data-testid="repair-recommended">
                            Recommended
                          </span>
                        )}
                      </th>
                      <td>{changed(row)}</td>
                      <td className="numeric">{figure(row.parity_after)}</td>
                      <td className="numeric">{figure(row.amplification_after)}</td>
                      <td className="numeric">{figure(row.tpr_gap_after)}</td>
                      <td className="numeric">
                        {fixed(row.accuracy_after)}
                        <span className="small muted">
                          {" "}(before {fixed(row.accuracy_before)})
                        </span>
                      </td>
                      <td>
                        <span className={`chip chip--${row.verdict_after}`}>
                          <span aria-hidden="true">{state.glyph}</span> {state.word}
                        </span>
                      </td>
                      {!viewer && (
                        <td>
                          {token ? (
                            <a href={token} download>Download CSV</a>
                          ) : (
                            <span className="small muted">Run again for the file</span>
                          )}
                        </td>
                      )}
                    </tr>,
                    <tr key={`${row.strategy}-summary`} className="repairs__summary">
                      <td colSpan={viewer ? 7 : 8} className="small muted">{row.summary}</td>
                    </tr>,
                  ];
                })}
              </tbody>
            </table>
          </div>
          {comparison.notice && (
            <p className="repairs__notice" data-testid="repair-notice">{comparison.notice}</p>
          )}
          <p className="small muted">{comparison.note}</p>
        </>
      )}
    </div>
  );
}
