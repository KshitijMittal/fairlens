# FairLens technical requirements document

| | |
|---|---|
| **Version** | 2.4 |
| **Status** | Implemented. All 10 decisions closed. |
| **Date** | 26 October 2026 |
| **Baseline** | `docs/PRD.md` v2.3, every decision here satisfies a feature or acceptance criterion there |
| **Related** | `docs/IMPLEMENTATION.md` holds the code map, test map and measured deployment results |

Decisions carry IDs (`T1`-`T10`) for the PRD traceability table. Unconstrained ones are marked **[default]**. Table shapes: `docs/BACKEND_SCHEMA.md`. Screens: `docs/APP_FLOW.md`, `docs/UI_UX.md`.

---

## 1. Architecture at a glance

Three services, one of which holds state.

```
                    ┌───────────────────────────────────────────┐
                    │  VERCEL - Hobby plan (free, no card)      │
   browser ────────▶│  web/  Next.js App Router                 │
                    │  · server components for static shells    │
                    │  · client components for anything live    │
                    │  · /api/* → rewrite to the Space  (T7)    │
                    └──────────────────┬────────────────────────┘
                                       │ HTTPS, response streamed
                    ┌──────────────────▼────────────────────────┐
                    │  HUGGING FACE SPACE - Gradio (free)       │
                    │  backend/space/  FastAPI inside Gradio   │
                    │  · one uvicorn process on port 7860      │
                    │  · all maths, all SQL, all secrets        │
                    │  · no blob storage, no queue, no Redis    │
                    └──────────────────┬────────────────────────┘
                                       │ psycopg 3, TLS, pooled
                    ┌──────────────────▼────────────────────────┐
                    │  NEON - Postgres free tier               │
                    │  aggregates, text, tokens only           │
                    │  never a row of the uploaded file        │
                    └───────────────────────────────────────────┘

   outbound from the Space only:
     · Gemini API (primary narrative)
     · OpenRouter (failover narrative)
     · api.brevo.com:443 (password reset)
     · api.github.com - never; the keep-alive runs from GitHub, not here
```

Hugging Face Spaces is the only free, no-card host with RAM for pandas, scikit-learn and SHAP. Docker Spaces need PRO, so FastAPI mounts inside Gradio in one process on one port. Vercel Hobby hosts Next.js card-free. Neon free Postgres holds aggregates and text, never rows. Appendix A compares alternatives.

| Omitted | Because |
|---|---|
| Blob or object storage | The file is never stored. Storage would break C3. |
| A job queue or worker | Work streams in one request (T4). A queue adds a stuck-state failure the free host makes likely. |
| Redis or another vendor | Postgres UPSERT counters (T9). |
| A server-side PDF renderer | Browser print-to-PDF (PRD F7). |
| A CDN in front of the API | The Space already has one. |

---

## 2. Component responsibilities

| Component | Owns | Does not own |
|---|---|---|
| **Next.js (`web/`)** | Routing, layout, rendering, form state, streamed progress, print stylesheet, chart drawing | Metric computation, thresholds, copy with numbers, secrets |
| **FastAPI (`backend/`)** | Parsing, encoding, training, metrics, bootstrap intervals, repairs, narratives, persistence, authorisation | Rendering, chart layout, what a number means |
| **Neon Postgres** | Accounts, sessions, analyses, metrics, narrative text, chat, share tokens, rate-limit counters, LLM cache | File rows, repaired datasets, anything identifying an individual in uploaded data |
| **GitHub Actions** | Lint, test, image build, keep-alive ping, deploy triggers | Secrets the runtime also holds |

The frontend never computes, derives or adjusts a number. Figures arrive rounded with interval and threshold. Needed percentages come from the API. This makes F4-AC6 and F3-AC7 testable.

---

## 3. Request lifecycle

| # | Step | Where | Decisions |
|---|---|---|---|
| 1 | Owner picks a bundled sample or drops a file | `web/` | none |
| 2 | `POST /v1/analyses/inspect`. Server parses, cleans, detects candidates, returns confirmation card. No rows retained. | Space | T2, T4 |
| 3 | Owner confirms or changes meaning. Client holds the `File` in memory. | `web/` | F2 |
| 4 | File posted **again** to `POST /v1/analyses` with confirmations. Response streams. | browser → Vercel → Space | T4, T6, T7 |
| 5 | Server streams `stage` frames while it parses → encodes → trains 5 folds → computes metrics → bootstraps → runs SHAP | Space | T4, T5 |
| 6 | Terminal `result` frame carries the stored payload. Client renders verdict. | both | T6 |
| 7 | Narrative generated or cached, stored with result | Space | T9, F10 |
| 8 | Owner downloads report (print), JSON or repaired CSV | browser or Space | F6, F7 |
| 9 | Later views read the stored payload. No recomputation, no file. | anywhere | T3, T9 |

Steps 2 and 4 split for privacy: parking the file would store it, while PRD §10 and F6-AC6 limit rows to request duration. The browser keeps the `File`, so the user picks once. Costs: 50 MB uploads twice (100 MB). Over 10 MB the screen says *"This 34 MB file will be sent again when you run the analysis."* There is no server memory, TTL, orphan cleanup or sleep-state loss. Repairs re-upload too. Caching would weaken PRD §10.

---

## 4. Data access layer (T2)

`psycopg` 3 binary wheels, `psycopg_pool` (`min_size=1`, `max_size=4`). One process, one pool. 2 vCPU cannot use more.

No ORM or query builder. Statements are `.sql` files under `backend/app/db/queries/` or literal repository queries, parameters `%s`. Identifiers never interpolate user input. Column names reaching SQL (dynamic `ORDER BY`, pivot on a group label) pass an allow-list from the parsed header list.

Migrations: numbered files, lexical order.

