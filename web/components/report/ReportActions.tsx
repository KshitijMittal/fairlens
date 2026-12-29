"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { apiError } from "@/lib/apiError";

import type { Analysis } from "./types";

interface ShareRow {
  id: string;
  token?: string;
  created_at: string;
  last_viewed_at: string | null;
  view_count: number;
}

function tokenKey(analysisId: string, id: string): string {
  return `fl:share:${analysisId}:${id}`;
}

function savedToken(analysisId: string, id: string): string | undefined {
  try {
    return window.sessionStorage.getItem(tokenKey(analysisId, id)) ?? undefined;
  } catch {
    return undefined;
  }
}

function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function ReportActions({
  result,
  viewer = false,
}: {
  result: Analysis;
  viewer?: boolean;
  token?: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const originalTitle = useRef<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shares, setShares] = useState<ShareRow[]>([]);
  const [shareError, setShareError] = useState<string | null>(null);
  const [binding, setBinding] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const loadShares = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/analyses/${result.id}/shares`, {
        credentials: "include",
        cache: "no-store",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setShareError(apiError(body, res.status));
        return;
      }
      setShares((body.shares ?? []).map((row: ShareRow) => ({
        ...row,
        token: savedToken(result.id, row.id),
      })));
    } catch {
      setShareError("Your share links could not be loaded. Check your connection.");
    }
  }, [result.id]);

  useEffect(() => {
    if (!viewer) loadShares();
  }, [loadShares, viewer]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setMenuOpen(false);
      menuTriggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  function printReport(mode: "short" | "full") {
    originalTitle.current ??= document.title;
    document.documentElement.dataset.print = mode;
    const created = new Date(result.created_at).toISOString().slice(0, 10);
    document.title = `${result.dataset.name} - FairLens - ${created}`;
    setMenuOpen(false);
    if (mode === "full") {
      document.querySelectorAll<HTMLDetailsElement>("#method details")
        .forEach((details) => { details.open = true; });
    }
    window.print();
  }

  useEffect(() => {
    const restore = () => {
      delete document.documentElement.dataset.print;
      if (originalTitle.current !== null) document.title = originalTitle.current;
    };
    window.addEventListener("afterprint", restore);
    return () => window.removeEventListener("afterprint", restore);
  }, []);

  function downloadJson() {
    const name = result.dataset.name.replace(/\.[^.]+$/, "") || "fairlens-report";
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${name}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function openTechnical() {
    const details = document.querySelector<HTMLDetailsElement>("#method details");
    if (details) details.open = true;
    document.querySelector("#method")?.scrollIntoView({ behavior: "smooth" });
  }

  async function createShare() {
    setBinding(true);
    setShareError(null);
    try {
      const res = await fetch(`/api/v1/analyses/${result.id}/shares`, {
        method: "POST",
        credentials: "include",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setShareError(apiError(body, res.status));
        return;
      }
      try {
        window.sessionStorage.setItem(tokenKey(result.id, body.id), body.token);
      } catch {
        // Copying still works for this page view without storage.
      }
      setShares((rows) => [{ ...body, token: body.token }, ...rows]);
    } catch {
      setShareError("The share link could not be created. Check your connection.");
    } finally {
      setBinding(false);
    }
  }

  async function revokeShare(row: ShareRow) {
    setShareError(null);
    try {
      const res = await fetch(`/api/v1/shares/${encodeURIComponent(row.token ?? row.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setShareError(apiError(body, res.status));
        return;
      }
      setShares((rows) => rows.filter((item) => item.id !== row.id));
      try {
        window.sessionStorage.removeItem(tokenKey(result.id, row.id));
      } catch {
        // Storage can be unavailable; the share is still removed from the list.
      }
    } catch {
      setShareError("The link could not be revoked. Check your connection.");
    }
  }

  async function copyShare(row: ShareRow) {
    if (!row.token) return;
    const url = `${window.location.origin}/shared/${row.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(row.id);
      window.setTimeout(() => setCopied((current) => (current === row.id ? null : current)), 1600);
    } catch {
      setShareError("Copy failed. Select the link and copy it manually.");
    }
  }

  return (
    <div className="report-actions" data-testid="report-actions">
      <div className="report-actions__bar">
        <div className="report-actions__menu-wrap">
          <button
            ref={menuTriggerRef}
            type="button"
            className="btn btn--secondary"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            Report
          </button>
          {menuOpen && (
            <div className="report-actions__menu" role="menu" aria-label="Print report">
              <button type="button" role="menuitem" onClick={() => printReport("short")}>
                Short report
              </button>
              <button type="button" role="menuitem" onClick={() => printReport("full")}>
                Full report with method
              </button>
            </div>
          )}
        </div>
        <button type="button" className="btn btn--secondary" onClick={downloadJson}>
          JSON
        </button>
        <button type="button" className="btn btn--secondary" onClick={openTechnical}>
          Technical view
        </button>
        {!viewer && (
          <button
            type="button"
            className="btn btn--secondary"
            aria-expanded={shareOpen}
            onClick={() => setShareOpen((open) => !open)}
          >
            Share
          </button>
        )}
      </div>

      {!viewer && shareOpen && (
        <div className="share-panel" data-testid="share-panel">
          <p className="small muted">
            A share link shows the verdict, figures and narrative to anyone with the link.
            It never includes rows from your file.
          </p>
          {shareError && <p className="notice notice--mark" role="alert">{shareError}</p>}
          <div>
            <button type="button" className="btn btn--primary" onClick={createShare} disabled={binding}>
              {binding ? "Creating link." : "Create link"}
            </button>
          </div>
          {shares.length === 0 ? (
            <p className="small muted">No active share links.</p>
          ) : (
            <ul className="share-list">
              {shares.map((row) => (
                <li key={row.id} className="share-list__row" data-testid="share-row">
                  <div>
                    <p className="small">
                      Created {day(row.created_at)} · {row.view_count} {row.view_count === 1 ? "view" : "views"}
                    </p>
                    {row.token && (
                      <input
                        className="input mono share-list__url"
                        readOnly
                        aria-label="Share link"
                        value={`${typeof window !== "undefined" ? window.location.origin : ""}/shared/${row.token}`}
                        onFocus={(event) => event.currentTarget.select()}
                      />
                    )}
                  </div>
                  <div className="share-list__actions">
                    {row.token ? (
                      <button type="button" className="btn btn--secondary" onClick={() => copyShare(row)}>
                        {copied === row.id ? "Copied" : "Copy"}
                      </button>
                    ) : (
                      <span className="small faint">Copy unavailable after reload</span>
                    )}
                    <button type="button" className="btn btn--destructive" onClick={() => revokeShare(row)}>
                      Revoke
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
