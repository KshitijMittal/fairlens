# FairLens UI/UX specification

| | |
|---|---|
| **Version** | 3.5 |
| **Status** | **Built.** §13.1 lists where the code is simpler than this spec |
| **Baseline** | `docs/PRD.md` v2.3, `docs/TRD.md` v2.4, `docs/APP_FLOW.md` v2.3, `docs/BACKEND_SCHEMA.md` v2.3 |
| **Relationship to the code** | Copy in §7 is server-authored and must match `backend/app/core/report_text.py`. Everything else is frontend-only |

Where this document and running code disagree, the code is what users see. §13.1 lists the delta.

## 1. Principles

### 1.1 Design principles

1. **Type carries the tool.** One sans, one mono. Hierarchy from size, weight, colour.
2. **Density is deliberate.** Every section earns its space. Empty space is structure.
3. **It looks like software.** Product surfaces, quiet chrome, clear action hierarchy.
4. **Verdict in one glance.** State, headline, key figures lead. Detail follows.
5. **The report scans.** Short sentences, fixed rows, traceable figures.

### 1.2 Five rules for the interface

- **Verdict in one glance:** report opens with state, headline and three figures.
- **Density with air:** 64 px between sections, 24 px inside panels. Air is structure.
- **Serif is gone:** one sans, one mono for data. Hierarchy from size, weight, colour.
- **Chrome is quiet:** one app bar, hairline borders, no shadows or gradients. Data is loudest.
- **No decoration without meaning:** no illustration, stock imagery, invented logos, KPI tiles or icon grid.

### 1.3 Voice

Short, plain, active. Each sentence states a fact or action. Numbers beat adjectives. Never congratulate the user or apologise for a finding.

## 2. Direction: precise product UI

### 2.1 References and what is borrowed

Linear: dense rows, calm neutral chrome, one accent, keyboard-first polish. Not command palette or sidebar navigation (three screens). Vercel dashboard: neutral zinc palette, monospace metadata, 8 px radii, flat panels. Not dark-first as the only mode. Stripe dashboard: form and table discipline, inline errors, clear primary/secondary actions. Not marketing illustration or multi-level navigation. GitHub Primer: accessibility baseline, focus treatment, disabled states. Not comment threads, avatars or labels-as-decorations.

### 2.2 What it looks like

**A neutral, tightly-set data tool: white and zinc surfaces, hairline borders, one blue accent, all-sans type, tabular figures, one clear action per screen.**

### 2.3 Core visual choices

Geist Sans display and base, Geist Mono 13/20 for data. Neutral `#fafafa` ground, blue `#2563eb` accent, flat 8 px panels with 1 px border and no shadow, 64 px section rhythm. Landing: app bar, hero with dropzone, samples, footer. Report: verdict + KPI → checks → groups → meaning → repairs → method, with a sticky contents aside. Check rows carry state chips and figures in a fixed grid.

## 3. Type

### 3.1 Families

| Role | Family | Weights | Source |
|---|---|---|---|
| Interface and display | **Geist Sans** | 400, 500, 600 | SIL OFL 1.1, self-hosted woff2, Latin subset, `swap` |
| Data and metadata | **Geist Mono** | 400, 500 | Same licence, Latin subset |

- Two to four files: Geist Sans 400, 500, 600 and Geist Mono 400. No italic.
- No third family. Geist Mono only on identifiers, thresholds, engine facts, JSON and file facts, never prose.
- Tabular figures on every number (`font-variant-numeric: tabular-nums`), chart labels and tables included.
- Fallbacks: `font-family: var(--font-sans), "Inter", system-ui, sans-serif` and `var(--font-mono), ui-monospace, monospace`.

### 3.2 Scale

| Token | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|
| `figure-xl` | 40 / 44 | 600 | -0.03em | Largest number (report KPI strip) |
| `display` | 40 / 44 | 600 | -0.03em | Landing `h1`, report verdict headline |
| `h1` | 32 / 40 | 600 | -0.02em | Auth and utility page `h1` |
| `h2` | 24 / 32 | 600 | -0.015em | Section titles |
| `h3` | 18 / 26 | 600 | -0.01em | Card and panel titles |
| `body` | 15 / 24 | 400 | 0 | Body copy |
| `body-strong` | 15 / 24 | 500 | 0 | Row names, field values, lead-ins |
| `small` | 13 / 20 | 400 | 0 | Supporting lines, captions, nav links |
| `label` | 12 / 16 | 500 | 0.06em uppercase | Eyebrows, table headers, KPI and form labels |
| `figure` | 24 / 30 | 600 | -0.02em | Check-row figures, table totals |
| `mono` | 13 / 20 | 400 | 0 | IDs, thresholds, engine version, file facts |

Body capped at **68ch**. Report paragraphs max **two lines** at 1440 px. Longer copy becomes a list or moves to the method.

### 3.3 Hierarchy without decoration

- Size: `display` → `h2` → `body-strong` → `body` → `small`.
- Weight: 400 → 500 → 600 only.
- Colour: `ink` → `ink-muted` → `ink-faint`. Headings and support lines differ in size and colour, never underline alone.
- Only `label` is uppercase.

## 4. Colour and theme