```
backend/app/db/migrations/
  0001_accounts.sql
  0002_sessions.sql
  0003_analyses.sql
  0004_shares.sql
  0005_limits_cache.sql
  ...
```

| Rule | Detail |
|---|---|
| Table of record | `schema_migrations(version text primary key, checksum text not null, applied_at timestamptz not null default now())` |
| Application | One transaction per file: DDL and the `schema_migrations` insert commit together, so half-applied migrations are impossible |
| Concurrency | `SELECT pg_advisory_lock(4823017)` before reading state, released after, so two container starts cannot race |
| Checksums | A changed checksum on an applied file is a startup failure, not a warning. Editing history drifts databases |
| Down-migrations | None. Rollback is a Neon branch restore. |
| When it runs | Container entrypoint, before uvicorn binds the port. A failed migration means no traffic. |

Runner (~30 lines): connect, lock, create `schema_migrations`, read applied versions, sort the directory, apply missing files, unlock.

Transactions use `with conn.transaction():`, and analysis and metric rows commit together, as do deletion cascades.

Endpoints are synchronous `def`: FastAPI's threadpool suits pandas and blocking psycopg, while async defs with a blocking driver stall the loop. Threadpool cap 8. One uvicorn worker: two halve SHAP memory and complicate the §6 semaphore.

---

## 5. Authentication and sessions (T3)

### 5.1 Sessions

| Property | Value |
|---|---|
| Token | `secrets.token_urlsafe(32)`, 256 bits, 43 characters |
| Storage | SHA-256 hex digest only. The raw token exists in the cookie and nowhere else |
| Lookup | Indexed read on `token_hash`. Lookup is by hash, so constant-time comparison is unnecessary |
| Cookie | `fl_session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no `Domain`, 30-day `Max-Age` **[default]** |
| Creation | New token on every successful login. No fixed session survives authentication |
| Revocation | `DELETE FROM sessions WHERE token_hash = %s`, immediate, no denylist |
| Global revocation | Password change deletes every row for that user. Account deletion removes them via the foreign key |
| Expiry sweep | `DELETE FROM sessions WHERE expires_at < now()` at container start and each login. No cron |
| Absolute vs idle | Absolute 30 days, no idle timeout. Bursty reporting use makes idle expiry annoying |

Instant revocation needed in F7-AC2, F8-AC2 and F9-AC1. A JWT needs a revocation table anyway, a denylist with extra steps.

### 5.2 Google sign-in

Authorisation-code flow with PKCE, hand-rolled. No auth library.

- Scopes `openid email profile`.
- `state`, `code_verifier`: short-lived `HttpOnly` cookies, single use.
- Nothing kept after callback except `sub`, `email`, `email_verified`, display name. No offline access, so 7-day refresh-token expiry is moot.
- Consent screen **In Production**. Testing shows the 100-user cap and "unverified app" warning.
- Public privacy page required by Google branding.

### 5.3 Password accounts

| Property | Value |
|---|---|
| Hash | **argon2id** via `argon2-cffi`, `time_cost=3, memory_cost=65536, parallelism=1` **[default]** |
| Fallback | None, argon2id only |
| Minimum length | 8 characters, with a capital, lowercase, number and special character. Maximum 128 |
| Not enforced | A common-password blocklist. Length, argon2 and the §10 login limit are the better trade. A wordlist is outside current policy |
| Comparison | Always runs, even for unknown accounts, against a dummy hash, so timing leaks nothing |

### 5.4 Password reset over Brevo's HTTPS API

- `POST /v1/auth/reset/request` with email. Same generic `202` whether or not the address exists (F8-AC3).
- Token `secrets.token_urlsafe(32)`, SHA-256 stored, **30-minute expiry**, `used_at` set, invalidated by password change (vs `users.password_changed_at`).
- One HTTPS `POST https://api.brevo.com/v3/smtp/email`, API key header, 20-second timeout, one message. No SMTP: Spaces open only 80, 443, 8080.
- Failure logs without the address and returns generic success.
- Brevo free: 300 emails/day, no card, above the 3/hour/address cap (§10).
- Missing `BREVO_API_KEY`/`BREVO_SENDER` in production refuses to start (F8-AC6).
- Free plan adds a "Sent with Brevo" footer, needs a verified sender. Accepted, in README.

### 5.5 Share links

- Token `secrets.token_urlsafe(32)`, SHA-256 stored, no default expiry (PRD F7).
- Revocation is `DELETE`. The next request returns `404`, not `403`.
- Share lookup loads only the stored payload, never row data.

---

## 6. Analysis pipeline (T5)

### 6.1 Stages and budget

**55 seconds** wall clock, under any proxy timeout. A monotonic deadline is checked between stages and inside CV, bootstrap, stress, influence and sensitivity loops. Over budget: `analysis_budget_exceeded` with user-facing `detail`. That is a `504` JSON without streaming, or a terminal `error` frame with it. Late results are discarded.

| # | Stage | Frame | Soft deadline | What happens |
|---|---|---|---|---|
| 1 | Read and parse | `parsing` | 8 s | Delimiter/encoding detection, XLSX sheet read, size and shape guards |
| 2 | Clean and encode | `cleaning` | 10 s | Drop empty columns and exact duplicates, fill blanks, band age, encode categoricals, choose positive label |
| 3 | Train | `training` | 25 s | 5-fold stratified CV, one logistic regression per fold, out-of-fold predictions |
| 4 | Measure | `measuring` | 35 s | C1-C5, per-group table, 1,000-resample bootstrap, association/proxy scan |
| 5 | Influence | `influence` | 45 s | SHAP mean-absolute on at most 500 sampled rows. Failure is non-fatal |
| 6 | Save | `saving` | 52 s | One transaction: analysis row, metric rows, thresholds, model card |
| 7 | Narration | none | 55 s | Cache if present, else request and store. Template if providers fail |

