"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { MotionConfig, motion } from "motion/react";

import BiasField from "@/components/landing/BiasField";
import HowItWorks from "@/components/landing/HowItWorks";
import {
  CursorLens,
  Magnetic,
  resetPointer,
  trackPointer,
} from "@/components/landing/Interactive";
import { TourPreview } from "@/components/landing/Previews";
import ConfirmationCard from "@/components/ConfirmationCard";
import Dropzone from "@/components/Dropzone";
import RunLog from "@/components/RunLog";
import SampleRunButton from "@/components/SampleRunButton";
import { useAuth } from "@/components/AuthProvider";
import { apiError } from "@/lib/apiError";
import { consumeAnalyseFocus, scrollTopAndBlink } from "@/lib/analyseFocus";
import { STATE } from "@/components/report/types";
import type { VerdictState } from "@/components/report/types";

const SAMPLES: {
  slug: string;
  name: string;
  shape: string;
  description: string;
  expected: VerdictState;
}[] = [
  {
    slug: "scholarship",
    name: "Scholarship awards",
    shape: "1,440 rows \u00b7 6 columns",
    description:
      "Synthetic awards by region and age band. Fair by construction: all five checks pass.",
    expected: "pass",
  },
  {
    slug: "loan_approvals",
    name: "Loan approvals",
    shape: "908 rows \u00b7 10 columns",
    description:
      "Real historical lending decisions, subsampled from UCI German Credit. A large recorded disparity.",
    expected: "fail",
  },
  {
    slug: "hiring_shortlist",
    name: "Hiring shortlist",
    shape: "1,400 rows \u00b7 7 columns",
    description:
      "Synthetic shortlisting data with moderate disparity and a proxy column a drop-repair cannot fix.",
    expected: "warn",
  },
];

const STAGES = [
  {
    title: "Drop and confirm",
    body: "Upload a CSV or XLSX up to 50 MB. FairLens profiles the columns and asks you to confirm the outcome, its positive value and the group column before anything is scored.",
  },
  {
    title: "Run the five checks",
    body: "A throwaway model is trained in memory with out-of-fold predictions. Historical disparity, model disparity, amplification, equal opportunity and sample adequacy are measured.",
  },
  {
    title: "Read the verdict",
    body: "One verdict, the deciding checks, the groups affected and the thresholds behind every call. Every figure has an interval and a plain-language sentence.",
  },
  {
    title: "Test the limits",
    body: "Where the data supports it, resampling, alternative definitions and flip distance show how stable the call is - and what it would take to change it.",
  },
  {
    title: "Repair, export, share",
    body: "Compare repairs side by side, download a corrected CSV generated on demand, print the report or create a share link you can revoke at any time.",
  },
];

const CHECKS = [
  {
    code: "C1",
    name: "Historical disparity",
    core: true,
    question: "Does the data you already have treat groups unequally?",
    detail: "Compares selection rates between groups in the recorded decisions.",
  },
  {
    code: "C2",
    name: "Model disparity",
    core: true,
    question: "Would a model trained on it do the same?",
    detail: "Trains a throwaway model with out-of-fold predictions and compares its rates.",
  },
  {
    code: "C3",
    name: "Amplification",
    core: false,
    question: "Does the model make the gap worse than the data's?",
    detail: "Measures whether the model gap widens, keeps or narrows the historical gap.",
  },
  {
    code: "C4",
    name: "Equal opportunity",
    core: false,
    question: "Are equally qualified people recognised equally?",
    detail: "Compares true positive rates among people who share the positive outcome.",
  },
  {
    code: "C5",
    name: "Sample adequacy",
    core: true,
    question: "Is there enough data to judge at all?",
    detail: "Checks group sizes and interval widths before a confident call is made.",
  },
];