### 4.1 Light and dark tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--canvas` | `#fafafa` | `#09090b` | Page ground |
| `--surface` | `#ffffff` | `#111113` | Panels, cards, inputs, app bar |
| `--sunken` | `#f4f4f5` | `#18181b` | Inset areas, table hover, disabled fill |
| `--ink` | `#18181b` | `#fafafa` | Primary text, primary button fill |
| `--ink-muted` | `#52525b` | `#a1a1aa` | Supporting text |
| `--ink-faint` | `#71717a` | `#8b8b94` | Labels, metadata, placeholders |
| `--hairline` | `#e4e4e7` | `#27272a` | Borders, rules, table lines |
| `--hairline-strong` | `#d4d4d8` | `#3f3f46` | Hover borders, focus-adjacent input |
| `--accent` | `#2563eb` | `#60a5fa` | Links, focus ring, selected controls |
| `--accent-hover` | `#1d4ed8` | `#93c5fd` | Link and button hover |
| `--accent-tint` | `#eff6ff` | `#10243d` | Selection, informational tint |
| `--fail` | `#b91c1c` | `#fca5a5` | Fail text and glyph |
| `--fail-tint` | `#fef2f2` | `#2a1416` | Fail banner and chip fill |
| `--warn` | `#92400e` | `#fcd34d` | Warn text and glyph |
| `--warn-tint` | `#fffbeb` | `#2a2110` | Warn banner and chip fill |
| `--inconclusive` | `#475569` | `#cbd5e1` | Inconclusive text and glyph |
| `--inconclusive-tint` | `#f1f5f9` | `#1e293b` | Inconclusive banner and chip fill |
| `--pass` | `#15803d` | `#86efac` | Pass text and glyph |
| `--pass-tint` | `#f0fdf4` | `#12261a` | Pass banner and chip fill |

### 4.2 Dark theme

Equal weight, not an inversion. Verdict hues are lightened, the ground neutral near-black. Values are in §4.1.

### 4.3 How the theme is resolved (shipped)

| Cookie value | What the server renders | What supplies the colours |
|---|---|---|
| `light` | `<html lang="en" data-theme="light">` | Light tokens |
| `dark` | `<html lang="en" data-theme="dark">` | Dark tokens |
| `system` or absent | `<html lang="en">` | `@media (prefers-color-scheme: dark)` |

Root layout reads the cookie before the first byte, so there is no flash and no inline script (TRD §11.1 keeps `script-src 'self'`). Tokens live on `:root`, so every screen shares one theme. Every route is dynamic as a result, accepted because the whole app is themed. The control is at `/account` (A17).

### 4.4 Verdict colour usage

- State carries a word, glyph and colour, in that order. Colour alone never encodes state (A2).
- A tinted panel is the only large verdict-colour area. Text uses full state colour on its tint.
- Accent blue never appears inside a verdict panel. State colours never appear on buttons, links or focus rings.
- Pass never means "success" for unrelated actions. Success text is `--ink-muted`.

### 4.5 Contrast budget

Asserted in both themes by `contrast.spec.ts`: each verdict colour on its own tint and on `canvas` (eight pairs), plus `ink`, `ink-muted` and `accent` on `canvas`. All pairs ≥ 4.5:1. Any break fails CI.

## 5. Space, layout and information architecture

### 5.1 Spacing scale

4 px base: `4 · 8 · 12 · 16 · 24 · 32 · 48 · 64`. Inside a control 12, label to input 6, related controls 16, panel padding 20 compact / 24 default, blocks in a section 32, sections 64, app bar 56. Page gutter 24 / 40 / 64 mobile / tablet / desktop. Container max 1120 px (70rem), report reading column 720 px max (690 at 1280 px with aside and gutter), report aside 280 px with 48 px gap, body measure 68ch.

Radii: `8px` panels, cards and inputs, `6px` chips and buttons, `4px` small marks. No pills or shadows. Hover changes border and fill.

### 5.2 Landing page

```
┌ app bar 56 ───────────────────────────────────────────────────────────────┐
│ FairLens                                            [Analyse a file]      │
├───────────────────────────────────────────────────────────────────────────┤
│ HERO - split, 64 top/bottom                                               │
│  Eyebrow, h1, hero body (§7.7)          ┌ dropzone ────────────────────┐  │
│                                         │ Drop a CSV or XLSX file      │  │
│                                         │ here, or click to browse     │  │
│                                         └──────────────────────────────┘  │
│                                         CSV or XLSX · 50 MB · not kept    │
│                                         No file to hand? Run a sample     │
├───────────────────────────────────────────────────────────────────────────┤
│ SAMPLES - "Three datasets, three known answers"                           │
│ Cards: name · shape · line · expected chip · [Run]                        │
├───────────────────────────────────────────────────────────────────────────┤
│ FOOTER - privacy line · GitHub link · disclaimer                          │
└───────────────────────────────────────────────────────────────────────────┘
```

- **Three sections, tool as hero:** headline + dropzone, samples, footer. Dropzone is the only upload control.
- **Dropzone is the primary action** in the hero's second column. No "Analyse a file" button above or below.
- **Signed out, the same dropzone opens sign-in** in place, same size and wording. Hint: `Click to sign in - samples need no account`. No file input before a session.
- **App-bar action** opens the auth dialog signed out, or returns to this dropzone signed in (`/#analyse`). Navigation chrome only: the page has one action.
- No report preview. Sample cards show what a run produces with real data.
- Hero is the only two-column section. Below it, one column at 1120 px.
- Samples are self-contained cards: 3-column grid at ≥1024 px, stacked below.
- No "trusted by", testimonials, logo strip or illustration.

### 5.3 Report page

