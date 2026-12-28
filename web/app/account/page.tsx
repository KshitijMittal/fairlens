"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/AuthProvider";
import PasswordField, { passwordProblems } from "@/components/PasswordField";
import PasswordInput from "@/components/PasswordInput";
import { apiError } from "@/lib/apiError";
import {
  EMPTY_PROFILE,
  EXPERIENCE_OPTIONS,
  profileFromAccount,
  ROLE_OPTIONS,
  SECTOR_OPTIONS,
  TEAM_SIZE_OPTIONS,
  USE_CASE_OPTIONS,
  type ProfileFields,
} from "@/lib/profile";

type ThemePref = "system" | "light" | "dark";

interface Account {
  id: string;
  email: string;
  display_name: string | null;
  job_title: string | null;
  job_role: string | null;
  organisation: string | null;
  sector: string | null;
  team_size: string | null;
  use_case: string | null;
  experience_level: string | null;
  has_password: boolean;
  sign_in_method: "email_password" | "google";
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

  const [profile, setProfile] = useState<ProfileFields>(EMPTY_PROFILE);
  const [savedProfile, setSavedProfile] = useState<ProfileFields>(EMPTY_PROFILE);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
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
        const loaded = body as Account;
        const fields = profileFromAccount(loaded);
        setAccount(loaded);
        setProfile(fields);
        setSavedProfile(fields);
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

