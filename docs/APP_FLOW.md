# FairLens: App Flow

| | |
|---|---|
| **Version** | 2.3 (baseline TRD v2.4, Gradio Space, Brevo reset) |
| **Status** | Implemented. All 11 decisions closed. |
| **Date** | 27 October 2026 |
| **Baseline** | `docs/PRD.md` v2.3 and `docs/TRD.md` v2.4 |
| **Related** | `docs/IMPLEMENTATION.md` maps routes and features to their tests |

## 1. The flow

```
                       ┌──────────────────────────────┐
                       │  /  landing                  │
   anon ──────────────▶│  headline + dropzone         │
                       │  three sample cards          │
                       └───────────┬──────────────────┘
                                   │ choose sample / choose file
                                   ▼
                    ┌──────────────────────────────┐
                    │  confirm card  (inline on /)  │
                    │  outcome · positive · groups  │
                    │  [Run analysis]  [Cancel]      │
                    └───────────┬──────────────────┘
                                │ run
                                ▼
                    ┌──────────────────────────────┐
                    │  run log  (inline on /)       │
                    │  six stage lines             │
                    │  [Cancel]                     │
                    └───────┬──────────────┬────────┘
                       error│              │result
                            ▼              ▼
              ┌──────────────────┐   ┌──────────────────────────┐
              │ inline error     │   │ /analysis/{id}           │
              │ [one action]     │   │ verdict, checks, chart,  │
              │ work preserved   │   │ narrative, technical,    │
              └──────────────────┘   │ repairs, chat, report    │
                                      └──────┬─────────┬─────────┘
                                             │         │share
                                    repairs  │         ▼
                                             │   ┌──────────────────┐
                                             │   │ /shared/{token}  │
                                             │   │ same page, viewer│
                                             │   │ flag, no repairs │
                                             │   └──────────────────┘
                                             ▼
                                    ┌─────────────────────┐
                                    │ repair comparison   │
                                    │ + CSV download      │
                                    └─────────────────────┘
```

## 2. Route map

| Route | Who | Purpose | Needs a session |
|---|---|---|---|
| `/` | everyone | Landing. Run a sample, or upload your own file after signing in | no |
| `/analysis/[id]` | owner, or holder of an anonymous sample run id | Report: verdict, checks, chart, narrative, technical view, repairs, chat, report button | no for a sample run |
| `/shared/[token]` | anyone with the link | Same report, read-only, no repair controls | no |
| `/history` | owner | Every analysis this account has run | yes |
| `/login` | everyone | Google sign-in and email + password | no |
| `/signup` | everyone | Create a password account | no |
| `/reset` | everyone | Request a reset email | no |
| `/reset/confirm` | everyone | Consume the token, set a new password | no |
| `/account` | owner | Identity, sign-in method, appearance, delete account | yes |
| `/privacy` | everyone | Privacy page Google requires to exist | no |

`/account` exists because the PRD requires account deletion to state exactly what is removed (F9-AC3), which needs room. Burying the most destructive action in a footer or dropdown is how people delete the wrong thing.

No `/analysis/new` because the run happens on `/` and the URL changes only when there is something to link to (A1). A temporary progress URL would break on refresh, which users read as a bug.

## 3. The vocabulary of states

Five generic states apply to any screen that loads data. Defined once here, used by name below.

| State | What it means | What the user sees |
|---|---|---|
| **Loading** | Request in flight, nothing known | Skeleton of the real layout, not a spinner on an empty page. No layout shift when data lands |
| **Empty** | Request succeeded, nothing there | One sentence saying so, plus the single action that would fill it |
| **Error** | Request failed | Failure in the user's language, one action (see §6.2) |
| **Forbidden** | Signed out, or not this account's resource | Missing or someone else's resource: **the same not-found page**. A 403 would confirm it exists |
| **Stale** | Data loaded, then a second request for it failed | Old data stays, small banner saying it may be out of date, one retry. Never blank a page the user is reading |

Two rules apply to every screen:

1. No screen shows a number absent from the payload. No computed percentage, client-side average or rounded-up count.
2. No screen is blank while waiting. Every waiting state has the shape of what is coming.

## 4. Screen by screen

### 4.1 `/`: landing

The only screen an anonymous visitor needs, and the busiest. Upload, confirmation and the run happen here, in place, without navigation.

Header (one action), product paragraph with the dropzone beside it, three sample cards, then the confirmation card or run log in place of the hero once a file exists.