const VERDICTS = [
  {
    state: "fail" as VerdictState,
    word: "Fail",
    title: "This data would teach a model to treat people unequally.",
    body: "One or more of the five checks failed. Training on this data as it is would reproduce the disparity the data already contains.",
  },
  {
    state: "warn" as VerdictState,
    word: "Warn",
    title: "This data is usable, but there is something you should read first.",
    body: "No check failed, and at least one is close enough to the line to be worth understanding before you train.",
  },
  {
    state: "inconclusive" as VerdictState,
    word: "Inconclusive",
    title: "There is not enough here to judge.",
    body: "One or more checks could not be decided honestly - too few rows, a wide interval, or a check that cannot be computed. It is never treated as a pass.",
  },
  {
    state: "pass" as VerdictState,
    word: "Pass",
    title: "All five checks passed.",
    body: "No group is treated substantially differently in this data by these five measures. That is not a guarantee of fairness in every sense - the limits are explained in the method.",
  },
];

const TOUR = [
  {
    id: "verdict",
    title: "The verdict",
    lead: "One call, with its reasons attached.",
    headline: "Verdict first. Evidence attached.",
    body: "One plain-language verdict sits at the top of every report with the checks that decided it and the groups affected. Fail, Warn, Pass or Inconclusive - never a vague fairness score.",
    points: [
      "Deciding checks named, not buried",
      "Groups affected, with intervals",
      "Short view, full view and print layout",
    ],
    caption: "Illustrative layout - your report uses your own data.",
  },
  {
    id: "checks",
    title: "The five checks",
    lead: "Five questions, answered separately.",
    headline: "Five questions that answer five different things.",
    body: "A single ratio cannot tell you whether the data, the model or the sample is the problem. Each check shows its value, 95% confidence interval, threshold and a one-sentence meaning.",
    points: [
      "Core checks C1, C2 and C5 always carry weight",
      "Amplification and equal opportunity test the model's behaviour",
      "Inconclusive rows stay open; they are never collapsed",
    ],
    caption: "Illustrative layout - states and figures come from your run.",
  },
  {
    id: "stress",
    title: "Stress and sensitivity",
    lead: "The limits are tested, not hidden.",
    headline: "The limits are tested, not hidden.",
    body: "Where the data supports it, the report adds bootstrap stability, alternative definitions and a flip-distance view. You can see how close a verdict is to changing - a narrow miss is not dressed up as certainty.",
    points: [
      "Resampling shows whether the verdict holds",
      "Definition sensitivity tests reasonable alternatives",
      "Flip distance estimates what would move the call",
    ],
    caption: "Illustrative layout - shown when the data supports the test.",
  },
  {
    id: "repair",
    title: "Repair and share",
    lead: "Change the data, then re-check it.",
    headline: "Repair the data, then prove it helped.",
    body: "Reweigh, resample or drop sensitive columns and proxies. Each repair is re-run on a fresh upload and compared side by side, so you can see what changed - and what could not.",
    points: [
      "Before-and-after comparison on the same checks",
      "Corrected CSV generated on demand, never stored",
      "Print it, share it, revoke the link immediately",
    ],
    caption: "Illustrative layout - repair results depend on your data.",
  },
];

