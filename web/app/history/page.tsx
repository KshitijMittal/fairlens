"use client";

import Link from "next/link";

import AnalyseLink from "@/components/AnalyseLink";
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { STATE, type VerdictState } from "@/components/report/types";
import { apiError } from "@/lib/apiError";

interface HistoryRow {
  id: string;
  dataset_name: string;
  is_sample: boolean;
  row_count: number;
  column_count: number;
  verdict: VerdictState;
  deciding_checks: string[];
  created_at: string;
}

const PAGE_SIZE = 20;

function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

export default function HistoryPage() {
  const { user, loading: authLoading, openAuth } = useAuth();
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [deleting, setDeleting] = useState<HistoryRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [includeSamples, setIncludeSamples] = useState(true);

  const fetchRows = useCallback(async (offset: number, replace: boolean) => {
    if (replace) {
      setLoading(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }
    try {
      const res = await fetch(
        `/api/v1/analyses?limit=${PAGE_SIZE}&offset=${offset}` +
          `&include_samples=${includeSamples}`,
        { credentials: "include", cache: "no-store" },
      );
      if (res.status === 401) {
        setRows([]);
        setError(null);
        return;
      }
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(apiError(body, res.status));
        return;
      }
      const page: HistoryRow[] = body.analyses ?? [];
      setRows((current) => (replace ? page : [...current, ...page]));
      setHasMore(page.length === PAGE_SIZE);
    } catch {
      setError("The list may be out of date. Check your connection and retry.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [includeSamples]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setRows([]);
      setLoading(false);
      return;
    }
    fetchRows(0, true);
  }, [authLoading, user, fetchRows]);

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/v1/analyses/${deleting.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setDeleteError(apiError(body, res.status));
        return;
      }
      setRows((current) => current.filter((row) => row.id !== deleting.id));
      setDeleting(null);
    } catch {
      setDeleteError("The analysis could not be deleted. Check your connection.");
    } finally {
      setDeleteBusy(false);
    }
  }

  if (!authLoading && !user) {
    return (
      <main className="page page--history">
        <header className="page-band">
          <div className="shell">
            <p className="label">Workspace</p>
            <h1>History</h1>
            <p className="page__sub">Sign in to see the analyses attached to your account.</p>
          </div>
        </header>
        <div className="shell page-body">
          <button type="button" className="btn btn--primary" onClick={() => openAuth("signin")}>
            Sign in
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="page page--history">
      <header className="page-band">
        <div className="shell">
          <p className="label">Workspace</p>
          <h1>History</h1>
          <p className="page__sub">
            Every analysis this account has run, newest first.
          </p>
        </div>
      </header>

      <div className="shell page-body">
      <div className="history__filter" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => setIncludeSamples((current) => !current)}
        >
          {includeSamples ? "Hide samples" : "Show samples"}
        </button>
        {!includeSamples && (
          <p className="small muted" data-testid="samples-filtered-note">
            Sample analyses are hidden.
          </p>
        )}
      </div>
      {error && (
        <p className="notice notice--mark" role="alert">
          {error}{" "}
          <button type="button" className="btn btn--text" onClick={() => fetchRows(0, true)}>
            Retry
          </button>
        </p>
      )}

      {loading ? (
        <div className="history-list" aria-label="Loading history">
          {[0, 1, 2].map((item) => (
            <div key={item} className="history-row history-row--skeleton" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="empty-state">
          <p className="muted">You have not run an analysis yet.</p>
          <div className="empty-state__actions">
            <Link href="/#samples" className="btn btn--secondary">Run a sample</Link>
            <AnalyseLink className="btn btn--primary">Upload a file</AnalyseLink>
          </div>
        </div>
      ) : (
        <>
          <ul className="history-list" data-testid="history-list">
            {rows.map((row) => {
              const state = STATE[row.verdict];
              return (
                <li key={row.id} className="history-row" data-testid="history-row">
                  <div className="history-row__main">
                    <div className="history-row__title">
                      <span className="history-row__name">{row.dataset_name}</span>
                      {row.is_sample && (
                        <span className="chip" data-testid="sample-chip">Sample</span>
                      )}
                    </div>
                    <p className="small muted">
                      {day(row.created_at)} · {row.row_count.toLocaleString("en-US")} rows ·{" "}
                      {row.column_count} columns
                    </p>
                    {row.deciding_checks.length > 0 && (
                      <p className="small muted">
                        Deciding checks: <span className="mono">{row.deciding_checks.join(", ")}</span>
                      </p>
                    )}
                  </div>
                  <div className="history-row__side">
                    <span className={`chip chip--${row.verdict}`}>
                      <span aria-hidden="true">{state.glyph}</span> {state.word}
                    </span>
                    <div className="history-row__actions">
                      <Link href={`/analysis/${row.id}`} className="btn btn--secondary">Open</Link>
                      <button
                        type="button"
                        className="btn btn--destructive"
                        onClick={() => { setDeleting(row); setDeleteError(null); }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {hasMore && (
            <div className="history__more">
              <button
                type="button"
                className="btn btn--secondary"
                disabled={loadingMore}
                onClick={() => fetchRows(rows.length, false)}
              >
                {loadingMore ? "Loading." : "Load more"}
              </button>
            </div>
          )}
        </>
      )}
      </div>

      {deleting && (
        <dialog open className="confirm-dialog" aria-labelledby="delete-analysis-title">
          <h2 id="delete-analysis-title">Delete this analysis?</h2>
          <p className="muted" style={{ marginTop: 12 }}>
            Delete <strong>{deleting.dataset_name}</strong>? This removes the analysis, its
            checks, groups, repairs, chat messages and share links. Share links stop working
            immediately, and this cannot be undone.
          </p>
          {deleteError && <p className="notice notice--mark" role="alert">{deleteError}</p>}
          <div className="confirm-dialog__actions">
            <button
              type="button"
              className="btn btn--destructive"
              onClick={confirmDelete}
              disabled={deleteBusy}
            >
              {deleteBusy ? "Deleting." : "Delete"}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setDeleting(null)}
              disabled={deleteBusy}
            >
              Cancel
            </button>
          </div>
        </dialog>
      )}
    </main>
  );
}