Slow SHAP leaves the influence section unavailable (F3-AC5). Failed LLM calls use the template (F4-AC4).

Verdict stress and definition sensitivity run inside measure/analyse before the raw frame is released, same seed and folds. Stress reuses the 1,000 bootstrap draws in memory. Sensitivity runs at most two in-memory variants, skipped above 20,000 rows (a 50,000-row pass took ~12 s locally, and two extras would threaten F3-AC6). Failed variants are logged and omitted. The primary verdict stands.

### 6.2 Determinism

Same file and confirmations give byte-identical numbers (F3-AC1):

```
seed = int.from_bytes(sha256(normalise(file_bytes) + canonical_json(confirmations)).digest()[:4], "big")
```

`normalise` strips a leading UTF-8 BOM, converts line endings to LF and NFC-normalises text, so hashes match across OS and BOM. Parsing strips the BOM too. The seed drives fold splitter, bootstrap resampler and SHAP row sample. No `random`, clock or environment ordering: sorted group labels, fixed splitter seed, `numpy.random.Generator(PCG64(seed))`.

Default positive: semantic positives (`yes`, `true`, `approved`, `awarded`, `shortlisted`, `accepted`, `selected`, `admitted`, `positive`, `success`, `succeeded`, `passed`, `pass`, `hired`, `eligible`, `win`, `won`, `1`) win if present, else the most frequent value excluding `unknown`, lexicographic tie-break. Editable on the card. Numeric demographic age banding is opt-in.

`engine_version` on the model card bumps whenever the maths changes, so golden failures distinguish bugs from intended changes.

### 6.3 The model

| Property | Choice | Why |
|---|---|---|
| Algorithm | `LogisticRegression(max_iter=1000)` | Interpretable, fast on 50k rows, coefficients sanity-check SHAP |
| Preprocessing | One-hot for categoricals (`handle_unknown="ignore"`), standard scaling for numerics | Deterministic, no leakage, fitted inside each fold |
| Sensitive column | **Kept as a feature** | What this data teaches a model, not what a model learns without demographics (PRD F3) |
| Validation | `StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)` | Every reported model metric comes from an unseen row (F3-AC2) |
| Reported accuracy | Out-of-fold only | In-sample accuracy misleads most in fairness reporting |

### 6.4 Metrics and intervals

| Quantity | Implementation | Notes |
|---|---|---|
| Selection rate per group | `fairlearn.metrics.selection_rate` | Historical, and model (OOF predictions) |
| Parity ratio / difference | Derived from selection rates | Ratio for the check, difference for amplification comparison |
| Equal opportunity | `fairlearn.metrics.equalized_odds_difference`-family, TPR gap explicit per group | Reported as `max(TPR) − min(TPR)` |
| Confidence intervals | 1,000 row resamples with replacement, recompute per-group rates and ratio, take 2.5th and 97.5th percentiles | ~40 lines of numpy. Libraries pull in more than they save |
| Inconclusive triggers | Per PRD §8.4: any group < 30 rows, CI half-width > 0.10, no positives, no negatives | Enumerated strings for UI translation. One-group demographics are refused at confirmation |
| Feature influence | `shap.LinearExplainer` on the OOF-trained fold-agnostic model, mean absolute value, top 15 features | Sampled to 500 rows for speed |
| Proxy detection | Cramér's V for categorical pairs, absolute point-biserial for numeric | Top three associated with the sensitive column become default flagged correlates in F6 |

Bootstrap and SHAP skip when row counts make them meaningless. A check already Inconclusive for `Group too small` skips resampling.

### 6.5 Memory and concurrency

Free-host measurement at 50,000 rows × 60 mixed-type columns: 5.4 s cold, 5.56 s warm, inside the 20 s target and 55 s budget.

| Step | Approximate peak |
|---|---|
| pandas frame, parsed | 300-600 MB (object dtype dominates) |
| One-hot expansion (cap 200 total columns, rare categories grouped) | ×2-3 |
| Logistic regression × 5 folds | a few hundred MB |
| SHAP on 500 rows | under 100 MB |
| **Realistic peak** | **~1.5-2.5 GB** |

Two concurrent 50k analyses plus cold SHAP kills a free host. Semaphore of 2 analyses per process. A third returns `429 rate_limited` with `Retry-After: 10`. One worker makes it global. One-hot cap: >30 distinct values group into `other` for all but the 30 most frequent.

### 6.6 Repairs

All three use the **same fold assignment and seed** (F6-AC2).

| Strategy | Mechanism | Output shape |
|---|---|---|
| Reweigh | `instance_weight = P(group)·P(outcome) / P(group, outcome)` per cell | Same rows, one extra column |
| Resample | Duplicate or drop rows to expected cell counts under independence, hard cap 3× input rows | Same columns, different row count |
| Drop and re-check | Remove the sensitive column plus user-selected flagged correlates, then retrain | Fewer columns |

Regenerated on demand from the re-uploaded file, never stored. Determinism yields the measured bytes (F6-AC7).

### 6.7 Stress tests (F13)

Stored in `analyses.result` (jsonb) from the primary run, no migration. Repaired children set both `null`, and pre-F13 analyses omit them.

