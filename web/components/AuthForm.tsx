"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import PasswordField, { passwordProblems } from "@/components/PasswordField";
import { apiError } from "@/lib/apiError";

export type AuthMode = "signin" | "signup";

// One form, two hosts: the /login and /signup routes and the app-bar dialog
// (UI_UX 5.4). Both call the same endpoints; only the shell differs.
export default function AuthForm({
  mode,
  onSuccess,
  onSwitch,
}: {
  mode: AuthMode;
  onSuccess: () => void;
  onSwitch: (mode: AuthMode) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    fetch("/api/v1/auth/providers")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => setGoogle(Boolean(body?.google)))
      .catch(() => setGoogle(false));
  }, []);

  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get("error");
    if (!reason) return;
    const messages: Record<string, string> = {
      google_account_exists:
        "An account with this email already exists. Sign in with your email and password.",
      google_denied: "Google sign-in was cancelled.",
      email_not_verified: "Your Google email address is not verified.",
      invalid_state: "Google sign-in expired. Try again.",
      invalid_verifier: "Google sign-in expired. Try again.",
    };
    setError(messages[reason] ?? "Google sign-in could not be completed. Try again.");
  }, []);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitted(true);
    if (mode === "signup" && passwordProblems(password).length > 0) return;
    setBusy(true);
    try {
      const res = await fetch(mode === "signin" ? "/api/v1/auth/login" : "/api/v1/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(
          mode === "signin"
            ? { email, password }
            : { email, password, display_name: displayName || undefined },
        ),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(apiError(body, res.status, res.headers.get("Retry-After")));
        return;
      }
      onSuccess();
    } catch {
      setError("The service could not be reached.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="form">
      <div className="field">
        <label htmlFor="auth-email">Email</label>
        <input
          id="auth-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
          autoFocus
          className="input"
        />
      </div>

      {mode === "signup" && (
        <div className="field">
          <label htmlFor="auth-name">Display name (optional)</label>
          <input
            id="auth-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={100}
            className="input"
          />
        </div>
      )}

      {mode === "signin" ? (
        <div className="field">
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            className="input"
          />
        </div>
      ) : (
        <PasswordField id="auth-password" value={password} onChange={setPassword} submitted={submitted} />
      )}

      {error && (
        <p className="notice" role="alert" tabIndex={-1} ref={errorRef}>
          {error}
        </p>
      )}

      <button type="submit" disabled={busy} className="btn btn--primary btn--wide">
        {busy
          ? mode === "signin" ? "Signing in…" : "Creating account…"
          : mode === "signin" ? "Sign in" : "Create account"}
      </button>

      {google && (
        <>
          <p className="label" style={{ textAlign: "center", margin: "8px 0 0" }}>
            or
          </p>
          <button
            type="button"
            onClick={() => {
              window.location.href = "/api/v1/auth/google/start";
            }}
            className="btn btn--secondary btn--wide"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ marginRight: 8 }}>
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google
          </button>
        </>
      )}

      <p className="auth-switch">
        {mode === "signin" ? (
          <>
            No account?{" "}
            <button type="button" className="btn btn--text" onClick={() => onSwitch("signup")}>
              Create one
            </button>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <button type="button" className="btn btn--text" onClick={() => onSwitch("signin")}>
              Sign in
            </button>
          </>
        )}
      </p>
      <p className="auth-switch">
        <Link href="/reset">Forgot your password?</Link>
      </p>
    </form>
  );
}