```
┌ report app bar 56 ────────────────────────────────────────────────────────┐
│ FairLens   loans.csv                                 [FAIL]   New analysis │
├───────────────────────────────────────────────────┬───────────────────────┤
│ MAIN 720                                          │ ASIDE 280 (sticky)    │
│ 01 Verdict                                        │ On this page          │
│ [FAIL chip]                                       │ 01-06 jump links      │
│ "This data would teach a model to treat           │ Dataset               │
│ people unequally."                                │ loans.csv             │
│ Supporting sentence (server, ≤ 2 lines).          │ 900 rows · 8 columns  │
│ ┌ 0.66 ─────────┬ 21 pts ────────┬ 900 ─────────┐ │ engine 2.0.0          │
│ │ Lowest ratio  │ Model gap      │ Rows analysed│ │ 17 Nov 2026           │
│ └───────────────┴────────────────┴──────────────┘ │                       │
│ Privacy line                                      │                       │
│ ───────────────────────────────────────────────── │                       │
│ 02 Checks (five rows, expandable)                 │                       │
│ 03 Who is affected (chart + data table + groups)  │                       │
│ 04 What this means (amplification + affected)     │                       │
│ 05 What to do (repairs and next steps)            │                       │
│ 06 Method (collapsed technical view)              │                       │
└───────────────────────────────────────────────────┴───────────────────────┘
```

- **Order by question:** verdict, why (checks), who (groups), meaning, action (repairs), method. Checks before chart: "did it fail?" precedes "where?".
- KPI strip: three figures (lowest check ratio + check code, model gap in points, rows analysed). A missing figure omits its slot, never a dash.
- Aside: jump links and dataset facts. Sticky 56 px from top, hidden <1024 px, where facts become a `small` line in the verdict panel.
- Technical section: `details`, closed by default, open on print (§9).
- Numbering auto-generated: 01 verdict, 02 checks, 03 who is affected, 04 what this means, 05 what to do (repairs), 06 method.
- App bar: brand and account actions only (banner and aside carry state and dataset). Dataset facts in aside, plus a one-line header above the verdict below 1024 px.

### 5.4 Auth and utility screens

- Sign-in is a native `<dialog>`, opened from the app bar or signed-out hero dropzone, never by scrolling. Browser supplies focus trap, Escape and inert background.
- Dialog: 400 px wide, 12 px radius, `surface`, one hairline, no shadow. Rises 10 px and fades in over 200 ms, reverse 140 ms. Email takes focus, not the close button.
- Both modes share the dialog. "Create one" and "Sign in" switch in place, no reload or route change.
- `/login` and `/signup` remain 360 px columns using the same `AuthForm`, so bookmarks, reset links and the Google callback work. They hold `h1` 32/40, one supporting line, the form and links.
- Login: email, password, "Sign in", secondary Google when the backend reports the provider, mode switch, "Forgot your password?".
- Signup: email, display name, password with live rules, "Create account".
- Reset: request or new-password form plus confirmation state, never both.
- Success replaces the form: self-drawing tick, address sent to, "Change email", way back. Copy says "if an account exists" because the endpoint answers the same for every address (F8-AC3). A tick claims no more than the server knows.
- Failure: same mark in red in inline `notice` above the action. Errors inline and tied to the form, never a toast.
- Login names its reason: *No account uses this email* (sign up), *Incorrect password for this email* (retry or reset), *This account signs in with Google* (use the other button). Reset stays uniform, login does not, a trade recorded in APP_FLOW.

### 5.5 Confirmation and run log

Both replace landing content in place once a file is selected, inside the 720 px column. Hero and lower sections disappear.

### 5.6 Responsive rules

| Breakpoint | Behaviour |
|---|---|
| ≥1081 | 64 px gutter, 1120 container, 720 + 48 + 280 report grid, sticky aside |
| 768-1080 | 40 px gutter, report one column, aside under method with top hairline |
| 640-767 | 24 px gutter, hero stacks (dropzone below copy), samples one column |
| <640 | One column. Check rows stack code, name, figure, chip. Chart scrolls horizontally at 560 px min-width. App bar: "Sign in" + primary action |

The 720 + 48 + 280 measure needs 1048 px, so single-column starts at 1080, not a round device width. Below that the aside would squeeze the reading column.

Table rows 40 px, check rows 64 px, card padding 20 px. Touch targets 44 px minimum on `(pointer: coarse)`, desktop buttons 36 px.

## 6. Components

### 6.1 App bar

| Property | Specification |
|---|---|
| Height | 56 px, sticky, `surface`, 1 px bottom hairline |
| Brand | Wordmark only, 15/24 600, `ink`, links home |
| Primary action | 36 px, `ink` fill, 13/20 500 paper text, radius 6, "Analyse a file" |
| Signed out | One primary action, "Analyse a file", opening the auth dialog in place. No separate "Sign in" |
| Signed in | Display name or email, ghost "Sign out", primary returning to dropzone (`/#analyse`) |
| Mobile | Brand + primary action only |

### 6.2 Hero and dropzone

- Copy column: `display` headline (max 3 lines), `body` support line in `ink-muted`, max 52ch.
- Dropzone column: `surface`, 1 px dashed `hairline-strong`, radius 8, 48/24 padding, max 440 px. One dashed frame only.
- Under it: constraint line and "No file to hand? Run a sample", linking to the cards.
- Signed out: no file input, hint names the dialog. Zone never looks disabled: `role="button"`, tab stop, keyboard handling remain.
- No report preview. The sample cards show real runnable data.

### 6.3 Sample card

