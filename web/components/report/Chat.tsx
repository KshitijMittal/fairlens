"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { apiError } from "@/lib/apiError";

import type { Analysis } from "./types";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  body: string;
  citations: string[];
}

export default function Chat({
  result,
  viewer = false,
  token,
}: {
  result: Analysis;
  viewer?: boolean;
  token?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputId = `chat-question-${result.id}`;
  const endpoint = viewer
    ? `/api/v1/shared/${token}/chat`
    : `/api/v1/analyses/${result.id}/chat`;

  const load = useCallback(async () => {
    if (viewer || loaded) return;
    setLoaded(true);
    try {
      const res = await fetch(endpoint, { credentials: "include", cache: "no-store" });
      if (!res.ok) return;
      const body = await res.json();
      setMessages((body.messages ?? []).map((row: {
        id: string | number; role: "user" | "assistant"; body: string; citations?: string[];
      }) => ({
        id: String(row.id),
        role: row.role,
        body: row.body,
        citations: row.citations ?? [],
      })));
    } catch {
      // A missing transcript is not worth blocking the report.
    }
  }, [endpoint, loaded, viewer]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages]);

  async function ask(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setQuestion("");
    setMessages((rows) => [...rows, {
      id: `local-${Date.now()}`, role: "user", body: text, citations: [],
    }]);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(apiError(body, res.status, res.headers.get("Retry-After")));
        return;
      }
      setMessages((rows) => [...rows, {
        id: `answer-${Date.now()}`,
        role: "assistant",
        body: body.answer,
        citations: body.citations ?? [],
      }]);
    } catch {
      setError("The question could not be answered. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      className="chat"
      data-testid="chat"
      onToggle={(event) => {
        if (event.currentTarget.open) void load();
      }}
    >
      <summary>Ask a question about this report</summary>
      <div className="chat__body">
        <p className="small muted">
          {viewer
            ? "Answers are grounded in this shared report only. Questions from this view are not saved."
            : "Answers are grounded in this report only. Your questions are saved with the analysis."}
        </p>
        {messages.length > 0 && (
          <div className="chat__messages" ref={listRef} aria-live="polite">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`chat__message chat__message--${message.role}`}
                data-testid={`chat-message-${message.role}`}
              >
                <p className="label">{message.role === "user" ? "You" : "FairLens"}</p>
                <p>{message.body}</p>
                {message.citations.length > 0 && (
                  <p className="small faint chat__citations">
                    Sources: {message.citations.join(", ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
        {error && <p className="notice notice--mark" role="alert">{error}</p>}
        <form className="chat__form" onSubmit={ask}>
          <label className="field-label" htmlFor={inputId}>Ask a question</label>
          <div className="chat__row">
            <input
              id={inputId}
              className="input"
              value={question}
              maxLength={2000}
              placeholder="Why did it fail?"
              disabled={busy}
              onChange={(event) => setQuestion(event.target.value)}
            />
            <button type="submit" className="btn btn--primary" disabled={busy || !question.trim()}>
              {busy ? "Answering." : "Ask"}
            </button>
          </div>
        </form>
      </div>
    </details>
  );
}