| Block | Implementation | Notes |
|---|---|---|
| Verdict stability | 1,000 bootstrap resamples with the same `default_rng(seed)` and row indices as the C1 interval bootstrap | Per resample: recompute group counts, historical/model positive rates, parity ratios, amplification, TPR gap. Re-apply C1-C5 thresholds and the 30-row / C5 100-row rules. C5 interval-width rules use primary values, stated in `stress.method`. The one deliberate assumption |
| Threshold margins | Per check, absolute distance from reported value to the nearest threshold line of its current state | Metric margins rounded to 3 decimals. C5 may report a `kind: "rows"` shortfall to 100 rows when its interval meets 0.05. `closest_check` drawn only from metric margins, so units never mix. C5 `group_too_small` has no numeric margin |
| Add-only flip distance | C1: per lower-rate group, minimal integer `k` solving `(p+k)/(n+k) >= ratio_threshold * max_rate`, as `ceil((target_rate*n - p)/(1 - target_rate) - 1e-9)`. Report fail-to-Warn and fail-to-Pass targets (or Warn-to-Pass) and per-group rows | Highest-rate groups stay unchanged, so `max_rate` is invariant. C2-C4 have proximity only, no row counts. C5 reports exact per-group shortfall to 100 rows plus the half-width condition |
| Definition variants | At most two, deterministic order: alternative positive labels on multi-value outcomes (excluding primary positive, most frequent first, lexicographic tie-break), then 20-year age bands if primary age banding applies and the cap is not reached | Alternative labels only for outcomes with >2 distinct values. Bundled samples are binary. `AGE_BAND_WIDTH` defaults to 10, and the variant passes a wider width |
| Variant execution | Re-entrant `engine.run(..., frame=base_frame, seed_override=parent_seed, with_influence=False, with_stress=False, with_sensitivity=False, age_band_width=...)`. Engine copies its frame before mutating | Same seed, same folds. No SHAP or recursive stress. Raw rows stay in memory, never serialised. `definition_sensitivity` stores only labels, definitions, verdicts, changed checks and server copy |
| Skip / fallback | No variants -> `status: "no_variants"`. Analysed rows over `SENSITIVITY_MAX_ROWS` (20,000) -> `status: "skipped", reason: "file_too_large"`. All variants fail -> `status: "skipped", reason: "unavailable"` | Row-count rule, never wall clock, so stored and fresh payloads match. Skip note is server-authored |
| Repairs | `repairs._run` calls `engine.run(..., with_stress=False, with_sensitivity=False)` | A repair's job is comparison. Stress on a repaired dataset adds cost and muddles the parent/child report |

Copy in `backend/app/core/report_text.py` (`STRESS_METHOD`, `STRESS_GUARDRAIL`, `STRESS_ASSUMPTION`, `SENSITIVITY_NOTE`, `SENSITIVITY_CALLOUT`, `SENSITIVITY_SKIPPED`, helpers) renders verbatim (F4-AC6).

---

## 7. Streaming contract (T4)

### 7.1 Why not SSE, and why not a job table

`EventSource` is GET-only and cannot carry a file. Format: **newline-delimited JSON over a normal `fetch` body**, `Content-Type: application/x-ndjson`, one object per line parsed by split and `JSON.parse`. No event types, reconnection, job table, status column or worker: work runs in the request, so restarts strand nothing. Refresh cancels the run. That is fine for ten seconds. Resumable jobs would be a bigger product.

### 7.2 Frames

```jsonc
{"event":"stage","stage":"parsing","index":1,"total":6,"label":"Reading your file"}
{"event":"stage","stage":"training","index":3,"total":6,"label":"Training the stand-in model"}
{"event":"ping"}                                  // every 5s if a stage is slow
{"event":"result","payload":{ /* the stored analysis object */ }}
{"event":"error","problem":{ /* RFC 9457, identical to any JSON error body */ }}
```

1. Frames arrive in order.
2. **Exactly one terminal frame**, `result` or `error`, and nothing follows.
3. Unknown `event` values are ignored, so a server addition ships without a coordinated frontend release.
4. `stage` frames are advisory. Complete verdicts render from `result` alone.

### 7.3 Errors after HTTP 200

After the first frame, status is fixed, so a later failure is a terminal `error` frame with the **same problem object**, not a 500. One schema, two paths, one error component. A stream ending without a terminal frame becomes `internal_error`, retry offered.

### 7.4 The proxy question, settled by measurement

The deployed Vercel rewrite streams NDJSON unbuffered: a 20,000-row analysis delivered six stage frames plus result in 3.0 s.

- `STREAMING_ENABLED=0` is emergency-only. Clients consume NDJSON. **The verdict is unaffected**. Only progress is lost.
- **Rejected fallback:** direct browser calls need `SameSite=None`, blocked by Safari and Firefox. Bad trade for a progress bar.

---

## 8. HTTP API (T6)

### 8.1 Shape