| Element | Treatment |
|---|---|
| Container | `surface`, 1 px `hairline`, radius 8, padding 20, no shadow. Hover `hairline-strong` |
| Title | `h3` 18/26 600 |
| Shape | `mono` 13/20 `ink-faint`, e.g. `1,440 rows · 6 columns` |
| Description | `small` 13/20 `ink-muted`, max 3 lines |
| Expected | State chip (§6.8), `Expected: Pass` |
| Action | Secondary button "Run the analysis", full card-footer width |
| States | Busy: "Running…" and disabled. Error: `notice` under button |

### 6.4 Confirmation (shipped, restyled)

```
┌ What we read ─────────────────┬ Tell us what it means ────────────────────┐
│ scholarship.csv               │ Outcome column     [ awarded        ▾ ]   │
│ 1,440 rows · 6 columns        │ Positive value     [ yes             ]    │
│ sheet: Awards                 │ Group column       [ region          ▾ ]  │
│ 2 groups · 1 factor column    │ □ Group ages into 10-year bands           │
└───────────────────────────────┴───────────────────────────────────────────┘
 Warnings / sampling choice, full width
 [Run analysis]  [Cancel]
```

- Left: filename, rows × columns, sheet select if multiple, group and factor counts, warnings.
- Right: outcome select, positive value input, group select, age-banding checkbox.
- Below 768 px the right column comes first. Left facts become a `small` line under the panel head.
- Group values stay behind a disclosure. **Group rates never shown here** (C1 spoiler).
- Warnings use the `warn` notice. Validation recomputes from selectors and column summary: same outcome/group column, single-value outcome or group, blank or missing positive blocks the run with a specific sentence and disables Run analysis.
- Above 50,000 rows, a required radio (sample vs all rows) disables Run analysis until chosen. Above 100,000 rows only the 50,000-row sample is offered.
- No outcome/group detected: the inspect error shows a manual mapping form (outcome, group, positive) and retries inspect.
- Always editable, no read/edit mode.

### 6.5 Run log (shipped, restyled)

```
Running analysis                                 1 of 6        [Cancel]
▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
✓  Reading your file
✓  Cleaning and encoding
●  Training the stand-in model
○  Measuring fairness
○  Computing feature influence
○  Saving results
```

| Property | Specification |
|---|---|
| Container | `surface`, 1 px `hairline`, radius 8, padding 20 |
| Progress | 4 px `sunken` track, `accent` fill, width = completed / 6 |
| Step row | 40 px, glyph column 20 px, label `body` 15/24. Completed `ink-muted`, current `ink` 500, pending `ink-faint` |
| Glyphs | `✓` completed `pass`, `●` current `accent`, `○` pending `ink-faint`. Glyph and weight change too |
| Counter | `label` "3 of 6", right-aligned in the head |
| Live region | `aria-live="polite"` on the step list, `aria-current="step"` on the current row |
| Content | Six backend stage labels unchanged (§7.4). No fold lines, durations or invented text |
| Cancel | Destructive text button, disabled when the result frame arrives |
| Motion | Current dot pulses at 1.2 s, static under reduced motion |

### 6.6 The five checks index (landing)

Five-row table: `C1`-`C5` in `mono`/`label`, the question in `body-strong`, one `small` line on what failure means. Hairline separators, no icons.

### 6.7 Buttons, inputs, links (shipped, restyled)

| Element | Specification |
|---|---|
| Primary | `ink` fill, `canvas` text, radius 6, 36 px desktop / 44 px coarse, padding 0 16 |
| Secondary | `surface` fill, 1 px `hairline-strong`, `ink` text. Hover border `ink` |
| Ghost | Transparent, `ink-muted`. Hover fill `sunken` |
| Destructive | `fail` text, transparent. Filled only inside a delete dialog |
| Link | `accent`, underline on hover, `text-underline-offset: 3px` |
| Text button | `accent` 13/20 500, underline on hover, for "New analysis" and disclosures |
| Input / select | 40 px, 1 px `hairline`, radius 8, `surface`, 15 px text (16 px mobile), padding 0 12 |
| Label | 13/20 500, `ink`, 6 px above input, sentence case |
| Focus | 2 px `accent` ring at 2 px offset on every interactive element, never removed without replacement |
| Disabled | `ink-faint` text, `sunken` fill, `hairline` border, `cursor: not-allowed`, never opacity-faded |
| Hover | 90 ms colour/border only, no lift, scale or shadow |

### 6.8 Verdict banner and chips

| Element | Specification |
|---|---|
| Banner | State tint fill, 1 px `hairline`, radius 8, padding 24. Headline `display` 40/44 in `ink`, sentence `body` in `ink-muted` |
| Chip | 24 px high, 6 px radius, state tint fill, 1 px state border, 12/16 500 uppercase, glyph + word + colour |
| KPI strip | Three equal banner columns, 1 px state-tinted dividers. Figure 24/30 600 tabular, label `label` in state colour at 70% |
| Order | Chip → headline → sentence → KPI strip → privacy line |
| Never | Full-saturation red panel, colour-only state, percentage without denominator |

### 6.9 Check row

| Column | Width | Content |
|---|---|---|
| Marker | 56 px | `C1` in `mono`, `core` in `label` below for C1, C2, C5 |
| Name and meaning | 1fr | Name `body-strong`, meaning `body` `ink-muted`, max two lines |
| Figure | 120 px, right | `figure` 24/30 tabular, interval `small` below |
| State | 132 px, right | Chip, threshold `small` below, one condition per line |

