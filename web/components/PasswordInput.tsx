"use client";

import { useState } from "react";

/* One password box with a reveal toggle. The input keeps its native type
   switching so password managers and autofill still see a password field. */
export default function PasswordInput({
  id,
  value,
  onChange,
  onBlur,
  autoComplete = "new-password",
  describedBy,
  invalid = false,
  disabled = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  autoComplete?: string;
  describedBy?: string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const [shown, setShown] = useState(false);

  return (
    <div className="password-input">
      <input
        id={id}
        type={shown ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        required
        disabled={disabled}
        maxLength={128}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="input"
      />
      <button
        type="button"
        className="password-input__toggle"
        aria-label={shown ? "Hide characters" : "Show characters"}
        aria-pressed={shown}
        onClick={() => setShown((value) => !value)}
      >
        {shown ? (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 2l12 12M6.6 3.7A6.7 6.7 0 0 1 8 3.5c4.1 0 6.5 4.5 6.5 4.5a11 11 0 0 1-2.2 2.7M4.2 4.9A11.4 11.4 0 0 0 1.5 8s2.4 4.5 6.5 4.5c1 0 1.9-.2 2.7-.6" />
            <path d="M6.7 6.7a1.9 1.9 0 0 0 2.6 2.6" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8Z" />
            <circle cx="8" cy="8" r="2" />
          </svg>
        )}
      </button>
    </div>
  );
}