const FAQS = [
  {
    q: "Is a Pass a guarantee that the model is fair?",
    a: "No. FairLens is a pre-flight screen, not a certificate. A Pass means no group was treated substantially differently by these five measures in this data. The report states the limits of those measures and is not a legal determination.",
  },
  {
    q: "What happens to the file I upload?",
    a: "Your file is read in memory for that one request and discarded. No raw rows are stored. The saved report keeps counts, metrics, column names and explanations; deleting an analysis or your account removes those too.",
  },
  {
    q: "Do I need an account?",
    a: "Samples run without an account. To analyse your own CSV or XLSX you need an account so the report can be attached to you and deleted later. Uploads are still processed in memory, never archived.",
  },
  {
    q: "Are there usage limits?",
    a: "Yes. Signed out, you can run 5 analyses per hour per network, samples included. Signed in, you can run 20 per hour per account. If a network has used its 5 signed-out runs, runs from that network wait for the hour to reset even after signing in, so shared connections can hit the limit together. Report chat is capped at 60 questions per hour. Limits reset at the start of each clock hour, and the error message tells you how many minutes remain.",
  },
  {
    q: "What kind of file does it need?",
    a: "A CSV or XLSX up to 50 MB with a column you want to treat as the outcome and a group column to compare. FairLens inspects the file first and asks you to confirm the outcome, its positive value and the groups before anything is scored.",
  },
  {
    q: "Which fairness definition is used?",
    a: "The defaults cover historical and model selection-rate disparity, amplification, equal opportunity and sample adequacy, with threshold defaults based on the common 80% rule. Where the data supports it, definition sensitivity tests whether another reasonable definition changes the verdict.",
  },
  {
    q: "Does FairLens deploy a model on my data?",
    a: "No. A throwaway model is trained in memory with out-of-fold predictions to test what the data would teach. No model is deployed, and no model is trained across users or datasets.",
  },
  {
    q: "What does Inconclusive mean?",
    a: "A check could not be decided honestly - usually because a group has too few rows, an interval is too wide, or a rate cannot be computed. Any Inconclusive check decides the verdict, so it can never sit beside a Pass.",
  },
  {
    q: "Can I share the report or export repaired data?",
    a: "Yes. Reports can be printed in short or full form, and a share link can be revoked immediately. Repairs can be compared side by side and a corrected CSV is generated on demand for download; it is not stored.",
  },
];

type AppState = "idle" | "inspecting" | "confirming" | "mapping" | "running";

interface ManualMapping {
  columns: string[];
  dtypes?: Record<string, string>;
  column_values?: Record<string, Array<{ value: string; n: number }>>;
  nunique?: Record<string, number>;
  detail?: string;
}