Resource-oriented, versioned under `/v1`. FastAPI generates OpenAPI 3.1 at `/docs` and `/openapi.json`, the contract for the generated frontend client (§9.3).

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/v1/health` | none | Liveness plus `SELECT 1`, warming Neon for keep-alive |
| `GET` | `/v1/samples` | none | The three bundled datasets and what each shows |
| `POST` | `/v1/analyses/inspect` | none¹ | Multipart file (+ optional `outcome`, `group`, `positive`, `sample`) → shape, detected card, warnings, column summary. Retains nothing |
| `POST` | `/v1/analyses` | none¹ | Multipart file + confirmations → **NDJSON stream** |
| `GET` | `/v1/analyses` | user | History, paginated |
| `GET` | `/v1/analyses/{id}` | user, share, or ephemeral run id | Stored payload, or in-process payload for an anonymous sample run |
| `DELETE` | `/v1/analyses/{id}` | user | Deletes analysis, metrics, narrative, chat, shares |
| `POST` | `/v1/analyses/{id}/repairs` | user or ephemeral run id | Multipart file + confirmations, or no file for a sample → comparison of all three strategies (JSON) |
| `POST` | `/v1/analyses/{id}/repairs/{strategy}/dataset` | user or ephemeral run id | Multipart file + confirmations, or no file for a sample → repaired CSV stream |
| `POST` | `/v1/analyses/{id}/chat` | user or share | One grounded question → one answer. Owner turns stored, not viewer turns |
| `POST` | `/v1/analyses/{id}/shares` | user | Create share token |
| `DELETE` | `/v1/shares/{token}` | user | Revoke |
| `GET` | `/v1/shared/{token}` | token | Read-only report payload, aggregates only |
| `POST` | `/v1/auth/signup` | none | Email + password |
| `POST` | `/v1/auth/login` | none | Email + password |
| `POST` | `/v1/auth/logout` | user | Deletes session row |
| `GET` | `/v1/auth/google/start` | none | 302 to Google with PKCE |
| `GET` | `/v1/auth/google/callback` | none | 302 back, sets cookie |
| `POST` | `/v1/auth/reset/request` | none | Generic 202, always |
| `POST` | `/v1/auth/reset/confirm` | none | Token + new password |
| `GET` | `/v1/me` | user | Identity for the header |

¹ Sample runs need no account. Anonymous sample runs write nothing: results live in an in-process cache keyed by run id, expiring within 30 minutes or on restart. Signed-in sample runs store normally. Own uploads need a session (PRD Q10, the half wall). Anonymous upload returns `401` so the UI can prompt sign-in. Inspect needs no session, so bundled-sample flow prefills the card before sign-in. The wall is enforced on `POST /v1/analyses`. Detection failure returns `422` with `columns`, `nunique` and `column_values` for manual mapping. Explicit `outcome`/`group`/`positive` retries. `sample=true` accepts over 100,000 rows for the offered 50,000-row sample.

**Why repair downloads re-upload:** the repaired CSV rebuilds from original rows we no longer keep, the cost of no-retention. Bundled samples are the exception: the server has the CSV by `sample_slug`, so no upload is needed.

### 8.2 Errors (RFC 9457)

Every failure, in a response or terminal stream frame, is the same object:

```json
{
  "type": "urn:fairlens:error:rate_limited",
  "title": "Too many analyses",
  "status": 429,
  "detail": "You have run 5 analyses in the last hour. Try again in 12 minutes.",
  "instance": "/v1/analyses",
  "code": "rate_limited",
  "retry_after": 720,
  "fields": []
}
```

`type` uses `urn:fairlens:error:*`: no public docs site exists, and a dead link is worse than an honest URN.

| `type` suffix | Status | When |
|---|---|---|
| `validation_error` | 422 | Shape or type problem. `fields` names offending inputs |
| `unsupported_file` | 415 | Not CSV/XLSX, or not tabular |
| `file_too_large` | 413 | Over 50 MB, detected from `Content-Length` before reading |
| `too_many_rows` | 422 | Over 100,000 rows after parsing |
| `too_few_rows` | 422 | Under 50 rows or under 2 usable columns, before or after cleaning |
| `ambiguous_confirmation` | 422 | Outcome and demographic same column, single-value column, >10 groups, <5 rows of either outcome, blank or missing positive value, zero-row positive cell, malformed confirmation payload |
| `sampling_required` | 422 | Over 50,000 rows with no sampling choice |
| `repair_file_required` | 422 | Stored analysis repair without re-uploading the file |
| `file_mismatch` | 422 | Re-uploaded file SHA-256 differs from the analysed file |
| `analysis_budget_exceeded` | 504 | The 55-second budget elapsed |
| `unauthenticated` | 401 | No valid session |
| `invalid_credentials` | 401 | Wrong password or unknown email, indistinguishable |
| `forbidden` | 403 | Resource belonging to another user |
| `not_found` | 404 | Including revoked share tokens |
| `rate_limited` | 429 | With `retry_after` |
| `conflict` | 409 | Duplicate email at signup |
| `provider_unavailable` | 503 | Both LLM providers failed, template used. Warning field, not hard failure |
| `internal_error` | 500 | Anything unhandled |

Every error body is a top-level object with `type`, `title`, `status`, `detail`, `instance`, `code` and `fields`, no `{"detail": {...}}` wrapper. Extra keys allowed (`retry_after`, `sample_offer`, `columns`, `nunique`, `column_values`). Unknown columns are `validation_error`. Same-column, single-value, blank or missing positive labels are `ambiguous_confirmation`. Both name the input in `fields`. `detail` speaks in the PRD's voice: no stack traces, exception class names or SQL (PRD F1-AC6). Correlation id is a header, not `detail`.

### 8.3 Versioning policy

`/v1` is additive only: new fields, endpoints and optional request keys allowed. Removing or renaming a field, changing a type or default requires `/v2`, and `/v1` is deleted the day `/v2` ships. One consumer, no deprecation window.

---

## 9. Frontend architecture (T7, T8)

### 9.1 The same-origin proxy, and why it is not optional

`next.config.mjs` rewrites `/api/:path*` to `${API_ORIGIN}/:path*`. First-party cookies keep `SameSite=Lax` working and avoid Safari/Firefox third-party blocking. No CORS preflight, credentials header or origin allow-list. No CSRF token: `SameSite=Lax`, a same-origin client and no state-changing `GET` close the class. Cross-origin needs `SameSite=None`, blocked by default, breaking login for some. **Request-body measurement:** Vercel documents a 4.5 MB Functions limit, but the edge proxy handles the rewrite. A 62,914,560-byte body arrived with the same byte count, so the 50 MB cap needs no direct-to-Space fallback.

### 9.2 Routes

```
web/app/
  page.tsx                      landing: the three samples + upload dropzone
  analysis/[id]/page.tsx        summary + collapsed technical view + repairs section
  shared/[token]/page.tsx       read-only report
  history/page.tsx
  account/page.tsx              password change, appearance, delete account
  login/ signup/ reset/ reset/confirm/   auth
  privacy/page.tsx
