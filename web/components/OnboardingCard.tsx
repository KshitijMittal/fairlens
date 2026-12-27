"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import { useAuth } from "@/components/AuthProvider";
import { apiError } from "@/lib/apiError";
import {
  EMPTY_PROFILE,
  EXPERIENCE_OPTIONS,
  mandatoryComplete,
  profileFromAccount,
  ROLE_OPTIONS,
  SECTOR_OPTIONS,
  TEAM_SIZE_OPTIONS,
  USE_CASE_OPTIONS,
  type ProfileFields,
} from "@/lib/profile";

// Pages where the card would interrupt a public task or auth flow.
const CONCEALED = new Set(["/login", "/signup", "/reset", "/reset/confirm", "/privacy"]);

export default function OnboardingCard() {
  const { user, loading, refresh } = useAuth();
  const pathname = usePathname();
  const concealed = !pathname || pathname.startsWith("/shared/") || CONCEALED.has(pathname);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [profile, setProfile] = useState<ProfileFields>(EMPTY_PROFILE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user || concealed) {
      setOpen(false);
      return;
    }
    let live = true;
    fetch("/api/v1/account", { credentials: "include", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!live || !body) return;
        const fields = profileFromAccount(body);
        if (mandatoryComplete(fields)) {
          setOpen(false);
          return;
        }
        setProfile(fields);
        setStep(1);
        setError(null);
        setOpen(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [user?.id, loading, concealed]);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) {
      node.close();
      return;
    }
    if (open) {
      node.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    }
  }, [open, step]);

  const canContinue = mandatoryComplete(profile);

  function setField<K extends keyof ProfileFields>(key: K, value: ProfileFields[K]) {
    setProfile((current) => ({ ...current, [key]: value }));
    setError(null);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/account/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(profile),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(apiError(body, res.status));
        return;
      }
      setOpen(false);
      await refresh();
    } catch {
      setError("The service could not be reached.");
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (step === 1) {
      if (!canContinue) return;
      setError(null);
      setStep(2);
      return;
    }
    void save();
  }

  return (
    <dialog
      ref={dialog}
      className="onboard"
      data-testid="onboarding"
      data-step={step}
      aria-labelledby="onboard-title"
      aria-describedby="onboard-sub"
      onCancel={(event) => {
        event.preventDefault();
        if (step === 2 && !busy) void save();
      }}
    >
      {open && (
        <div className="onboard__body">
          <div className="onboard__head">
            <p className="label onboard__step">
              Step {step} of 2{step === 2 ? " · Optional" : ""}
            </p>
            <h2 id="onboard-title">
              {step === 1 ? "Finish setting up your account" : "Tell us more about your work"}
            </h2>
            <p id="onboard-sub" className="small muted">
              {step === 1
                ? "Add your name, role and primary use to continue."
                : "These optional details are saved to your account. You can change them later in Account, or skip for now."}
            </p>
            <div className="onboard__progress" aria-hidden="true">
              <span data-active={step === 1 || undefined} />
              <span data-active={step === 2 || undefined} />
            </div>
          </div>

          <form className="form" onSubmit={handleSubmit}>
            {step === 1 ? (
              <div className="onboard__fields">
                <div className="field field--full">
                  <label htmlFor="onboard-name">Display name</label>
                  <input
                    id="onboard-name"
                    className="input"
                    value={profile.display_name}
                    onChange={(event) => setField("display_name", event.target.value)}
                    maxLength={100}
                    autoComplete="name"
                    required
                    data-autofocus
                  />
                </div>
                <div className="field">
                  <label htmlFor="onboard-role">Role</label>
                  <select
                    id="onboard-role"
                    className="select"
                    value={profile.job_role}
                    onChange={(event) => setField("job_role", event.target.value)}
                    required
                  >
                    {ROLE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="onboard-use-case">Primary use</label>
                  <select
                    id="onboard-use-case"
                    className="select"
                    value={profile.use_case}
                    onChange={(event) => setField("use_case", event.target.value)}
                    required
                  >
                    {USE_CASE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="onboard__fields">
                <div className="field">
                  <label htmlFor="onboard-job-title">Job title</label>
                  <input
                    id="onboard-job-title"
                    className="input"
                    value={profile.job_title}
                    onChange={(event) => setField("job_title", event.target.value)}
                    maxLength={80}
                    autoComplete="organization-title"
                    data-autofocus
                  />
                </div>
                <div className="field">
                  <label htmlFor="onboard-organisation">Organisation</label>
                  <input
                    id="onboard-organisation"
                    className="input"
                    value={profile.organisation}
                    onChange={(event) => setField("organisation", event.target.value)}
                    maxLength={120}
                    autoComplete="organization"
                  />
                </div>
                <div className="field">
                  <label htmlFor="onboard-sector">Sector</label>
                  <select
                    id="onboard-sector"
                    className="select"
                    value={profile.sector}
                    onChange={(event) => setField("sector", event.target.value)}
                  >
                    {SECTOR_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="onboard-team-size">Team size</label>
                  <select
                    id="onboard-team-size"
                    className="select"
                    value={profile.team_size}
                    onChange={(event) => setField("team_size", event.target.value)}
                  >
                    {TEAM_SIZE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
                <div className="field field--full">
                  <label htmlFor="onboard-experience">Experience with fairness</label>
                  <select
                    id="onboard-experience"
                    className="select"
                    value={profile.experience_level}
                    onChange={(event) => setField("experience_level", event.target.value)}
                  >
                    {EXPERIENCE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {error && (
              <p className="notice notice--mark" role="alert">{error}</p>
            )}

            <div className="onboard__actions">
              {step === 1 ? (
                <button
                  type="submit"
                  className="btn btn--primary onboard__continue"
                  data-testid="onboarding-continue"
                  disabled={!canContinue}
                >
                  Continue
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn--ghost onboard__back"
                    data-testid="onboarding-back"
                    onClick={(event) => {
                      // The button is replaced by Continue mid-click; without this
                      // the browser falls back to submitting the form.
                      event.preventDefault();
                      setError(null);
                      setStep(1);
                    }}
                    disabled={busy}
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="btn btn--primary"
                    data-testid="onboarding-save"
                    disabled={busy}
                  >
                    {busy ? "Saving." : "Save details"}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost onboard__skip"
                    data-testid="onboarding-skip"
                    onClick={() => void save()}
                    disabled={busy}
                  >
                    Skip
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      )}
    </dialog>
  );
}