  function setField(key: keyof ProfileFields, value: string) {
    setProfile((current) => ({ ...current, [key]: value }));
    setProfileMessage(null);
    setProfileError(null);
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setProfileBusy(true);
    setProfileError(null);
    setProfileMessage(null);
    try {
      const res = await fetch("/api/v1/account/profile", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setProfileError(apiError(body, res.status));
        return;
      }
      const saved: ProfileFields = {
        display_name: body?.display_name ?? "",
        job_title: body?.job_title ?? "",
        job_role: body?.job_role ?? "",
        organisation: body?.organisation ?? "",
        sector: body?.sector ?? "",
        team_size: body?.team_size ?? "",
        use_case: body?.use_case ?? "",
        experience_level: body?.experience_level ?? "",
      };
      setProfile(saved);
      setSavedProfile(saved);
      setAccount((current) => (current ? { ...current, ...saved } : current));
      setProfileMessage(body?.message ?? "Account details saved.");
      await refresh();
    } catch {
      setProfileError("Your details could not be saved. Check your connection.");
    } finally {
      setProfileBusy(false);
    }
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordMessage(null);
    setPasswordSubmitted(true);
    if (passwordProblems(newPassword).length > 0) return;
    if (newPassword === currentPassword) {
      setPasswordError("New password must be different from your current password.");
      return;
    }
    if (confirmPassword !== newPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    }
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
        setPasswordError(apiError(body, res.status, res.headers.get("Retry-After")));
        return;
      }
      setPasswordMessage(body?.message ?? "Password changed. Other sessions have been signed out.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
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
      <main className="page page--account account">
        <header className="page-band">
          <div className="shell">
            <p className="label">Workspace</p>
            <h1>Account</h1>
            <p className="page__sub">Sign in to manage your account.</p>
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

  if (authLoading) {
    return (
      <main className="page page--account account">
        <header className="page-band">
          <div className="shell">
            <p className="label">Workspace</p>
            <h1>Account</h1>
            <p className="page__sub">Checking your session.</p>
          </div>
        </header>
      </main>
    );
  }

  const canDelete = phrase.trim().toLowerCase() === DELETE_PHRASE;
  const profileDirty = (Object.keys(profile) as (keyof ProfileFields)[]).some(
    (key) => profile[key].trim() !== savedProfile[key],
  );
  const signInMethod = account
    ? account.sign_in_method === "email_password" ? "Email and password" : "Google"
    : "Loading.";
  const sameAsCurrent = currentPassword.length > 0 && newPassword === currentPassword;
  const passwordsMatch = confirmPassword.length > 0 && confirmPassword === newPassword;
  const showConfirmProblem =
    (confirmPassword.length > 0 || passwordSubmitted) && confirmPassword !== newPassword;
  const canChangePassword =
    currentPassword.length > 0 &&
    passwordProblems(newPassword).length === 0 &&
    !sameAsCurrent &&
    passwordsMatch &&
    !passwordBusy;

  return (
    <main className="page page--account account">
      <header className="page-band">
        <div className="shell">
          <p className="label">Workspace</p>
          <h1>Account</h1>
          <p className="page__sub">Your details, sign-in, appearance and data on FairLens.</p>
        </div>
      </header>

      <div className="shell account__grid">
      <section className="account__section">
        <h2>Account details</h2>
        <div className="account__panel account__details">
          {accountError && (
            <p className="notice notice--mark" role="alert">{accountError}</p>
          )}

          <form className="form account__profile" onSubmit={saveProfile}>
            <div className="account__details-grid">
              <div className="field">
                <label htmlFor="account-display-name">Display name</label>
                <input
                  id="account-display-name"
                  className="input"
                  value={profile.display_name}
                  onChange={(event) => setField("display_name", event.target.value)}
                  maxLength={100}
                  autoComplete="name"
                  disabled={!account || profileBusy}
                />
              </div>
              <div className="field">
                <label htmlFor="account-job-title">Job title</label>
                <input
                  id="account-job-title"
                  className="input"
                  value={profile.job_title}
                  onChange={(event) => setField("job_title", event.target.value)}
                  maxLength={80}
                  autoComplete="organization-title"
                  disabled={!account || profileBusy}
                />
              </div>
              <div className="field">
                <label htmlFor="account-role">Role</label>
                <select
                  id="account-role"
                  className="select"
                  value={profile.job_role}
                  onChange={(event) => setField("job_role", event.target.value)}
                  disabled={!account || profileBusy}
                >
                  {ROLE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="account-organisation">Organisation</label>
                <input
                  id="account-organisation"
                  className="input"
                  value={profile.organisation}
                  onChange={(event) => setField("organisation", event.target.value)}
                  maxLength={120}
                  autoComplete="organization"
                  disabled={!account || profileBusy}
                />
              </div>
              <div className="field">
                <label htmlFor="account-sector">Sector</label>
                <select
                  id="account-sector"
                  className="select"
                  value={profile.sector}
                  onChange={(event) => setField("sector", event.target.value)}
                  disabled={!account || profileBusy}
                >
                  {SECTOR_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="account-team-size">Team size</label>
                <select
                  id="account-team-size"
                  className="select"
                  value={profile.team_size}
                  onChange={(event) => setField("team_size", event.target.value)}
                  disabled={!account || profileBusy}
                >
                  {TEAM_SIZE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="account-use-case">Primary use</label>
                <select
                  id="account-use-case"
                  className="select"
                  value={profile.use_case}
                  onChange={(event) => setField("use_case", event.target.value)}
                  disabled={!account || profileBusy}
                >
                  {USE_CASE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="account-experience">Experience with fairness</label>
                <select
                  id="account-experience"
                  className="select"
                  value={profile.experience_level}
                  onChange={(event) => setField("experience_level", event.target.value)}
                  disabled={!account || profileBusy}
                >
                  {EXPERIENCE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="account-email">Email address</label>
                <input
                  id="account-email"
                  className="input"
                  value={account?.email ?? user?.email ?? ""}
                  readOnly
                />
              </div>
              <div className="field">
                <label htmlFor="sign-in-method">Sign-in method</label>
                <input
                  id="sign-in-method"
                  className="input"
                  data-testid="signin-method"
                  value={signInMethod}
                  readOnly
                />
              </div>
            </div>

            {profileError && (
              <p className="notice notice--mark" role="alert">{profileError}</p>
            )}
            {profileMessage && (
              <p className="notice notice--success" role="status">{profileMessage}</p>
            )}
            <div className="account__actions">
              <button
                type="submit"
                className="btn btn--primary"
                disabled={!account || !profileDirty || profileBusy}
              >
                {profileBusy ? "Saving." : "Save details"}
              </button>
            </div>
            <p className="small muted">
              Stored with your account and removed when you delete it. These details are never
              sent with a file or used in an analysis.
            </p>
          </form>

          {account?.has_password && (
            <>
              <div className="account__divider" />
              <div className="account__subhead">
                <h3>Change password</h3>
                <p className="small muted">
                  Updating it signs out every other session but keeps you signed in here.
                </p>
              </div>
              <form className="form" onSubmit={changePassword}>
                <div className="field">
                  <label htmlFor="current-password">Current password</label>
                  <PasswordInput
                    id="current-password"
                    value={currentPassword}
                    onChange={setCurrentPassword}
                    autoComplete="current-password"
                    disabled={passwordBusy}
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
                {sameAsCurrent && (
                  <p className="hint hint--problem" role="alert">
                    New password must be different from your current password.
                  </p>
                )}
                <div className="field">
                  <label htmlFor="confirm-password">Confirm new password</label>
                  <PasswordInput
                    id="confirm-password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    autoComplete="new-password"
                    invalid={showConfirmProblem}
                    describedBy="confirm-password-hint"
                    disabled={passwordBusy}
                  />
                  <div id="confirm-password-hint" aria-live="polite" style={{ minHeight: 18 }}>
                    {showConfirmProblem && (
                      <p className="hint hint--problem">
                        {confirmPassword.length === 0
                          ? "Confirm your new password."
                          : "The new passwords do not match."}
                      </p>
                    )}
                  </div>
                </div>
                {passwordError && (
                  <p className="notice notice--mark" role="alert">{passwordError}</p>
                )}
                {passwordMessage && (
                  <p className="notice notice--success" role="status">{passwordMessage}</p>
                )}
                <div>
                  <button type="submit" className="btn btn--primary" disabled={!canChangePassword}>
                    {passwordBusy ? "Changing password." : "Change password"}
                  </button>
                </div>
                <p className="small muted">
                  Your current password is required. After 5 incorrect attempts, password changes
                  are locked until the next hour. Changing your password signs out every other session.
                </p>
              </form>
            </>
          )}

          {account && !account.has_password && (
            <>
              <div className="account__divider" />
              <p className="small muted">
                You sign in with Google. Password changes are not available for this account.
              </p>
            </>
          )}
        </div>
      </section>

      <div className="account__side">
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
      </div>
      </div>
    </main>
  );
}