#### States

| State | Trigger | What is shown | Available actions |
|---|---|---|---|
| **Signed out, idle** | new visitor | Headline, hero dropzone "Click to sign in - samples need no account", three sample cards, footer. No file input yet. App bar and dropzone open the sign-in dialog in place | Run a sample · Sign in · Create account · Read privacy |
| **Sign-in dialog** | app bar or hero dropzone, signed out | 400 px native `<dialog>` over the page, same email/password and Google form as `/login`. Escape or close dismisses, page unchanged | Sign in · Create account · Forgot password · Close |
| **Signed in, idle** | session present | Same, dropzone picks files instead of opening the dialog | Run a sample · Drop or choose a file · Sign out |
| **Dragging over** | dragenter on dropzone | Dropzone shows drag state, copy becomes file rules (CSV or XLSX, up to 50 MB) | Drop |
| **File chosen, inspecting** | file dropped | Filename, size, short indeterminate progress line. No confirm card yet, nothing known about the file | Cancel |
| **Confirmation card** | inspect succeeded | Outcome column in words · positive value and counts · compared groups and counts (usually two, six with age banding) · numeric demographic handling (age banded, bands stated) · count of other factor columns · editable positive-value, demographic and age-band selectors, each change re-validates before running | **Looks right - run the analysis** · **Cancel** |
| **Manual mapping** | inspect could not detect outcome and group column | Column list with distinct-value counts, selectors for outcome, group, positive value, server's sentence on what could not be detected | Inspect with these columns · Cancel |
| **Over the hard row limit** | over 100,000 rows | Limit named, 50,000-row sample offered as a button, not silent failure | Analyse a 50,000-row sample · Cancel |
| **Needs sampling choice** | over 50,000 rows, at most 100,000 | Choice card, not an error: row count, random 50,000-row sample, analyse everything, cancel. States sampling is random, widens intervals, does not skew the gap | Analyse a sample · Analyse everything · Cancel |
| **Needs sheet choice** | XLSX, several sheets | Sheet names, first preselected | Choose sheet · Cancel |
| **Blocked by a data problem** | outcome and demographic same column, single-value column, blank or missing positive value, positive value leaves a group empty | Specific reason in one sentence, offending selector highlighted, Run disabled. Never a generic failure | Edit the mapping · Choose another file |
| **Running** | run started | Run log (§6.1) replaces the card. Confirmed meaning stays above as one line, so the user sees what is analysed | Cancel |
| **Run failed** | terminal `error` frame | Log greys out, error panel beneath it (§6.2). Confirmed meaning still visible | The one action for that error class |
| **Passed through** | `result` frame | Nothing, app navigates to `/analysis/{id}` | - |

#### Rules

- **A1.** URL unchanged until the result arrives.
- **A2.** An anonymous visitor never causes an upload request. The API's 401 rule is met by never asking.
- **F2-AC6.** No analysis request until *Looks right* is pressed.
- Cancel during a run aborts the request, returns the confirmation card, file intact.
- Sample cards are action links, not pages. Running a sample opens the confirmation card prefilled and correct, no input needed (F2-AC1).
- Sample runs are **not** silent: signed-in users get a sample-labelled history row (A8), anonymous users get nothing stored (PRD F9-AC5). The anonymous result lives in a short-lived server-side cache keyed by run id so `/analysis/{id}` renders it. Gone within 30 minutes or on restart. No database row is written.

### 4.2 `/analysis/[id]`: the report

One page, four lead blocks, one skeleton (A5).

#### Regions, top to bottom

| Region | Content | Varies by verdict |
|---|---|---|
| Verdict banner | State word, one-sentence headline, icon plus colour | **Yes**: the lead block |
| Five checks | Name, state, figure, threshold, one plain sentence each | no (states differ, layout does not) |
| Chart | Selection rate by group, historical vs model | no |
| Who is affected | Sentences naming the affected groups and the gap, with its interval | no |
| Narrative | AI prose, or template clearly labelled | no |
| Actions | Report (print), JSON, share, run repairs | **Partly**: repairs suppressed when Inconclusive |
| Technical view | Collapsed: metric table, per-group table, model card, encoding, influence, proxies, sampling record | no |
| Repairs | Comparison table and downloads | **Yes**: only for Fail and Warn |
| Chat panel | Closed by default | no |

#### The four lead blocks