```

- **Server components** render shell, layout, static copy, landing page. No secret reaches a client component. Only the rewrite uses `API_ORIGIN`.
- **Client components** own live parts: dropzone, confirmation card, stream reader, charts, chat, repair table.
- **Authed data fetches client-side** with `credentials: "include"` against `/api/v1/...`. Server-side fetching would put the session cookie on Vercel's side and defeat streaming.

### 9.3 The generated client is the contract test

`openapi-typescript` generates `web/lib/api-types.ts` from committed `backend/openapi.json`.

- CI regenerates and runs `git diff --exit-code`. A backend change missing from the committed schema fails the build, catching drift the traceability claim relies on.
- Fetch wrapper (~60 lines): base path, JSON encoding, problem+json parsing into one `ApiError` class, `credentials: "include"`.
- No React Query, no SWR **[default]**. Plain `useEffect` plus a small `useAnalysisStream` hook.

### 9.4 Streaming reader

```ts
const res = await fetch("/api/v1/analyses", { method: "POST", body: form });
const reader = res.body!.getReader();
const decoder = new TextDecoder();
let buf = "";
for (;;) {
  const { done, value } = await reader.read();
  if (done) break;
  buf += decoder.decode(value, { stream: true });
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (line.trim()) handleFrame(JSON.parse(line));
  }
}
```

Plus `AbortController` on unmount (navigation cancels the run, §7.1), and the §7.3 no-terminal-frame rule.

### 9.5 Charts (T8)

Hand-built inline SVG, no chart library:

| Chart | Type | Note |
|---|---|---|
| Selection rate by group | Grouped bar, historical vs model | The one Maya screenshots |
| Gap with interval | Error-bar marks | Drawn directly in SVG |
| Feature influence | Horizontal bar, top 10 | Technical view only |

Each chart ships a text alternative and a data table behind a disclosure, since a bar canvas is invisible to a screen reader and PRD F4 forbids hiding a number.

### 9.6 Component system

Plain CSS with design tokens in `web/app/globals.css`, React components in `web/components/`, Motion for the landing reveal. No Tailwind, shadcn/ui, Radix or Recharts. Dialogs use native `<dialog>`. Focus, keyboard and ARIA are implemented directly and covered by Playwright accessibility specs. Colour is never the only verdict signal: icon, text label and colour together (PRD F4).

---

## 10. Limits, cache and shared counters (T9)

### 10.1 Rate limits

One table, one statement, atomic under concurrency:

```sql
INSERT INTO rate_limits (bucket, identifier, window_start, count)
VALUES (%s, %s, date_trunc('hour', now()), 1)
ON CONFLICT (bucket, identifier, window_start)
DO UPDATE SET count = rate_limits.count + 1
RETURNING count;
```

| Bucket | Identifier | Limit | PRD |
|---|---|---|---|
| `anon_analysis` | peppered SHA-256 of client IP (BACKEND_SCHEMA S5) | 5 / hour | F12-AC1 |
| `user_analysis` | user id | 20 / hour | F12 |
| `ai_call` | user id | 60 / hour | F12 (separate from analyses so chat cannot starve narratives) |
| `reset_email` | email (hashed) | 3 / hour | F8 |
| `login_fail` | IP + email hash | 10 / hour | §11 |

- Counting happens **before** any work, so rejected requests store nothing (F12-AC3).
- Over limit returns `429` with `Retry-After` from window end, never a 500.
- The anonymous limit also applies to authenticated requests when the IP bucket is exhausted, so accounts cannot bypass a script ban.
- Old windows sweep on startup and login, alongside sessions. No cron.
- Client IPs come from `x-fairlens-client-ip` only when it carries `TRUSTED_PROXY_SECRET`. Otherwise the API uses the rightmost `X-Forwarded-For` hop (appended by the Space edge), then the peer address, so a spoofed left-hand header cannot pick another bucket.

### 10.2 LLM cache

```sql
CREATE TABLE llm_cache (
  key_hash       text primary key,
  analysis_id    uuid references analyses(id) on delete cascade,
  kind           text not null,          -- 'narrative' | 'chat'
  prompt_version text not null,
  response       jsonb not null,
  created_at     timestamptz not null default now()
);
```

- Key: `sha256(analysis_id ‖ kind ‖ normalised_question ‖ provider ‖ prompt_version)`.
- Re-opening a stored report makes **zero** model calls (F10-AC6): the narrative comes from `analysis_narratives`. The cache stops the same question being paid twice.
- Deleting an analysis deletes its cache rows through the foreign key, so nothing retained can quote a deleted report.
- `prompt_version` in the key makes prompt edits miss old entries, no flush. Stored reports keep their narrative. The new prompt applies to later analyses.

---

## 11. Security posture

### 11.1 Response headers **[default]**

| Header | Value |
|---|---|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | `DENY` (with `frame-ancestors 'none'` in CSP) |
| `Content-Security-Policy` | `default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'` |

`style-src 'unsafe-inline'` is needed because React and Motion write inline styles. `script-src 'self'` needs no theme exception: the cookie-resolved theme renders `data-theme` on `<html>` (or `prefers-color-scheme` for "system"), so no pre-paint inline script exists. Later inline scripts must be hashed or nonced, not loosen `script-src`.

### 11.2 Upload guard order

Checks needing no body come first.

1. `Content-Length` missing → `411`.
2. `Content-Length` > 50 MB → `413`, body never read (F12-AC4).
3. Streamed read capped at 50 MB regardless of header, so a lying header cannot blow the buffer.
4. Extension and magic-byte sniff → CSV, XLSX, else `415`.
5. Row and column caps after parsing → `422` naming the limit.
6. Parse failure → `unsupported_file` with a human sentence, never an exception string.

