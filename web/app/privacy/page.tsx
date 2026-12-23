import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy - FairLens",
};

export default function PrivacyPage() {
  return (
    <main className="shell" style={{ maxWidth: 720, paddingTop: 48, paddingBottom: 96 }}>
      <p className="label">Privacy</p>
      <h1 style={{ marginTop: 12 }}>What we keep, and what we never keep</h1>
      <p className="muted" style={{ marginTop: 12 }}>
        FairLens reads your uploaded rows in memory for one request and does not keep them.
        This page states exactly what is stored and how it is removed.
      </p>

      <h2 style={{ marginTop: 32 }}>Never stored</h2>
      <ul className="muted" style={{ marginTop: 12, paddingLeft: 20 }}>
        <li>Uploaded file rows and cell values stay in memory for the duration of the request.</li>
        <li>Repaired datasets are generated on demand for the download and are not saved.</li>
        <li>Raw IP addresses are never stored; rate-limit buckets use a peppered SHA-256 hash.</li>
        <li>Passwords are only stored as memory-hard hashes; e-mail is never written to logs.</li>
      </ul>

      <h2 style={{ marginTop: 32 }}>Stored until you delete it</h2>
      <ul className="muted" style={{ marginTop: 12, paddingLeft: 20 }}>
        <li>Dataset name, column names and types, row and column counts.</li>
        <li>Verdict, five check states, figures, confidence intervals and per-group metrics.</li>
        <li>Report text, the generated narrative and the owner&apos;s chat messages.</li>
        <li>Your e-mail address, password hash or Google subject, and hashed session tokens.</li>
        <li>Share links, stored only as SHA-256 token hashes until revoked.</li>
      </ul>

      <h2 style={{ marginTop: 32 }}>Anonymous sample runs</h2>
      <p className="muted" style={{ marginTop: 12 }}>
        A sample run while signed out writes no database rows. Its result stays in the API
        process&apos;s memory under a run id and expires within 30 minutes or on restart.
      </p>

      <h2 style={{ marginTop: 32 }}>AI narrative and chat</h2>
      <p className="muted" style={{ marginTop: 12 }}>
        AI features receive aggregate metrics and column or group names, never row values.
        Model output is checked against server-authored placeholders before it is shown.
        When no AI provider is configured, the complete template narrative is used instead.
      </p>

      <h2 style={{ marginTop: 32 }}>Sharing and chat</h2>
      <p className="muted" style={{ marginTop: 12 }}>
        Anyone with a share link can read that report. Revoking the link deletes it immediately.
        A viewer&apos;s chat questions are answered from the report and are not added to the
        owner&apos;s chat transcript.
      </p>

      <h2 style={{ marginTop: 32 }}>Deleting data</h2>
      <p className="muted" style={{ marginTop: 12 }}>
        Deleting an analysis removes its checks, groups, narrative, repair comparison, chat,
        share links and cached answers. Deleting your account removes every row that references
        it across every table, with no soft delete, archive copy or orphan rows.
      </p>

      <h2 style={{ marginTop: 32 }}>Cookies</h2>
      <p className="muted" style={{ marginTop: 12 }}>
        A session cookie keeps you signed in. A theme cookie remembers light, dark or system
        appearance. No advertising or analytics cookies are used.
      </p>

      <p className="small" style={{ marginTop: 40 }}>
        <Link href="/">Back to FairLens</Link>
      </p>
    </main>
  );
}