| Verdict | Opens with | Primary action | Repairs |
|---|---|---|---|
| **Fail** | Which groups are affected, by how much, and that training on this data would reproduce it | Run repairs | offered |
| **Warn** | The checks that warned, in a sentence, and what they do not mean | Read the warning, then repairs | offered |
| **Inconclusive** | Data problem in plain words, reason from the fixed list | Understand why (nothing to fix here) | **suppressed**, one line saying why |
| **Pass** | Short confirmation all five checks passed, and what that does not guarantee | Download the report | not offered |

Checklist, chart, affected-groups paragraph, narrative and technical view are **identical components** in all four states. Only the lead block and action set differ.

#### States

| State | Trigger | What is shown | Actions |
|---|---|---|---|
| **Loading** | direct navigation, or right after the run | Real layout as skeleton: banner block, five check rows, chart area | none |
| **Fail / Warn / Inconclusive / Pass** | stored result | As above | Report · JSON · Share · (Repairs) |
| **Narrative missing** | no provider reachable and no cached text | Template narrative, visibly labelled template-generated, complete in itself | Retry **not** offered. Report finished either way |
| **Influence unavailable** | SHAP failed | Technical view says section unavailable. Everything else intact | none |
| **Repairs: idle** | default | Comparison table appears once a strategy has run. Before that, three strategies with a short description each | Run all three |
| **Repairs: needs file** | file absent (page reopened), analysis not a sample | Line explaining the file was not kept, file picker, note it must be the same file | Choose file · Cancel |
| **Repairs: checking file** | file chosen | Short progress line | Cancel |
| **Repairs: wrong file** | fingerprint mismatch | Plain refusal: not the file this analysis ran on, both fingerprints' first eight characters, option to choose again. **No repairs shown for the wrong file** | Choose again |
| **Repairs: running** | strategies running | Per-strategy progress line. Comparison table fills in as each finishes | none |
| **Repairs: complete** | all three evaluated | Strategy, what changed, model parity, amplification, equal-opportunity gap, accuracy, verdict after, one-line summary, recommended marker where earned | Download CSV · Re-run all three |
| **Repairs: nothing helped** | no strategy moved the failing check | Comparison table plus one sentence: no repair recovered the failing check on this data. No recommendation invented | Download CSV anyway · Read technical view |
| **Share: none** | no active link | Short explanation of what a share link exposes and does not | Create link |
| **Share: active** | one or more links | Per link: created date, view count, copy, revoke. One line that a link shows aggregates only, never rows | Copy · Revoke |
| **Deleted elsewhere** | analysis removed in another tab, or anonymous run id expired | Not-found page | Back to history, or back to the samples |
| **Forbidden / missing** | wrong id, someone else's id, or deleted | The same not-found page | Back to history |

#### Rules

- **A5.** One skeleton to build. A check rendering differently inside a Fail than a Pass is a bug.
- **A6.** Repairs run without friction when the file is still in memory, with a fingerprint check when not. A sample run never asks for a file: the server still has the bundled CSV, and an anonymous sample run keeps its comparison in memory rather than writing child analyses.
- **A7.** This page and `/shared/[token]` are the same components with a viewer flag.
- **F5-AC1.** The technical view has no control that changes data or triggers computation. Repairs sit outside it.
- **F4-AC3.** An Inconclusive check is never rendered in the pass colour and never collapsed.
- Inconclusive suppresses repairs even when four checks passed. Under PRD §8.5 one unjudgeable check decides the verdict, so this state is more common than it used to be. None of the three strategies can create positives, negatives or rows, so repairs stay hidden. The line offered says which check could not be judged and why.
- JSON download is a straight download of the stored payload. Nothing is recomputed (F5-AC4).
- **Report** opens a two-item menu (short report / full report with method), then prints (§6.4).

### 4.3 `/shared/[token]`: the read-only report

The same page with the viewer flag.

| State | What is shown | Actions |
|---|---|---|
| **Loading** | The report skeleton | none |
| **Valid token** | Identical layout, small banner *shared view - read only*. No edit, delete, repair controls or history link | Report (print) · JSON · Technical view · Chat |
| **Where repairs would be** | Owner ran repairs: comparison table, read-only, no download buttons. If not: one line saying the dataset was not stored, so only the uploader can run repairs | none |
| **Chat** | Available, grounded in this report only, rate-limited per visitor, never written to the owner's transcript | Ask a question |
| **Revoked or unknown token** | Not-found page. Never an error page or "this link was revoked" page (that tells an outsider the link once existed) | none |

