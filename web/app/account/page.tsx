"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/AuthProvider";
import PasswordField, { passwordProblems } from "@/components/PasswordField";
import { apiError } from "@/lib/apiError";

type ThemePref = "system" | "light" | "dark";

interface Account {
  id: string;
  email: string;
  display_name: string | null;
  has_password: boolean;
  counts: {
    sessions: number;
    tokens: number;
    analyses: number;
    checks: number;
    groups: number;
    narratives: number;
    repairs: number;
    chats: number;
    shares: number;
    cache: number;
  };
}

const DELETE_PHRASE = "delete my account";

function count(value: number, one: string, many: string): string {
  return `${value.toLocaleString("en-US")} ${value === 1 ? one : many}`;
}

function applyTheme(pref: ThemePref): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  if (pref === "system") {
    document.cookie = `theme=; Max-Age=0; path=/; SameSite=Lax${secure}`;
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.cookie = `theme=${pref}; Max-Age=31536000; path=/; SameSite=Lax${secure}`;
    document.documentElement.dataset.theme = pref;
  }
}

export default function AccountPage() {
  const { user, loading: authLoading, openAuth, refresh } = useAuth();
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [themePref, setThemePref] = useState<ThemePref>("system");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordSubmitted, setPasswordSubmitted] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);

  const [phrase, setPhrase] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const current = document.documentElement.dataset.theme;
    setThemePref(current === "light" || current === "dark" ? current : "system");
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    let live = true;
    setAccountError(null);
    fetch("/api/v1/account", { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!live) return;
        if (!res.ok) {
          setAccountError(apiError(body, res.status));
          return;
        }
        setAccount(body);
      })
      .catch(() => {
        if (live) setAccountError("Your account details could not be loaded. Check your connection.");
      });
    return () => { live = false; };
  }, [authLoading, user]);

  function changeTheme(next: ThemePref) {
    setThemePref(next);
    applyTheme(next);
    router.refresh();
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordMessage(null);
    setPasswordSubmitted(true);
    if (passwordProblems(newPassword).length > 0) return;
    setPasswordBusy(true);
    try {
      const res = await fetch("/api/v1/account/password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setPasswordError(apiError(body, res.status));
        return;
      }
      setPasswordMessage(body?.message ?? "Password changed. Other sessions have been signed out.");
      setCurrentPassword("");
      setNewPassword("");
      setPasswordSubmitted(false);
    } catch {
      setPasswordError("The password could not be changed. Check your connection.");
    } finally {
      setPasswordBusy(false);
    }
  }

  async function deleteAccount() {
    if (phrase.trim().toLowerCase() !== DELETE_PHRASE) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/v1/account/delete", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: phrase }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setDeleteError(apiError(body, res.status));
        return;
      }
      await refresh();
      router.push("/?account=deleted");
      router.refresh();
    } catch {
      setDeleteError("The account could not be deleted. Check your connection.");
    } finally {
      setDeleting(false);
    }
  }

  if (!authLoading && !user) {
    return (
      <main className="page shell">
        <h1>Account</h1>
        <p className="page__sub muted">Sign in to manage your account.</p>
        <button type="button" className="btn btn--primary" onClick={() => openAuth("signin")}>
          Sign in
        </button>
      </main>
    );
  }

  if (authLoading) {
    return (
      <main className="page shell">
        <h1>Account</h1>
        <p className="muted" style={{ marginTop: 12 }}>Checking your session.</p>
      </main>
    );
  }

  const canDelete = phrase.trim().toLowerCase() === DELETE_PHRASE;

  return (
    <main className="page shell account">
      <h1>Account</h1>
      <p className="page__sub muted">Your identity, appearance and data on FairLens.</p>

      <section className="account__section">
        <h2>Sign-in</h2>
        <div className="account__panel">
          <p><strong>{account?.display_name || user?.display_name || "Account"}</strong></p>
          <p className="muted">{account?.email || user?.email}</p>
          <p className="small muted" style={{ marginTop: 8 }}>
            How you sign in:{" "}
            <span data-testid="signin-method">
              {account ? (account.has_password ? "Email and password" : "Google") : "Loading."}
            </span>
          </p>
        </div>
      </section>

      <section className="account__section">
        <h2>Appearance</h2>
        <fieldset className="account__theme" aria-label="Appearance">
          <legend className="field-label">Appearance</legend>
          <div className="account__theme-options">
            {(["system", "light", "dark"] as ThemePref[]).map((value) => (
              <label key={value} className="account__theme-option">
                <input
                  type="radio"
                  name="theme"
                  value={value}
                  checked={themePref === value}
                  onChange={() => changeTheme(value)}
                />
                <span>{value === "system" ? "System" : value === "light" ? "Light" : "Dark"}</span>
              </label>
            ))}
          </div>
          <p className="small muted">
            System follows your device. The choice is stored in a cookie and applies to every page.
          </p>
        </fieldset>
      </section>

      {accountError && (
        <p className="notice notice--mark" role="alert">{accountError}</p>
      )}

      {account?.has_password && (
        <section className="account__section">
          <h2>Password</h2>
          <form className="form account__panel" onSubmit={changePassword}>
            <div className="field">
              <label htmlFor="current-password">Current password</label>
              <input
                id="current-password"
                type="password"
                className="input"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                autoComplete="current-password"
                maxLength={128}
              />
            </div>
            <PasswordField
              id="new-password"
              label="New password"
              value={newPassword}
              onChange={setNewPassword}
              submitted={passwordSubmitted}
              autoComplete="new-password"
            />
            {passwordError && (
              <p className="notice notice--mark" role="alert">{passwordError}</p>
            )}
            {passwordMessage && (
              <p className="notice notice--success" role="status">{passwordMessage}</p>
            )}
            <div>
              <button type="submit" className="btn btn--primary" disabled={passwordBusy}>
                {passwordBusy ? "Changing password." : "Change password"}
              </button>
            </div>
            <p className="small muted">
              Changing your password signs out every other session.
            </p>
          </form>
        </section>
      )}

      {account && (
        <section className="account__section">
          <h2>Delete account</h2>
          <div className="account__panel account__danger">
            <p>Deleting your account permanently removes everything it holds:</p>
            <ul className="account__counts" data-testid="delete-counts">
              <li>{count(account.counts.analyses, "analysis", "analyses")}</li>
              <li>{count(account.counts.shares, "share link", "share links")}</li>
              <li>{count(account.counts.chats, "chat message", "chat messages")}</li>
              <li>
                {count(account.counts.checks, "check row", "check rows")},{" "}
                {count(account.counts.groups, "group row", "group rows")},{" "}
                {count(account.counts.narratives, "narrative", "narratives")},{" "}
                {count(account.counts.repairs, "repair row", "repair rows")} and{" "}
                {count(account.counts.cache, "cached response", "cached responses")}
              </li>
              <li>
                {count(account.counts.sessions, "session", "sessions")} and{" "}
                {count(account.counts.tokens, "reset token", "reset tokens")}
              </li>
            </ul>
            <p className="small muted">
              This signs out every session, kills every share link immediately and cannot be undone.
            </p>
            <div className="field">
              <label htmlFor="delete-confirmation">
                Type <span className="mono">{DELETE_PHRASE}</span> to confirm
              </label>
              <input
                id="delete-confirmation"
                className="input"
                value={phrase}
                onChange={(event) => setPhrase(event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            {deleteError && (
              <p className="notice notice--mark" role="alert">{deleteError}</p>
            )}
            <div>
              <button
                type="button"
                className="btn btn--destructive"
                disabled={!canDelete || deleting}
                onClick={deleteAccount}
              >
                {deleting ? "Deleting." : "Delete everything"}
              </button>
            </div>
            {deleting && (
              <p className="small muted" role="status">Deleting your account and its data.</p>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