- Expanded detail: server method paragraph, then group counts. Full width, `sunken` background, 16 px padding, 1 px top hairline.
- Inconclusive rows always expanded (A2 / PRD F4-AC3).
- Hover changes row background to `sunken`. Focus ring around summary button.
- No cards between rows: one hairline, 64 px min height.

### 6.10 Chart

- Horizontal bars, 20 px high, 4 px right radius, `ink` fill for data, `ink-faint` outline for model.
- Axis 0-100%, ticks every 25%, 12/16 `ink-faint` tabular, one hairline baseline.
- CI whiskers: 1 px `ink`, 6 px caps. Number in table, not on bar.
- Group labels left, 13/20 `ink`, truncated at 20ch with title attribute.
- Legend: one `small` line under title.
- Data table always under chart in a `details`, open on print.
- Mobile: chart scrolls horizontally at 560 px min-width in a bordered container. Table is the primary reading.

### 6.11 Technical appendix

Same ground, no dark panel, no monospace prose. Order: methodology note, metric table, per-group table, model card, encoding and proxy decisions, sampling record, JSON download. Tables 13/20, numbers right-aligned tabular, captions `small` above, headers `label`.

### 6.12 Report aside

| Element | Specification |
|---|---|
| Position | Sticky, top 72 px, width 280 px, hidden <1024 px |
| On this page | `label` heading, 13/20 links in `ink-muted`, current section in `ink` with 2 px accent left rule |
| Dataset | `label` heading, filename `body-strong` truncating at 28ch, `small` facts: rows × columns, engine version, date |
| Behaviour | Static jump links, no scroll listener or tracking. Current-section marker cut: an observer to repeat page position was not worth the script |
| Print | Hidden |

### 6.13 States

| State | Treatment |
|---|---|
| Inspecting a file | 720 px panel, 20 px indeterminate bar, "Reading your file…", `aria-live="polite"` |
| Empty report | Impossible by construction. Missing result is a 404 page with `h1`, one line, link home |
| Error | `notice` (1 px `fail` border, `fail-tint`, 13/20) above failed action, retry where useful |
| Auth failure | Inline notice, focus moved to it, form still filled |
| Long values | Ellipsis and `title`, never wrap chip or filename into three lines |
| No JS | Report server-rendered, theme server-resolved. Only landing interactions degrade |

### 6.14 Hero dropzone

- No outer panel. Zone is the bordered object: 1 px dashed `hairline-strong`, radius 8, `surface`, 48/24 hero padding, 160 px high elsewhere.
- Icon 24 px `ink-faint`, title `body-strong`, hint `small`.
- Drag over: border `accent`, background `accent-tint`.
- Keyboard: zone is a button, Enter/Space opens picker, hidden input labelled.
- Constraints: "CSV or XLSX · up to 50 MB · read in memory, not kept".
- Signed out: no file input. Hint `Click to sign in - samples need no account`, click opens auth dialog.
- Errors: client-side `notice` under zone, never browser alert. Error bodies are top-level RFC 9457 problem objects. `web/lib/apiError.ts` reads `detail` (string or list) and falls back to nested shapes, so an object never renders as `[object Object]`.

### 6.15 Footer

59 px of content on landing only: privacy line and disclaimer in `small` `ink-muted`, plus a GitHub link. No engine version on landing, since it would duplicate a report value that could go stale. On the report the same lines sit under the method. No sitemap or social links.

### 6.16 Repairs

| Element | Specification |
|---|---|
| Offered | Only Fail and Warn. Pass: one line, all five checks passed, nothing to repair. Inconclusive: suppressed with one line naming unjudgeable checks, since a repair cannot create missing rows or outcomes |
| Intro | One paragraph: a repair changes training data, not the past. Every option re-scored with the same folds and seed as the report |
| Idle | Three options with one-line descriptions: Reweigh, Resample, Drop sensitive column and proxies |
| File | Sample needs no upload. Other runs ask for the same file again. Server checks SHA-256 and refuses a mismatch |
| Running | Run button disabled while busy with a status line. Sample re-runs from the bundled CSV |
| Complete | Table: Option, What changed, Model parity, Amplification, Equal-opportunity gap, Accuracy (before), Verdict after, File. Recommended badge where earned, server notice when nothing recommended, CSV download per strategy (token kept 30 minutes) |
| Copy | All figures and sentences from payload. Client computes none |

### 6.17 Stress tests

| Element | Specification |
|---|---|
| Verdict stability (summary) | `insight` block in verdict panel, label "Verdict stability": stability sentence, closest-line sentence, C1 add-only flip sentence when present, C5 row sentence, guardrail in `small` `ink-muted`. `data-testid="stress-summary"` |
| Definition sensitivity (summary) | `insight` block at end of "What this means", label "Definition sensitivity": callout as `meaning__lead` only when a verdict changes, server sentence, one item per variant with sentence and `small` description, note in `small` `ink-muted`. `data-testid="definition-sensitivity"` |
| Technical view | Before per-group table: "Verdict stress test" (`data-testid="technical-stress"`) with stability sentence, resample counts, closest line, threshold-margins table (check, state, distance, next line), C1/C5 flip sentences, assumption, method. "Definition sensitivity" (`data-testid="technical-sensitivity"`) with sentence, variants table (alternative, verdict, changed checks), one server sentence per variant when variants exist, note. Read-only, no controls |
| Traceability | Summary stress/sensitivity sentences verbatim in technical view and JSON (`F13-AC7`). Technical numbers use server-rounded payload values, no client arithmetic |
| Print, share, JSON | Both summary blocks print in short and full modes (inside verdict/meaning). Full print opens technical tables. Shared pages render the same components from stored payload. JSON download is stored payload with both keys |
| Legacy and repair payloads | `stress` and `definition_sensitivity` optional. Old stored analyses omit them, repaired reports carry `null`. Blocks absent, never placeholder numbers |
| Accessibility | Text and table markup (`caption`, `th scope="col"`/`scope="row"`). Screen readers get the same sentences and rows. Colour adds no signal |