#### Rules

- **F7-AC1.** Verdict and every figure match the owner's view exactly, because they are the same components reading the same payload.
- **F7-AC3.** Nothing reachable from this route can return a row of the uploaded file, because no rows exist.
- A viewer's chat question creates no analysis, history row, share link or chat row. The answer is returned and discarded, so the shared page stays read-only.

### 4.4 `/history`: what this account has run

| State | What is shown | Actions |
|---|---|---|
| **Loading** | Rows as skeletons, matching real row height | none |
| **Empty** | One sentence and the three samples as a starting point | Run a sample · Upload a file |
| **With analyses** | Newest first. Per row: dataset name, date, verdict badge, the checks that decided it. Long lists page at 20 with *load more* | Open · Delete · Filter samples |
| **Samples filtered out** | Same list without sample rows, filter visible so it is obvious why rows are missing | Show samples |
| **Delete confirm** | Dialog naming the analysis and what it removes | Delete · Cancel |
| **Deleted** | Row disappears in place. No page reload, no toast outliving the action | - |
| **Error** | Stale rule (§3): list stays, banner says it may be out of date | Retry |

#### Rules

- **A8.** Samples saved for signed-in users, marked with a chip, filterable. Nothing a user ran silently vanishes.
- Sample rows behave like any other: openable, printable, deletable.
- Deleting an analysis immediately invalidates its share links. A viewer who reloads gets not-found (F9-AC2).

### 4.5 Auth screens

#### `/login`

| State | What is shown | Actions |
|---|---|---|
| **Idle** | Continue with Google · or email and password · links to create an account and reset | Sign in |
| **Submitting** | Form disabled with progress line, fields keep values | - |
| **Unknown email** | *No account uses this email. Create one first.* Create link one line below | Create account · retry |
| **Wrong password** | *Incorrect password for this email.* | Retry · reset |
| **Google-only account** | *This account signs in with Google. Use Continue with Google.* | Continue with Google |
| **Rate limited** | Wait time in minutes | - |
| **Google unavailable** | Google button disabled, line saying email sign-in still works | Sign in with password |
| **Session already valid** | Straight redirect to `/` | - |

#### `/signup`

| State | What is shown | Actions |
|---|---|---|
| **Idle** | Email, password, one line that password accounts depend on an email sender and Google sign-in is more durable (PRD F8) | Create account |
| **Password too short** | The rule, stated plainly and before submission where possible | - |
| **Duplicate email** | *An account with this email already exists*, plus sign-in link | Sign in |
| **Created** | Signed in, redirected to `/` | - |

Signup reveals whether an address already has an account, password reset does not (F8-AC3). Deliberate. Hiding it means either sending a message on every signup, making the least reliable dependency a prerequisite for registering, or silent success that leaves a returning user with no feedback. The reset path, the one attacked for enumeration, stays uniform.

#### `/reset`

| State | What is shown | Actions |
|---|---|---|
| **Idle** | One field | Send reset link |
| **Submitted** | Same confirmation whether or not the address exists: *if that address has an account, a link is on its way* (F8-AC3), plus a line to check spam, where free-tier mail from a shared relay often lands | - |
| **Rate limited** | Wait time | - |

#### `/reset/confirm`

| State | What is shown | Actions |
|---|---|---|
| **Valid token** | New password field and the rule | Set password |
| **Expired or used** | One sentence plus link to request another. Never says which token state it was | Request a new link |
| **Weak password** | The rule, inline | - |
| **Success** | Signed in, redirected to `/`, one line confirming password changed and other sessions signed out | - |

### 4.6 `/account`

| State | What is shown | Actions |
|---|---|---|
| **Signed in with password** | Email, sign-in method, appearance preference, delete section | Change password · Theme · Delete account |
| **Signed in with Google** | Email, *you sign in with Google*, appearance preference, delete section. No password form | Theme · Delete account |
| **Theme changed** | Page re-renders in new theme immediately, because this is the page you are on. Choice stored in a cookie, applies to every signed-in route from the next request onwards | System · Light · Dark |
| **Delete: confirm** | Exactly what goes: count of analyses, share links and chat messages, plus the categories, plus *this cannot be undone*. Text field requiring `delete my account` | Delete everything · Cancel |
| **Deleting** | Progress line | - |
| **Deleted** | Signed out, landing page, one line confirming account and data are gone | - |