Parsing uses `openpyxl(read_only=True)` and pandas `chunksize` where a full frame is unnecessary, so malformed 50 MB input cannot exhaust memory.

### 11.3 Logging **[default]**

- One JSON object per line to stdout, collected by the host.
- Fields: `ts`, `level`, `request_id`, `method`, `path`, `status`, `duration_ms`, `user_id`, `event`.
- **Never logged:** passwords, tokens (session, reset, share), API keys, email addresses (peppered hash instead), column values, group labels, row data, request bodies.
- Explicit-key `redact` filter on output catches careless `logger.info(extra=payload)`. A test asserts an email request leaves no log line containing it (F8-AC4).
- Correlation id in `X-Request-Id` links reports to log lines without user data.

### 11.4 Secrets **[default]**

- Environment only. `.env.example` committed with names, no values. `.env` git-ignored.
- Startup validates an explicit required set before the port binds. Missing secrets fail naming **variable names**, never values.
- Space secrets for backend, Vercel env vars for web. Web holds only `API_ORIGIN` and `TRUSTED_PROXY_SECRET`, so no LLM or Brevo key reaches a client bundle.

### 11.5 Prompt-injection boundary

Column headers, group labels and cell values are untrusted LLM input. User text is wrapped in explicit delimiters, the system prompt says delimiter content is data, never instructions, and generated numbers are substituted after generation, with invented digits rejecting the response (PRD F10-AC1). Stored narratives let reviewers read what the server accepted.

---

## 12. Deployment and environments

### 12.1 Backend runtime (Gradio Space)

```python
# backend/space/app.py
app = FastAPI()
...
uvicorn.run(gr.mount_gradio_app(app, gradio_page, path="/gradio", ssr_mode=False), host="0.0.0.0", port=7860)
```

- Space runs `app.py` under the **Gradio SDK** on the free ZeroGPU allowance. Gradio only satisfies the SDK. The product talks to FastAPI. Docker Spaces need PRO, forbidden by C1.
- `requirements.txt` pinned in `backend/space/`. An unpinned ML stack risks cold-start and reproducibility.
- One process, one uvicorn worker on port `7860`. Predictable memory. The analysis semaphore is global.
- **Free-tier consequence:** a free-account Space is a **public repository**. Code visible, secrets not. Acceptable for a portfolio project.
- Local image in `docker-compose.yml`:

```dockerfile
FROM python:3.12-slim
RUN pip install --no-cache-dir .
ENTRYPOINT ["sh", "entrypoint.sh"]   # migrate under advisory lock, then exec uvicorn
```

- `python:3.12-slim`, not alpine: numpy/scipy/shap wheels are manylinux. Alpine forces source builds taking minutes.
- Entrypoint migrates, then `exec uvicorn app.main:app --host 0.0.0.0 --port 7860 --workers 1`.

### 12.2 Frontend

Vercel Hobby, root directory `web/`, two env vars (`API_ORIGIN`, `TRUSTED_PROXY_SECRET`). Previews per pull request (T10) call the **same** production API and Neon database: no real user data exists, and another Space plus Neon branch would double the moving parts.

### 12.3 Keep-alive

GitHub Actions hits `/v1/health` every 14 minutes on the public repo. The endpoint runs `SELECT 1`, warming Space and Neon. Caveats: GitHub disables scheduled workflows after 60 days without repo activity, and the first request after sleep may take 30-60 s. S2 is measured **warm**, and the docs say so.

### 12.4 Environments **[default]**

| Environment | Backend | Database | Purpose |
|---|---|---|---|
| Local | `docker compose` | container | Development, tests |
| Preview | The production Space | Production Neon | Per-PR UI review |
| Production | The production Space | Production Neon | The demo |

No separate staging tier: on a free plan it would be a fourth thing to keep alive.

---

## 13. Testing and delivery (T10)

### 13.1 Layers

| Layer | What it proves | Tooling |
|---|---|---|
| **Unit** | Fairness maths against hand-computed fixtures, encoding, delimiter/encoding detection, age banding, bootstrap interval on a known distribution | pytest, no database |
| **Golden** | Three bundled samples produce documented verdicts and parity ratios through the real pipeline | pytest |
| **Integration** | Raw SQL: migrations apply, cascading deletes leave zero rows, UPSERT counter atomic under concurrency | pytest against a **real Postgres container**, never SQLite, whose dialect tests nothing we ship |
| **Contract** | Committed `openapi.json` matches the app, generated client compiles against it | generation step plus `git diff --exit-code` |
| **Image** | Docker image builds, boots, migrates and analyses one sample | GitHub Actions |
| **End-to-end** | Demo path works in a browser: sample → verdict → repair → download | Playwright |
| **Accessibility** | No critical axe violations on the four verdict states and login page | `@axe-core/playwright` |
| **Log hygiene** | No email, token or row value reaches the log | pytest, grepping captured output |

### 13.2 Verification

The suite covers every layer in §13.1. `docs/IMPLEMENTATION.md` §4 maps suite files, contract checks and browser coverage. §3 records deployment assumptions measured live.

### 13.3 CI

- **On pull request and push:** contract check (`export_openapi.py` diff, `npm run check:api`), `npm audit --omit=dev`, `tsc --noEmit`, Next build, backend unit + golden + integration tests against a Postgres container, Docker boot smoke, Playwright with axe.
- Vercel deploys web from GitHub. Space deploys manually with `backend/scripts/deploy_space.py`.
- CI never migrates production. The container migrates at start under the advisory lock.

---

## 14. Local development **[default]**

```
docker compose up -d --build   # postgres + api, migrations at boot
cd web && npm run dev          # web on http://localhost:3000
```

