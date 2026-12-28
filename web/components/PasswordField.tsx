"use client";

import { useState } from "react";

import PasswordInput from "@/components/PasswordInput";

type Rule = { key: string; test: (value: string) => boolean; message: string };

// Keep in step with backend/app/auth/security.py.
const RULES: Rule[] = [
  { key: "length", test: (v) => v.length >= 8, message: "At least 8 characters" },
  { key: "upper", test: (v) => /[A-Z]/.test(v), message: "At least one capital letter" },
  { key: "lower", test: (v) => /[a-z]/.test(v), message: "At least one lowercase letter" },
  { key: "digit", test: (v) => /[0-9]/.test(v), message: "At least one number" },
  { key: "symbol", test: (v) => /[^A-Za-z0-9]/.test(v), message: "At least one special character" },
];

export function passwordProblems(value: string): Rule[] {
  return RULES.filter((rule) => !rule.test(value));
}

export default function PasswordField({
  id,
  label = "Password",
  value,
  onChange,
  submitted = false,
  autoComplete = "new-password",
}: {
  id: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  submitted?: boolean;
  autoComplete?: string;
}) {
  const [touched, setTouched] = useState(false);
  const problems = passwordProblems(value);
  const showProblems = (touched || submitted) && problems.length > 0;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <PasswordInput
        id={id}
        value={value}
        onChange={onChange}
        onBlur={() => setTouched(true)}
        autoComplete={autoComplete}
        invalid={showProblems}
        describedBy={`${id}-rules`}
      />
      <ul id={`${id}-rules`} className="password-rules hint" aria-label="Password requirements">
        {RULES.map((rule) => {
          const met = rule.test(value);
          return (
            <li
              key={rule.key}
              className="password-rule"
              data-met={met || undefined}
              data-problem={(showProblems && !met) || undefined}
            >
              <span className="password-rule__mark" aria-hidden="true">{met ? "✓" : "○"}</span>
              {rule.message}
              <span className="sr-only">{met ? " (met)" : " (not met)"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