#### Rules

- **A9.** No email round-trip for deletion. The most irreversible action must not depend on the least reliable part of the stack.
- Typed phrase compared case-insensitively after trimming, anything else leaves the button disabled.
- Deleting the account here signs out every other session, since the sessions rows are gone.
- **Theme preference** (System / Light / Dark) lives here and nowhere else. Share-link viewers have no account, so they follow their operating system, no control for them. Changing the theme is a deliberate visit to this page, not a header control.
- Theme stored in a cookie, applied while the page renders, so no flash on reload and no script involved.

## 5. Every transition

`from` → `event` → `to`. Anything not in this table is not a transition and is a bug.

| From | Event | To |
|---|---|---|
| `/` signed out | sample clicked | `/` confirmation card (prefilled) |
| `/` signed out | app bar or hero dropzone clicked | `/` sign-in dialog, over the page |
| `/` sign-in dialog | dismissed | `/` signed out, idle, page unchanged |
| `/` sign-in dialog | success | `/` signed in, idle |
| `/login` | success | `/` signed in, idle |
| `/` signed in | file dropped | `/` inspecting |
| `/` inspecting | inspect ok | `/` confirmation card |
| `/` inspecting | inspect failed | `/` error, file preserved |
| `/` inspecting | over 50k rows | `/` sampling choice |
| `/` inspecting | over 100k rows | `/` hard-limit error with 50,000-row sample offer |
| `/` inspecting | detection failed | `/` manual mapping form |
| `/` inspecting | XLSX, several sheets | `/` sheet choice |
| `/` confirmation card | edit selectors | `/` confirmation card, re-validated |
| `/` confirmation card | run | `/` running |
| `/` confirmation card | cancel / choose another | `/` idle |
| `/` running | `stage` frame | `/` running, next line appended |
| `/` running | `result` frame | `/analysis/{id}` loading → verdict |
| `/` running | `error` frame | `/` run failed |
| `/` running | cancel | `/` confirmation card |
| `/` run failed | retry (class-dependent) | `/` running |
| `/` run failed | choose another file | `/` idle |
| `/` run failed | `unauthenticated` | `/login`, and the file must be chosen again |
| `/analysis/{id}` | report → short | print dialog, then back |
| `/analysis/{id}` | report → full | print dialog with technical expanded, then back |
| `/analysis/{id}` | JSON | download, page unchanged |
| `/analysis/{id}` | create share link | `/analysis/{id}`, link row added |
| `/analysis/{id}` | revoke | `/analysis/{id}`, link gone |
| `/analysis/{id}` | repair, file in memory | repairs running → complete |
| `/analysis/{id}` | repair, file absent | needs file → checking → running → complete |
| `/history` | open | `/analysis/{id}` |
| `/history` | delete | confirm → row removed |
| `/shared/{token}` | any | stays, no navigation exists except the print dialog |
| `/account` | theme changed | `/account`, re-rendered in the new theme |
| any authed route | session expired | `/login`, with a return note |

## 6. Cross-cutting behaviour

### 6.1 The run log (A3)

The log is an appended list, not a checklist. Upcoming stages are never pre-revealed.

| Property | Behaviour |
|---|---|
| Line set | Six stages: reading your file, cleaning and encoding, training the stand-in model, measuring fairness, computing feature influence, saving results. No per-fold lines, folds finish inside the training stage |
| Appearance | New line animates in at the bottom, line above fades to grey and stays. Fixed-height block scrolls to keep the newest line visible, page never jumps |
| Indicator | Small animated element on the live line. CSS animation, no image asset, stops entirely under `prefers-reduced-motion` |
| Accessibility | `aria-live="polite"` on the log container. Current stage is also the line's text, so nothing depends on the animation |
| Content rule | **No numbers and no findings.** Seven frames total: six stages and one result. A figure in the log is a defect. It spoils the verdict or puts a number where no later screen will show it |
| Idle protection | Server `ping` frame every 5 seconds keeps the connection observably alive, client shows nothing |
| Cancellation | Cancel aborts the request, returns to the confirmation card, everything intact |
| Buffered proxy | Deployed proxy streams frames as they arrive. If a deployment buffers them, the log renders **all lines complete at once**, no slow replay to imitate liveness |

### 6.2 Failures (A4)

One inline panel, always in the same place, always with one action.

