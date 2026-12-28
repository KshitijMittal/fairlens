"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { apiError } from "@/lib/apiError";

export default function SampleRunButton({ slug, label }: { slug: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/dev/sample/${slug}`, { method: "POST" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(apiError(body, res.status, res.headers.get("Retry-After")));
        return;
      }
      const payload = await res.json();
      router.push(`/analysis/${payload.id}`);
    } catch {
      setError("The analysis service could not be reached.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        onClick={run}
        disabled={busy}
        data-testid={`run-${slug}`}
        className="btn btn--primary"
      >
        {busy ? "Running…" : label}
        <span className="btn__arrow" aria-hidden="true">{"\u2192"}</span>
      </button>
      {error && <p className="notice" style={{ marginTop: 12 }}>{error}</p>}
    </div>
  );
}