## 7. The copy (verbatim)

These strings are the product. They may be re-worded deliberately, but not paraphrased by the implementer. §7.1-§7.3, §7.5 and §7.6 are server-authored and must match `backend/app/core/report_text.py`.

### 7.1 The four lead blocks

**Fail**

> **FAIL**
> **This data would teach a model to treat people unequally.**
> One or more of the five checks failed. Training on this data as it is would reproduce the disparity the data already contains.

**Warn**

> **WARN**
> **This data is usable, but there is something you should read first.**
> No check failed, and at least one is close enough to the line to be worth understanding before you train.

**Inconclusive**

> **INCONCLUSIVE**
> **There is not enough here to judge.**
> One or more checks could not be decided honestly. That is a finding about the data, not a failure of the analysis.

Two cases reach Inconclusive: a **thin group** (too few rows or a wide interval in C1, C2, C5) or a **check that cannot be computed** because a group has no positives or negatives, which is how C4 goes Inconclusive and the more common case. Inconclusive checks are never collapsed (PRD F4-AC3).

PRD §8.5 makes any Inconclusive check decide the verdict, so the Pass headline is always literally true.

**Pass**

> **PASS**
> **All five checks passed.**
> No group is treated substantially differently in this data by these five measures. That is not a guarantee of fairness in every sense — the limits are explained in the method.

### 7.2 The five check sentences

Each check has two forms, **Fail or Warn** and **Pass**. C3 is in §7.3. An Inconclusive row carries the reason phrase from PRD §8.4.

| Check | Problem (Fail or Warn) | Pass |
|---|---|---|
| C1 Historical disparity | The decisions already in your data do not treat these groups equally. | The decisions already in your data treat these groups about equally. |
| C2 Model disparity | A model trained on this data would not treat them equally either. | A model trained on this data would treat them about equally. |
| C3 Amplification | See §7.3. | See §7.3. |
| C4 Equal opportunity | People with similar qualifications are not recognised at the same rate. | People with similar qualifications are recognised at about the same rate. |
| C5 Sample adequacy | There are not enough rows in each group for these numbers to be worth reading. | There are enough rows in each group for these numbers to be worth reading. |

Each sentence is followed, in `small`, by the figure, interval and threshold. Those values never replace it.

### 7.3 The amplification sentence

Three forms, one shape. Only the direction changes.

**When the model widens the gap (Warn or Fail):**

> **The model makes the gap wider.**
> Your data already shows a 21-point gap between men and women. A model trained on it widens that gap to 34 points. It learned the pattern and pushed harder than the data did.

**When the model leaves the gap roughly where it is (Pass, within ±0.05):**

> **The model keeps the gap where it already is.**
> Your data shows a 21-point gap between men and women. A model trained on it shows 22 points. It reproduced the pattern without adding to it — which means removing the disparity means fixing the data, not the model.

**When the model narrows the gap (Pass, by 5 points or more):**

> **The model narrows the gap.**
> Your data shows a 21-point gap between men and women. A model trained on it shows 12 points. The disparity is smaller than the one the data already contains — but it has not disappeared.

Every figure is injected by the server after generation, never written by a language model. Group names come from the user's file (`female`/`male` render as women/men).

### 7.4 The six stage labels

Backend-streamed labels. The stepper prints them unchanged and adds only the counter.

```
Reading your file
Cleaning and encoding
Training the stand-in model
Measuring fairness
Computing feature influence
Saving results
```

No findings or figures. The counter (`3 of 6`) is interface state, not content.

### 7.5 The privacy line

Shown under the verdict and in the footer:

> We processed your file in memory and did not keep it. What is saved is the numbers on this page — and deleting your account removes them.

### 7.6 The threshold disclaimer

Every screen and every print:

> These limits are our defaults, based on the common 80% rule. They are not a legal determination.

### 7.7 Landing copy (frontend, editable)

| Place | String |
|---|---|
| Eyebrow | Data fairness, before training |
| `h1` | Know what your data teaches before a model learns it. |
| Hero body | FairLens reads a CSV or XLSX, trains a throwaway model on it, and reports where it would pass on unequal treatment - five checks, one verdict, every figure explained. |
| Dropzone | Drop a CSV or XLSX file here, or click to browse |
| Dropzone hint, signed out | Click to sign in - samples need no account |
| Dropzone hint, signed in | Maximum 50 MB |
| Constraints | CSV or XLSX · up to 50 MB · read in memory, not kept |
| Sample link | No file to hand? Run a sample |
| Samples title | Three datasets, three known answers |
| Samples body | Run one to see the full report without uploading anything. |
| Sample action | Run the analysis |
| Footer | Privacy line (§7.5) · GitHub · disclaimer |

---

### 7.8 Stress-test copy (server-authored)

Verbatim source: `backend/app/core/report_text.py`. Not client copy.

