import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy - FairLens",
};

const SECTIONS = [
  {
    id: "never-stored",
    title: "Never stored",
    items: [
      "Uploaded file rows and cell values stay in memory for the duration of the request.",
      "Repaired datasets are generated on demand for the download and are not saved.",
      "Raw IP addresses are never stored; rate-limit buckets use a peppered SHA-256 hash.",
      "Passwords are only stored as memory-hard hashes; e-mail is never written to logs.",
    ],
  },
  {
    id: "stored",
    title: "Stored until you delete it",
    items: [
      "Dataset name, column names and types, row and column counts.",
      "Verdict, five check states, figures, confidence intervals and per-group metrics.",
      "Report text, the generated narrative and the owner's chat messages.",
      "Your e-mail address, password hash or Google subject, and hashed session tokens.",
      "Optional profile details you enter: display name, job title, role, organisation, sector, team size, primary use and experience level.",
      "Share links, stored only as SHA-256 token hashes until revoked.",
    ],
  },
  {
    id: "samples",
    title: "Anonymous sample runs",
    body: [
      "A sample run while signed out writes no database rows. Its result stays in the API process's memory under a run id and expires within 30 minutes or on restart.",
    ],
  },
  {
    id: "limits",
    title: "Usage limits",
    body: [
      "Analyses are limited to 5 per hour when signed out and 20 per hour when signed in. The signed-out limit is counted per network (IP address) and includes sample runs; once a network has used its 5 signed-out runs, further runs from that network wait for the hour to reset, even after signing in.",
      "Report chat is limited to 60 questions per hour. Password-reset e-mails are limited to 3 per hour per address, account sign-ups to 5 per hour per address, failed sign-ins to 10 per hour per network and e-mail, and failed password changes to 5 per hour per account. Limits reset at the start of each clock hour; when one is reached, the error says how many minutes remain.",
      "IP- and e-mail-based rate-limit keys are stored as a peppered SHA-256 hash, never raw; signed-in analysis and chat buckets store only your account id. Old counter windows are swept after a day.",
    ],
  },
  {
    id: "ai",
    title: "AI narrative and chat",
    body: [
      "AI features receive aggregate metrics and column or group names, never row values. Model output is checked against server-authored placeholders before it is shown. When no AI provider is configured, the complete template narrative is used instead.",
    ],
  },
  {
    id: "sharing",
    title: "Sharing and chat",
    body: [
      "Anyone with a share link can read that report. Revoking the link deletes it immediately. A viewer's chat questions are answered from the report and are not added to the owner's chat transcript.",
    ],
  },
  {
    id: "deleting",
    title: "Deleting data",
    body: [
      "Deleting an analysis removes its checks, groups, narrative, repair comparison, chat, share links and cached answers. Deleting your account removes every row that references it across every table, with no soft delete, archive copy or orphan rows.",
    ],
  },
  {
    id: "cookies",
    title: "Cookies",
    body: [
      "A session cookie keeps you signed in. A theme cookie remembers light, dark or system appearance. No advertising or analytics cookies are used.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <main className="privacy">
      <header className="page-band privacy__hero">
        <div className="shell">
          <p className="label">Privacy</p>
          <h1>What we keep, and what we never keep</h1>
          <p className="privacy__intro">
            FairLens reads your uploaded rows in memory for one request and does not keep them.
            This page states exactly what is stored and how it is removed.
          </p>
        </div>
      </header>

      <div className="shell privacy__grid">
        <aside className="privacy__toc" aria-label="On this page">
          <p className="label">On this page</p>
          <ol>
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.title}</a>
              </li>
            ))}
          </ol>
          <Link href="/" className="privacy__back">
            <span aria-hidden="true">&larr;</span> Back to FairLens
          </Link>
        </aside>

        <div className="privacy__body">
          {SECTIONS.map((section, index) => (
            <section key={section.id} id={section.id} className="privacy__section section-anchor">
              <p className="privacy__num">{String(index + 1).padStart(2, "0")}</p>
              <h2>{section.title}</h2>
              {section.items && (
                <ul>
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
              {section.body?.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