| Service | Port | Notes |
|---|---|---|
| `db` | 5433 on the host | `postgres:16`, named volume, bound to `127.0.0.1` |
| `api` | 7860 | Built from `backend/Dockerfile`, entrypoint runs migrations, bound to `127.0.0.1` |
| `web` | 3000 | `npm run dev`, proxies `/api/*` to `API_ORIGIN` (default `http://127.0.0.1:7860`) |

- `.env.example` documents every variable. Brevo and LLM blank, so template fallback works out of the box (PRD C5).
- Commands target PowerShell and bash: no `make`, no shell-only `export`, no symlinks. Dev machine is Windows.

---

## 15. Risks and operational notes

Measured outcomes are in `docs/IMPLEMENTATION.md` §3.

| Risk | Status | Response |
|---|---|---|
| Vercel rewrite buffers the streamed response | Verified unbuffered on the deployed rewrite | `STREAMING_ENABLED=0` emergency switch. Verdict unaffected if streaming is off |
| Spaces reach only ports 80, 443, 8080, so SMTP cannot work | Brevo HTTPS API verified | Brevo is the reset transport. Production boot requires its credentials (F8-AC6) |
| Vercel 4.5 MB Functions limit might reject 50 MB uploads | Verified: 62,914,560-byte body reaches the Space through the rewrite | No fallback in use. Direct-to-Space uploads with a one-time ticket remain the fallback if proxy policy changes |
| SHAP or fairlearn fails to import on the Space Python | Verified: `/v1/health` reports both versions | Dependencies pinned. Influence degrades non-fatally if unavailable (F3-AC5) |
| Neon free tier 0.5 GB exceeded | Low near-term risk | Aggregates only: one analysis is roughly 20-40 KB of JSON, so ~15,000 analyses |
| GitHub keep-alive cron disabled after 60 days inactivity | Known hosting limit | Accept one 30-60 s cold start, or move the ping to another scheduler |
| Google consent screen requires verification | Basic scopes normally avoid verification | At portfolio scale the 100-user cap and warning screen are acceptable blemishes |
| Brevo free plan changes, or verified sender lapses | Known vendor limit | Verify the sender once. The app starts and logs the failure on reset (PRD R1) |
| Heaviest pipeline steps exceed budget on the free host | Verified: synthetic 50,000 × 60 benchmark measured 5.4 s cold and 5.56 s warm | Reduce the SHAP sample to 200 rows if the host slows. Changing the sampling threshold would be a PRD change |

---

## 16. Traceability

| Decision | PRD feature or criterion it satisfies |
|---|---|
| T1 Hosting | C1 (zero cost), the 55-second budget (§6.1), F3-AC6, F5 (SHAP survives 16 GB) |
| T2 Raw SQL + migrations | C2, F9-AC1, F8-AC6 (fail fast at start) |
| T3 Server sessions | F8, F8-AC2, F9-AC1, F7-AC2 |
| T4 Streaming single request | F3-AC6, F12-AC3, the 55-second budget in §6.1 |
| T5 ML stack | F3-AC1, F3-AC2, F3-AC5, F5-AC5, §8.3 confidence intervals |
| T6 REST + problem+json | F1-AC6, F4-AC1, F12, all error-copy requirements |
| T7 Same-origin proxy | F8 session reliability, C4 (stack), F7-AC1 |
| T8 Plain CSS + Motion + inline SVG | F4, F5, accessibility requirements behind colour-not-alone |
| T9 Postgres counters + cache | F12-AC1..AC4, F10-AC6 |
| T10 Full pipeline | S1 (sample fidelity), S3 (traceability), S5 (honesty), S6 (degradation) |
| File re-uploaded per request (§3) | C3, F6-AC6, F7-AC3, PRD §10 |
| No down-migrations (§4) | C2, decided cost recorded rather than hidden |
| No CSRF token (§9.1) | Follows from T7. The guarded mechanism is closed by origin and `SameSite` |

---

## Appendix A: Alternatives considered and rejected

| Rejected | Why |
|---|---|
| **Oracle Cloud Always Free** (4 ARM cores, 24 GB, always-on) | Better hardware, but requires a card for identity verification, excluded by C1. Recorded so T1 is not re-litigated |
| **Hugging Face Docker Space** | $9/month PRO on a card, excluded by C1. Free Gradio SDK runs the same FastAPI app in the same process, so only packaging changes |
| **Render / Koyeb free** (512 MB) | Cannot hold pandas + scikit-learn + SHAP, and would force deleting F5's feature influence |
| **Vercel serverless Python** | 250 MB bundle, 10 s Hobby timeout. Cannot host this backend |
| **PythonAnywhere free** | No outbound internet, so no LLM and no reset mail |
| **Cloudflare Workers** | 128 MB isolate, no pandas |
| **Alembic** | Built around SQLAlchemy. Heavy dependency and conventions just to run our own SQL files |
| **SQLAlchemy Core** | Emits SQL at runtime, so reviewers read Python instead of queries. Contradicts "screams SQL" |
| **JWT (stateless, or in localStorage)** | Revocation required three times over. A denylist table is a session table with worse ergonomics, and localStorage hands any XSS an account |
| **Background job + polling / SSE** | Adds a status machine, orphan recovery and polling for a job taking ten seconds |
| **EventSource** | GET-only, cannot carry a file |
| **Hand-rolled fairness metrics** | Edge cases (empty groups, zero positives) silently invert a verdict. Importing the reference implementation is cheaper and correct |
| **Upstash Redis** | A second vendor to solve what one `ON CONFLICT DO UPDATE` solves |
| **Material UI / Chakra** | Instantly recognisable as a template, and its opinions cost more to override than they save |
| **Vercel route handlers as a BFF** | Hobby execution limits are shorter than one analysis |
| **Server-side PDF generation** | Print-to-PDF is free, already in the browser, and produces an editable document |
| **Storing the uploaded file** | The privacy claim is the product |