| Piece | String / pattern |
|---|---|
| Method | Bootstrap from the analysed rows; each resample re-applies thresholds and group-size rules. Interval-width rules are not re-estimated inside each resample. |
| Guardrail | A stress check describes how stable the verdict is. It is not guidance for editing records. |
| Assumption | Add-only: records with the positive outcome are added to lower-rate groups; remaining groups are unchanged. |
| Stability | `{percent}% of resamples give the same verdict: {State}.` |
| Margin | `Check {code} ({name}) is {distance:.3f} from the {State} line.` For C5 row shortfalls: `Check C5 (Sample adequacy) needs {rows:,} more rows to reach Pass.` |
| Closest line | `The closest line is {code} ({name}): {distance:.3f} from {State}.` |
| C1 flip | `At least {rows:,} more records with the positive outcome "{positive}" ({group} +{n}, ...) would move C1 to {State}.` Pass: `The recorded-outcome check already passes; adding favorable records cannot move it further.` Inconclusive: `The recorded-outcome check could not be judged, so there is no threshold margin.` No target: `Adding favorable records would not move the recorded-outcome check across a line.` |
| C5 rows | Pass: `The sample-adequacy check already passes; adding rows cannot move it further.` Shortfalls: `At least {total:,} more rows would bring every group to 100: {group} +{n} (has {have}), .... C5 also needs the interval half-width at or below 0.05 before it can pass.` No shortfall: `Every group already has at least 100 rows; C5 needs the interval half-width to narrow to 0.05, which takes more rows.` |
| Sensitivity note | Alternative definitions are hypothetical re-analyses of your data under the same seed and thresholds. They do not change your primary verdict. |
| Sensitivity callout | Your verdict depends on how the question is defined. |
| Sensitivity summary | Holds: `The verdict holds under all {n} alternative definition(s) tested.` (or `, though at least one check state changed.`). Changes: `The verdict changes under the alternative definition tested.` / `The verdict changes under all {n} alternative definitions tested.` / `The verdict changes under {k} of the {n} alternative definitions tested.` |
| Variant | `{label}: {State}, the same as the primary verdict.` plus `Changed checks: C1 Fail -> Warn; ....` when states changed; otherwise `{label}: {State} (primary: {PrimaryState}).` plus changed checks when any. Labels: `20-year age bands` or `Positive outcome "{alternative}"`. |
| No variants | No plausible alternative definition was available for this dataset. |
| Large file skip | This file is too large for the alternative-definition check, which was skipped to keep the run fast. |
| Unavailable skip | The alternative-definition check could not be completed; the primary verdict is unaffected. |

---

## 8. Motion

### 8.1 Tokens

| Token | Value | Use |
|---|---|---|
| `--ease` | `cubic-bezier(0.2, 0, 0, 1)` | Everything |
| `--fast` | 90 ms | Hover, focus, colour |
| `--base` | 160 ms | Disclosure, chip and state changes |
| `--reveal` | 200 ms | Report section entrance, 30 ms stagger |
| `--pulse` | 1.2 s | Current step dot only |

### 8.2 What animates

| Surface | Motion | Length |
|---|---|---|
| Report sections | rise 8 px and fade once on mount, 30 ms apart | 200 ms |
| Check row detail | height transition on a fixed end state | 160 ms |
| Chart bars | grow from the axis, once | 300 ms |
| Current run-log dot | pulse | 1.2 s loop |
| Buttons, inputs | border/background colour | 90 ms |
| Button press | 1 px translate down while held | instant |
| Sample card hover | 2 px lift and `hairline-strong` border | 160 ms |
| Auth dialog and backdrop | dialog rises 10 px and fades in, backdrop fades, reverse on close | 200 / 140 ms |
| Reset result | tick or cross draws stroke once | 320 ms (200 ms inline) |
| Anchor links | smooth scroll to section | browser |

### 8.3 What never animates

Numbers. A count-up implies computation while you watch. No confetti, bounce or looping decoration. The tick marks an accepted request, drawn once.

### 8.4 Restraint

No parallax, scroll-jacking, cursor effects, page transitions or report skeleton shimmer (it is server-rendered). The inspecting panel may show an indeterminate bar because it reflects real work.

### 8.5 Reduced motion

`prefers-reduced-motion: reduce` removes entrances, height transitions, draws, lifts and pulses. Disclosures and anchor jumps are instant, the chart renders at final size. The dialog still opens and closes without the rise.

### 8.6 Print

Print is light, static and complete (§9). No animation survives print.

## 9. Print

| Property | Specification |
|---|---|
| Technical sections | Rendered and hidden until print, never conditionally mounted |
| Page | A4, 18 mm margins, white ground, `print-color-adjust: exact` on verdict panels |
| Theme | Always light palette (§8.6). Dark-theme print is a black page |
| Hidden | App bar, aside, action buttons, disclosures' controls, repair controls (including fail-report repair controls, forced hidden with `!important`) |
| Kept | Verdict, KPI strip, five checks with thresholds, chart, affected groups, amplification, method, dataset name, date, footer |
| Breaks | `break-inside: avoid` on check rows and comparisons, `break-before: page` before method |
| Filename | `FairLens - loans.csv - 2026-11-17` |
| Footer | §7.6 disclaimer on every page |

## 10. Accessibility checklist