| Error class | Example | Action offered | What survives |
|---|---|---|---|
| Unsupported file | Not CSV or XLSX, not tabular | Choose another file | Nothing, there was never a card |
| Too large | Over 50 MB, over 100,000 rows | Sample the file, or choose another | The file |
| Too few rows or columns | Under 50 rows, under 2 columns | Choose another file | The file |
| Ambiguous confirmation | Same column for outcome and group, single-value column, blank or missing positive value | Edit the mapping | File and card |
| Budget exceeded | Run passed 55 seconds | Sample the file and retry | File and confirmations |
| Unauthenticated | Session expired during the run | Sign in again. **The file must be re-chosen**, stated plainly because the browser loses it | Nothing |
| Rate limited | Six analyses in an hour | Wait, with the time | File and confirmations |
| Internal | Anything unhandled | Retry | File and confirmations |

Every panel shows one sentence a non-technical reader understands, the request id in small text for support, never a stack trace, exception name or SQL (PRD F1-AC6).

Failures from the stream arrive **after** HTTP 200, so the panel is the only signal. A stream ending without a terminal frame is treated as an internal error rather than waited on forever.

### 6.3 Session expiry

- A background request returns `401` → the page keeps what is on screen, shows a banner offering sign-in, and the user returns to the same URL afterwards.
- A `401` **mid-run** is the one case where work is lost: the file must be re-chosen. Stated plainly.
- A `401` on a share link cannot happen, those routes need no session.

### 6.4 Print (A11)

One button, two outputs, one stylesheet, switched by `data-print="full"` on the root element immediately before `window.print()`.

| Output | Contains |
|---|---|
| **Short report** | Verdict, five checks with thresholds, chart, narrative, repair comparison when one exists, dataset name, date, footer |
| **Full report with method** | All of the above plus technical view as appendix: metric table, per-group table, model card, encoding decisions, influence, proxies, sampling record |

| Requirement | Why |
|---|---|
| Technical sections **rendered but hidden**, never conditionally mounted | A collapsed disclosure not in the DOM cannot be printed, so the full report would come out empty |
| `document.title` set during print | Saved file named for the dataset and date, not `localhost` |
| `print-color-adjust: exact` on the verdict badge | Otherwise the colour prints grey and the most important signal disappears on paper |
| Nav, action bar, chat, repair controls hidden | A printed report is a document, not a screenshot |
| No page break inside check table or comparison table | A split table is unreadable on paper |
| Footer on both outputs | The *defaults, not a legal determination* statement is required on every print (F7-AC5) |

The share page offers the same button, so a forwarded report can be forwarded on paper.

## 7. What this document does not cover

| Not here | Where |
|---|---|
| Colours, type, spacing, iconography | `docs/UI_UX.md` |
| Exact wording of the verdict headline and the amplification sentence | `docs/UI_UX.md` §7.1 and §7.3 |
| Chart marks, the interval whisker, tooltips | `docs/UI_UX.md` |
| Table columns and API field names | `docs/BACKEND_SCHEMA.md` |
| Code map, invariants and test map | `docs/IMPLEMENTATION.md` |
| Mobile application | Out of scope (PRD §4). The web app is responsive, which is a layout concern |

## 8. Traceability

| App Flow decision | PRD / TRD it serves |
|---|---|
| A1 nav model | F2-AC6, F3, TRD T4 |
| A2 sign-in wall | F8-AC5, Q10 half wall, TRD T7 |
| A3 run log | TRD T4, PRD F4 |
| A4 error landing | F1-AC6, F12, TRD §7.3 in-band errors |
| A5 verdict layouts | F4-AC1, F4-AC3, §8.5 precedence |
| A6 repair flow | F6, F6-AC2, F6-AC7, §10 no retention |
| A7 share view | F7-AC1, F7-AC3, F5-AC2, F10 chat on share |
| A8 history | F9, F11-AC4, F9-AC5 |
| A9 deletion gate | F9-AC1, F9-AC3, PRD R1 (reset mail independent of the session) |
| A10 chat placement | F10, F10-AC4 |
| A11 print | F7-AC4, F7-AC5, F7-AC6 |
| `/account` route | F9-AC3 |
| Not-found for ownership mismatch | **Amends TRD §8.2**: a resource belonging to another account returns `not_found` (404), not `forbidden` (403), because a 403 confirms the resource exists. The `forbidden` row stays for cases where existence is already known |