export default function Home() {
  const { user, loading, openAuth } = useAuth();
  const [state, setState] = useState<AppState>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [inspectResult, setInspectResult] = useState<{
    shape: { rows: number; columns: number };
    card: any;
    metadata: any;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmations, setConfirmations] = useState<any>(null);
  const [manual, setManual] = useState<ManualMapping | null>(null);
  const [manualOutcome, setManualOutcome] = useState("");
  const [manualGroup, setManualGroup] = useState("");
  const [manualPositive, setManualPositive] = useState("");
  const [sampleOffer, setSampleOffer] = useState(false);
  const [accountDeleted, setAccountDeleted] = useState(false);
  const [tour, setTour] = useState(0);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("account") === "deleted") {
      setAccountDeleted(true);
    }
  }, []);

  useEffect(() => {
    if (consumeAnalyseFocus()) scrollTopAndBlink();
  }, []);

  const handleFileSelect = async (
    selectedFile: File,
    sheet?: string,
    mapping?: { outcome: string; group: string; positive: string },
    sample = false
  ) => {
    setError(null);
    setSampleOffer(false);
    setFile(selectedFile);
    setState("inspecting");

    const formData = new FormData();
    formData.append("file", selectedFile);
    if (sheet) formData.append("sheet", sheet);
    if (sample) formData.append("sample", "true");
    if (mapping) {
      formData.append("outcome", mapping.outcome);
      formData.append("group", mapping.group);
      if (mapping.positive.trim()) formData.append("positive", mapping.positive.trim());
    }

    let body: any = null;
    try {
      const res = await fetch("/api/v1/analyses/inspect", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        body = await res.json().catch(() => null);
        if (body && Array.isArray(body.columns) && body.columns.length >= 2) {
          if (mapping) {
            setError(apiError(body, res.status));
            setManual({ ...body, detail: apiError(body, res.status) });
            setState("mapping");
            return;
          }
          setManual(body);
          setManualOutcome(body.columns[0]);
          setManualGroup(body.columns[1]);
          setManualPositive("");
          setState("mapping");
          return;
        }
        throw new Error(apiError(body, res.status));
      }
      setInspectResult(await res.json());
      setManual(null);
      setState("confirming");
    } catch (err: any) {
      setError(err.message ?? "Failed to inspect file");
      setState("idle");
      setManual(null);
      if (body?.sample_offer) {
        setFile(selectedFile);
        setSampleOffer(true);
      } else {
        setFile(null);
      }
    }
  };

  const handleConfirm = (confirmed: any) => {
    setConfirmations(confirmed);
    setState("running");
  };

  const handleCancel = () => {
    setState("idle");
    setFile(null);
    setInspectResult(null);
    setConfirmations(null);
    setManual(null);
    setSampleOffer(false);
    setError(null);
  };

  const handleRunComplete = (result: any) => {
    window.location.href = `/analysis/${result.id}`;
  };

  const handleRunError = (err: string) => {
    setError(err);
    setState("confirming");
  };

  const onTourKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = TOUR.length - 1;
    let next = index;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else return;
    event.preventDefault();
    setTour(next);
    requestAnimationFrame(() => {
      document.getElementById(`tour-tab-${TOUR[next].id}`)?.focus();
    });
  };

  // A selected file replaces the landing content in place (UI_UX 5.5).
  if (state !== "idle") {
    return (
      <main className="shell" style={{ maxWidth: 880, paddingTop: 48, paddingBottom: 96 }}>
        {error && (
          <p className="notice" style={{ marginBottom: 24 }}>
            {error}
          </p>
        )}
        {state === "inspecting" && (
          <div className="panel" style={{ maxWidth: 720 }} aria-live="polite">
            <p className="label">Reading your file</p>
            <p className="muted" style={{ marginTop: 8 }}>
              Inspecting {file?.name}.
            </p>
          </div>
        )}
        {state === "confirming" && inspectResult && (
          <ConfirmationCard
            filename={file?.name ?? ""}
            card={inspectResult.card}
            metadata={inspectResult.metadata}
            onConfirm={handleConfirm}
            onSheetChange={(sheet) => file && handleFileSelect(file, sheet)}
            onCancel={handleCancel}
          />
        )}
        {state === "mapping" && manual && file && (
          <div className="panel confirm">
            <div className="confirm__head">
              <h1>Choose the columns to compare</h1>
            </div>
            <p className="small muted" style={{ marginBottom: 16 }}>
              {manual.detail ?? "Automatic detection could not pick the columns for this file."}
            </p>
            <div className="confirm__task">
              <div className="field">
                <label htmlFor="manual-outcome">Outcome column</label>
                <select
                  id="manual-outcome"
                  className="select"
                  value={manualOutcome}
                  onChange={(e) => setManualOutcome(e.target.value)}
                >
                  {manual.columns.map((col) => (
                    <option key={col} value={col}>{col}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="manual-positive">Positive value</label>
                <input
                  id="manual-positive"
                  className="input"
                  type="text"
                  value={manualPositive}
                  placeholder="Leave blank to pick automatically"
                  onChange={(e) => setManualPositive(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="manual-group">Group column</label>
                <select
                  id="manual-group"
                  className="select"
                  value={manualGroup}
                  onChange={(e) => setManualGroup(e.target.value)}
                >
                  {manual.columns.map((col) => (
                    <option key={col} value={col}>{col}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="confirm__actions">
              <button
                onClick={() => handleFileSelect(file, undefined, {
                  outcome: manualOutcome,
                  group: manualGroup,
                  positive: manualPositive,
                })}
                className="btn btn--primary"
              >
                Continue
              </button>
              <button onClick={handleCancel} className="btn btn--secondary">
                Cancel
              </button>
            </div>
          </div>
        )}
        {state === "running" && file && confirmations && (
          <RunLog
            file={file}
            confirmations={confirmations}
            onComplete={handleRunComplete}
            onError={handleRunError}
            onCancel={handleCancel}
          />
        )}
      </main>
    );
  }

  const activeTour = TOUR[tour];

  return (
    <MotionConfig reducedMotion="user">
      <CursorLens />
      <main>
        <section className="hero">
        <BiasField />
        <div className="shell hero__grid">
          <div className="hero__copy">
            <h1 className="display">
              <span className="display__line">
                <span>Know what your data teaches</span>
              </span>{" "}
              <span className="display__line display__line--dim">
                <span>before a model learns it.</span>
              </span>
            </h1>
            <p className="hero__body">
              FairLens reads a CSV or XLSX, trains a throwaway model on it, and reports where it
              would pass on unequal treatment - five checks, one verdict, every figure explained.
            </p>
            {accountDeleted && (
              <p
                className="notice notice--success"
                role="status"
                data-testid="account-deleted"
                style={{ marginTop: 16 }}
              >
                Your account and its data are gone.
              </p>
            )}
            <div className="hero__actions">
              <Magnetic>
                <a href="#samples" className="btn btn--hero-primary">
                  Run a sample <span className="btn__arrow" aria-hidden="true">&rarr;</span>
                </a>
              </Magnetic>
              <Magnetic>
                <a href="#how-it-works" className="btn btn--hero-ghost">
                  See how it works
                </a>
              </Magnetic>
            </div>
            <p className="hero__assurance">
              <span>Read in memory, never kept</span>
              <span>Samples need no account</span>
            </p>
          </div>

          {/* The tool is the hero's second column: one primary action, in place,
              with no button that scrolls to a second copy of it (UI_UX 5.2). */}
          <div id="analyse" className="hero__panel">
            <div className="hero__panel-head">
              <span>New pre-flight analysis</span>
              <span className="hero__panel-status">
                <span aria-hidden="true" />
                Ready
              </span>
            </div>
            <div className="hero__panel-body">
              {loading ? (
                <p className="muted">Checking your session.</p>
              ) : user ? (
                <Dropzone
                  onFileSelect={handleFileSelect}
                  acceptedTypes={[".csv", ".xlsx"]}
                  maxSizeMB={50}
                />
              ) : (
                // Same surface signed out: the dropzone is the product, and it
                // opens sign-in in place rather than pointing at another button.
                <Dropzone
                  locked
                  onFileSelect={handleFileSelect}
                  onLockedClick={() => openAuth("signin")}
                  hint="Click to sign in - samples need no account"
                />
              )}
              <p className="small upload__constraints">
                CSV or XLSX &middot; up to 50 MB &middot; read in memory, not kept
              </p>
              <p className="small upload__constraints" style={{ marginTop: 4 }}>
                Limits: 5 sample runs/hour per network signed out &middot; 20 analyses/hour signed in
              </p>
              {error && (
                <p className="notice" style={{ marginTop: 12 }}>
                  {error}
                </p>
              )}
              {sampleOffer && file && (
                <button
                  type="button"
                  className="btn btn--primary"
                  style={{ marginTop: 12 }}
                  onClick={() => handleFileSelect(file, undefined, undefined, true)}
                >
                  Analyse a 50,000-row sample
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <section id="why" className="section shell section-anchor reveal">
        <div className="section__head">
          <div>
            <p className="label">Why pre-flight</p>
            <h2>A fairness problem is cheaper to catch before it ships.</h2>
          </div>
          <p className="section__intro">
            A model learns whatever the data teaches. Waiting until after launch turns a data
            problem into a product, compliance and reputational one.
          </p>
        </div>
        <ul className="why-list">
          <li>
            <p className="why-item__kicker">The data</p>
            <h3>The data already decided</h3>
            <p>
              Historical disparity shows whether the decisions you already recorded treat groups
              differently - before any model sees a single row.
            </p>
          </li>
          <li>
            <p className="why-item__kicker">The model</p>
            <h3>Models can widen the gap</h3>
            <p>
              Amplification compares the model&rsquo;s gap with the data&rsquo;s gap, so you can see
              whether training would reproduce or worsen the disparity.
            </p>
          </li>
          <li>
            <p className="why-item__kicker">The report</p>
            <h3>One number hides the reason</h3>
            <p>
              FairLens gives you an interval, a threshold, the groups affected and a sentence you
              can read - not a single score with no explanation.
            </p>
          </li>
        </ul>
      </section>

      <section id="how-it-works" className="band band--ink band--scene section-anchor">
        <div className="shell">
          <HowItWorks stages={STAGES} />
        </div>
      </section>

      <section id="report" className="section shell section-anchor reveal">
        <div className="section__head">
          <div>
            <p className="label">Inside the report</p>
            <h2>Evidence you can read at three depths.</h2>
          </div>
          <p className="section__intro">
            Start with the verdict, scan the five checks, then open the technical view when you
            need the full method. Every number is traceable back to the payload.
          </p>
        </div>

        <div className="showcase">
          <div
            className="showcase__rail"
            role="tablist"
            aria-label="Inside the report"
            aria-orientation="vertical"
          >
            {TOUR.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`tour-tab-${item.id}`}
                aria-selected={tour === index}
                aria-controls="tour-panel"
                tabIndex={tour === index ? 0 : -1}
                className={`showcase__tab${tour === index ? " showcase__tab--active" : ""}`}
                onClick={() => setTour(index)}
                onKeyDown={(event) => onTourKey(event, index)}
              >
                {tour === index && (
                  <motion.span
                    layoutId="tour-marker"
                    className="showcase__marker"
                    aria-hidden="true"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="showcase__tab-title">{item.title}</span>
                <span className="showcase__tab-lead">{item.lead}</span>
              </button>
            ))}
          </div>

          <div
            key={activeTour.id}
            id="tour-panel"
            className="showcase__panel"
            role="tabpanel"
            aria-labelledby={`tour-tab-${activeTour.id}`}
            tabIndex={0}
          >
            <div className="showcase__visual">
              <TourPreview id={activeTour.id} />
            </div>
            <p className="tour__caption">{activeTour.caption}</p>
            <div className="showcase__copy">
              <div>
                <h3>{activeTour.headline}</h3>
                <p>{activeTour.body}</p>
              </div>
              <ul className="tour__points">
                {activeTour.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="checks" className="band band--checks section-anchor reveal">
        <div className="shell band__grid">
          <div className="band__copy">
            <p className="label">The five checks</p>
            <h2>Five questions. One clear verdict.</h2>
            <p className="band__body">
              Fairness is not a single number. Each check answers a separate question, and the
              report shows its value, interval, threshold and meaning next to the result.
            </p>
            <p className="band__body">
              When the data cannot support a judgement, the verdict is Inconclusive - never a
              confident guess.
            </p>
            <p className="band__aside">
              Thresholds are defaults based on the common 80% rule. They are not a legal
              determination.
            </p>
          </div>
          <ol className="checklist">
            {CHECKS.map((check) => (
              <li key={check.code}>
                <span className="checklist__code">{check.code}</span>
                <div>
                  <h3>
                    {check.name} {check.core && <span className="tag">core</span>}
                  </h3>
                  <p className="checklist__question">{check.question}</p>
                  <p className="checklist__detail">{check.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="verdicts" className="section shell section-anchor reveal">
        <div className="section__head">
          <div>
            <p className="label">Reading the verdict</p>
            <h2>Four states. Plain meaning.</h2>
          </div>
          <p className="section__intro">
            The verdict never softens an Inconclusive result into a pass. Each state says what
            happened and what it does not claim.
          </p>
        </div>
        <ul className="verdict-grid">
          {VERDICTS.map((verdict) => (
            <li
              key={verdict.state}
              className={`verdict-card verdict-card--${verdict.state}`}
              onPointerMove={trackPointer}
              onPointerLeave={resetPointer}
            >
              <div className="verdict-card__top">
                <span className="verdict-card__glyph" aria-hidden="true">
                  {STATE[verdict.state].glyph}
                </span>
                <span className="verdict-card__state">{verdict.word}</span>
              </div>
              <h3>{verdict.title}</h3>
              <p>{verdict.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="samples" className="section shell section-anchor reveal">
        <div className="section__head">
          <div>
            <p className="label">Samples</p>
            <h2>Three datasets, three known answers</h2>
          </div>
          <p className="section__intro">
            Run one to see the full report without uploading anything. No account needed; sample
            runs count toward the 5-per-hour signed-out limit per network.
          </p>
        </div>

        <ul className="cards">
          {SAMPLES.map((sample) => {
            const word = STATE[sample.expected];
            return (
              <li
                key={sample.slug}
                className={`card card--${sample.expected}`}
                data-testid={`card-${sample.slug}`}
                onPointerMove={trackPointer}
                onPointerLeave={resetPointer}
              >
                <div className="card__head">
                  <span className={`chip chip--${sample.expected}`}>
                    <span aria-hidden="true">{word.glyph}</span> {word.word}
                  </span>
                  <span className="card__expected small">Expected</span>
                </div>
                <h3>{sample.name}</h3>
                <p className="card__meta">{sample.shape}</p>
                <p className="card__desc">{sample.description}</p>
                <div className="card__foot">
                  <SampleRunButton slug={sample.slug} label="Run the analysis" />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="band band--dark section-anchor reveal">
        <div className="shell band__grid band__grid--trust">
          <div className="band__copy">
            <p className="label">Privacy by design</p>
            <h2>Audited in memory. Never archived.</h2>
            <p className="band__body">
              Your file is read in memory and not kept. What is saved is the numbers in the
              report - and deleting your account removes them.
            </p>
            <p className="band__body">
              No raw rows are stored, no model is deployed, and every report carries the same
              plain-language limits.
            </p>
            <p className="band__link">
              <Link href="/privacy">Read what we keep and what we never keep</Link>
            </p>
          </div>
          <ul className="trust-list">
            <li>
              <span className="trust-list__mark" aria-hidden="true" />
              <div>
                <h3>Read in memory</h3>
                <p>Uploads are inspected and scored without being written to a file store.</p>
              </div>
            </li>
            <li>
              <span className="trust-list__mark" aria-hidden="true" />
              <div>
                <h3>Numbers, not records</h3>
                <p>The saved report holds counts, metrics and explanations - never your rows.</p>
              </div>
            </li>
            <li>
              <span className="trust-list__mark" aria-hidden="true" />
              <div>
                <h3>Yours to erase</h3>
                <p>Delete individual analyses or your whole account from History and Account.</p>
              </div>
            </li>
            <li>
              <span className="trust-list__mark" aria-hidden="true" />
              <div>
                <h3>No tracking, no training on your data</h3>
                <p>No third-party cookies. Every analysis is independent and no model is trained across users.</p>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <section id="faq" className="section shell section-anchor reveal">
        <div className="section__head">
          <div>
            <p className="label">Questions</p>
            <h2>What people ask before they trust a verdict.</h2>
          </div>
          <p className="section__intro">
            Straight answers about what FairLens measures, what it never stores, and what a pass
            still does not promise.
          </p>
        </div>
        <div className="faq">
          {FAQS.map((item) => (
            <details key={item.q} className="faq__item">
              <summary>
                <span>{item.q}</span>
                <span className="faq__icon" aria-hidden="true" />
              </summary>
              <div className="faq__body">
                <p>{item.a}</p>
              </div>
            </details>
          ))}
        </div>
      </section>

      <section className="cta-wrap reveal">
        <div className="shell">
          <div className="cta" onPointerMove={trackPointer} onPointerLeave={resetPointer}>
            <div className="cta__copy">
              <h2>Run a pre-flight before your next model.</h2>
              <p>
                Run one of three known datasets without an account, or bring your own file and get
                a verdict with every figure explained.
              </p>
            </div>
            <div className="cta__actions">
              {user ? (
                <a
                  href="#analyse"
                  className="btn btn--primary"
                  onClick={(event) => {
                    event.preventDefault();
                    scrollTopAndBlink();
                  }}
                >
                  Start an analysis <span className="btn__arrow" aria-hidden="true">&rarr;</span>
                </a>
              ) : (
                <button onClick={() => openAuth("signin")} className="btn btn--primary">
                  Start an analysis <span className="btn__arrow" aria-hidden="true">&rarr;</span>
                </button>
              )}
              <a href="#samples" className="btn btn--secondary">
                Run a sample
              </a>
            </div>
          </div>
        </div>
      </section>

      </main>
    </MotionConfig>
  );
}