| # | Requirement |
|---|---|
| A1 | Text contrast ≥ 4.5:1, large text ≥ 3:1, asserted over token pairs |
| A2 | No information by colour alone. Every state has a word and glyph |
| A3 | Focus visible on every interactive element, 2 px ring, never suppressed |
| A4 | Full keyboard operation: dropzone, disclosures, stepper, forms. No traps |
| A5 | Run log is a polite live region, `aria-current="step"` on current row |
| A6 | Chart has text alternative and data table |
| A7 | Tables have captions and scoped headers |
| A8 | `prefers-reduced-motion` honoured everywhere |
| A9 | 200% zoom without horizontal scroll or clipping |
| A10 | Touch targets ≥ 44 px on coarse pointers |
| A11 | Headings in order, one `h1` per page |
| A12 | Form errors associated via `aria-describedby` and announced |
| A13 | No auto-playing media, no reading time limits |
| A14 | Print legible in greyscale: verdict word and glyph survive without colour |
| A15 | Every token pair meets contrast in both themes (eight verdict pairs plus ink, muted, accent on canvas) |
| A16 | Theme correct in first paint, no JavaScript needed to resolve it |
| A17 | Theme control has accessible name and exposes three states |
| A18 | Hover-only affordances have focus and static equivalent |

## 11. Performance budget

| Budget | Target |
|---|---|
| Font files | 4 max, ≤ 200 KB total, woff2, Latin subset, `swap` |
| JavaScript on report route | ≤ 180 KB gzipped above framework baseline |
| Animation | `transform` and `opacity` only |
| Scroll work | `IntersectionObserver` only, no scroll listeners |
| Layout shift | Zero from fonts (size-adjust fallback) and reveals (no height change) |
| Chart | One inline SVG component, no charting runtime |
| Images | None. No photography, illustration or logos |
| Theme | Custom properties and one media query, no client script |

## 12. Risks and what is revisitable

| # | Risk | Response |
|---|---|---|
| R-1 | **Taste risk moves to density.** Neutral UI reads generic without exact spacing and hierarchy | Narrow reference set, fixed components. Screenshots at 1280 and 375 are part of acceptance |
| R-2 | **Hero dropzone is the only way in**, so a fault removes the main action | `upload.spec` drops a real file end to end, `anonymous.spec` asserts signed-out zone opens dialog, failed requests render their sentence under the zone |
| R-3 | **Geist may not be available under the free constraint** | SIL OFL 1.1, served from `web/fonts` (one variable Sans file, one Mono file, 39 KB total), the only build dependency. If they cannot ship, use the metric-compatible system stack in §3.1, no token changes |
| R-4 | **Density can hide content.** Small type and 40 px rows exclude people | Min 13 px supporting text, 15 px body, 4.5:1 everywhere, 44 px touch targets, zoom tested |
| R-5 | `print-color-adjust: exact` is not universally honoured | A14 asserts greyscale legibility so the verdict survives either way |
| R-6 | **A second palette is a second thing to keep correct.** Hardcoded hex looks right in one theme, wrong in the other | Components reference tokens only. `contrast.spec.ts` asserts both themes, literal hex outside tokens caught in review |

## 13. As-built notes

### 13.1 Deltas as built

Where the code is deliberately simpler than the text above. None changes what the product says.

| Area | As built | Why |
|---|---|---|
| Hero | Copy plus dropzone, no preview | Three buttons named the same action and only scrolled to a fourth copy. Tool is the hero |
| Report app bar | Brand and account actions only | Banner and aside carry state and dataset (§5.3) |
| Aside | Static jump links, no current-section marker | Observer to repeat page position was not worth the script |
| Landing footer | Privacy line, disclaimer, GitHub, no engine version | Report prints engine from payload, landing would print a stale literal |
| Landing copy | British spelling throughout (`Analyse`, `analysed`) | One spelling for the product |
| Print | Tokens forced to light palette in `@media print`, disclosures opened by CSS | Matches §9 without a second render path |
| Session state | One `AuthProvider` probe shared by app bar and landing | Two copies of `/v1/me` per page load was one too many |
| Sign-in surfaces | One `AuthForm` rendered by `/login`, `/signup`, dialog | Three copies of the form drifted apart. Now they cannot |
| Reset tick | Drawn SVG stroke, not icon font or GIF | Two paths, ~1 KB, inherits `currentColor` in both themes |

### 13.2 Verified

| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npm run build` | clean, `/analysis/[id]` ships 123 B route JS |
| `npx playwright test` | All specs pass in CI |
| Contrast | eight verdict pairs plus `ink`, `ink-muted`, `accent` on canvas, both themes |
| Fonts | two woff2 files, 39 KB, self-hosted, no Google Fonts request at runtime |
| Widths | checked at 1280 and 375 px. Report and landing hold gutters, hero dropzone under copy at 375, 375 px check rows one column |

## 14. Traceability

| Decision | Where enforced | PRD / App Flow it serves |
|---|---|---|
| Amplification copy | §7.3 | §8.2 C3, F4-AC5 |
| Verdict coding | §4.4, §6.8, A1-A2 | F4-AC1, F4-AC3, accessibility |
| Type scale and families | §3, §11 | Performance budget, S2 |
| Landing structure | §5.2 | S2 (verdict in under 60 s), truthfulness |
| Report order and KPI strip | §5.3 | F4, F5, F7-AC4 |
| Confirmation mapping | §6.4 | F2, F2-AC2, F2-AC3 |
| Chart and interval | §6.10 | F4 chart requirement, §8.3 intervals, S3 |
| Technical appendix | §6.11 | F5, F5-AC2, F5-AC3 |
| Motion | §8 | TRD T8, App Flow A3, A11 |
| Print | §9 | F7-AC4, F7-AC5, F7-AC6, A11 |
| Theme | §4.3, A15-A17 | D1-D3, no product impact |
| Accessibility | §10 | F4-AC3, TRD T10 |
