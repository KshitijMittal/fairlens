# FairLens — Implementation and Test Map

| | |
|---|---|
| **Version** | 3.0 |
| **Status** | Current. Reflects the shipped backend, web app and test suites. |
| **Date** | 29 December 2026 |
| **Baseline** | `docs/PRD.md` v2.3, `docs/TRD.md` v2.4, `docs/APP_FLOW.md` v2.3, `docs/UI_UX.md` v3.5, `docs/BACKEND_SCHEMA.md` v2.3 |

---

## 0. How to read this document

- **Section 1** maps the code tree to the responsibilities it owns.
- **Section 2** lists the invariants the design depends on and where each is enforced.
- **Section 3** records the deployment assumptions that were measured on the live stack.
- **Section 4** maps every product feature and every document-protecting test to its suite.
- **Section 5** states the known limits that remain in the shipped system.

Product behaviour lives in the PRD and App Flow, technical decisions in the TRD, visual rules in the UI/UX specification, and data shapes in the backend schema.

---

## 1. Code map

```text
fairlens/
├─ backend/
│  ├─ app/
│  │  ├─ main.py             FastAPI app, middleware, health, startup guards
│  │  ├─ api/                auth, account, analyses, repairs, shares, chat routes
│  │  ├─ auth/               argon2id, session cookies, token hashing
│  │  ├─ core/               config, settings, verdict, report_text, caches, problems
│  │  ├─ db/                 pool, migrations/*.sql, queries/*.sql, repository
│  │  └─ services/           parsing, upload, engine, repairs, llm, rate_limit
│  ├─ scripts/               deploy_space.py, export_openapi.py, make_big_csv.py
│  ├─ space/                 Hugging Face Gradio mount wrapper
│  ├─ Dockerfile
│  ├─ openapi.json           committed FastAPI contract
│  └─ pyproject.toml
├─ web/
│  ├─ app/                   Next.js App Router pages
│  ├─ components/            landing, report, dropzone, confirmation, run log, auth
│  ├─ e2e/                   Playwright specs and fixtures
│  ├─ lib/                   generated API types, client helpers, profile options
│  └─ middleware.ts          forwards the visitor IP behind a shared secret
├─ samples/                  three bundled datasets and their sources
├─ scripts/                  make_samples.py
├─ tests/                    pytest suites; integration/ recreates the schema
├─ docs/                     product, technical, UI, schema, and implementation docs
└─ docker-compose.yml        Postgres 16 and the API container
```

The backend has 17 migrations, applied under an advisory lock at boot. The web app talks only to its own origin; `/api/*` is rewritten to the Space, and the browser never calls the FastAPI host directly.

---

## 2. Invariants and enforcement

| Invariant | Enforcement |
|---|---|
| No uploaded row is stored. Reparsed CSV bytes exist only in memory and behind a short-lived download token | Parsing returns aggregates and drops the frame; `tests/test_no_row_data.py` checks payloads and `tests/integration/test_cascade.py` proves deletion leaves no rows |
| Stored metrics are immutable | Triggers in `0014_immutability.sql`; `tests/integration/test_immutability.py` |
| A verdict result is reproducible from the same file, confirmations and seed | Seeded folds and bootstrap; golden tests and `tests/test_payload_contract.py` |
| The client never computes or edits a number | Server-authored sentences in `backend/app/core/report_text.py`; `tests/test_report_text.py` and `web/e2e/traceability.spec.ts` |
| `Inconclusive` is never rendered as `Pass` | Verdict precedence in `verdict.py`; `web/e2e/inconclusive.spec.ts` |
| Deleting an account removes every owned row | Cascades from `users`; `tests/integration/test_cascade.py` and `tests/integration/test_account_delete.py` |
| LLM output cannot introduce a figure | Placeholder substitution and digit rejection in `services/llm.py`; `tests/test_llm_guard.py` |

---

## 3. Deployment assumptions verified

Measured on the deployed free-tier stack. These are recorded outcomes, not future checks.

| Assumption | Recorded result |
|---|---|
| The Vercel rewrite streams NDJSON without buffering | 20,000-row run through `fairlens-app.vercel.app/api/v1/analyses` delivered six stage frames plus the result; first at 2.1 s, last at 5.0 s, spread 3.0 s |
| The Space can send password-reset mail through Brevo over HTTPS | Brevo accepted a test send (HTTP 202); the app uses Brevo as its reset transport |
| A 50 MB-class upload traverses the rewrite | A 62,914,560-byte body reached the Space as the same byte count (HTTP 200) |
| SHAP and fairlearn import on the Space's Python | `/v1/health` reported SHAP 0.54.1 and fairlearn 0.15.0 |
| The free host fits the analysis budget | Synthetic 50,000 × 60 benchmark: 5.4 s cold and 5.56 s warm, inside the 20 s warm target and 55 s budget |

Dates for these measurements are kept in the commit history; re-measure after changing the host, proxy, or dependency pins.

---

## 4. Test map

### 4.1 Backend unit, golden and contract suites

| Area | Test files |
|---|---|
| F1 upload and ingest | `tests/test_parsing.py`, `tests/test_sampling.py`, `tests/test_upload_guard.py` |
| F2 confirmation | `tests/test_detection.py`, `tests/test_parsing.py` |
| F3 analysis and determinism | `tests/test_golden_samples.py`, `tests/test_golden_scholarship.py`, `tests/test_payload_contract.py`, `tests/test_influence.py`, `tests/test_stress.py`, `tests/test_definition_sensitivity.py` |
| F4/F5 summary, technical view and copy | `tests/test_report_text.py`, `tests/test_llm_guard.py`, `web/e2e/traceability.spec.ts` |
| F6 repairs | `tests/test_repairs.py`, `tests/integration/test_repairs_refresh.py`, `web/e2e/repairs.spec.ts` |
| F7 report, share link, print | `tests/integration/test_account_delete.py`, `web/e2e/share.spec.ts`, `web/e2e/print.spec.ts`, `web/e2e/traceability.spec.ts` |
| F8 accounts, sign-in, reset | `tests/test_passwords.py`, `tests/test_log_hygiene.py`, `tests/test_startup.py`, `tests/integration/test_auth.py` |
| F9 history and deletion | `tests/integration/test_account_delete.py`, `tests/integration/test_cascade.py`, `tests/integration/test_top_level.py`, `web/e2e/history.spec.ts`, `web/e2e/account.spec.ts` |
| F10 narrative and chat | `tests/test_llm_guard.py`, `tests/test_chat_scope.py`, `tests/integration/test_llm_cache.py`, `web/e2e/narrative.spec.ts` |
| F11 bundled samples | `tests/test_golden_samples.py`, `tests/test_golden_scholarship.py`, `web/e2e/anonymous.spec.ts` |
| F12 abuse protection | `tests/test_client_ip.py`, `tests/test_upload_guard.py`, `tests/integration/test_rate_limit.py`, `web/e2e/upload.spec.ts` |
| F13 stress and definition sensitivity | `tests/test_stress.py`, `tests/test_definition_sensitivity.py`, `web/e2e/traceability.spec.ts` |
| Privacy and payload | `tests/test_no_row_data.py`, `tests/test_payload_contract.py` |

### 4.2 Integration suites (real Postgres)

| Area | Test files |
|---|---|
| Schema and migrations | `tests/integration/test_migrations.py`, `tests/integration/test_immutability.py`, `tests/integration/test_pool_recovery.py` |
| Auth, reset and upload wall | `tests/integration/test_auth.py` |
| Validation, sampling offer and budget | `tests/integration/test_analyses_validation.py` |
| Stored round-trip and top-level history | `tests/integration/test_roundtrip.py`, `tests/integration/test_top_level.py`, `tests/integration/test_deciding_checks.py` |
| Anonymous cache | `tests/integration/test_anonymous_cache.py` |
| Repairs and refresh | `tests/integration/test_repairs_refresh.py` |
| Shares, profile, password change, account deletion | `tests/integration/test_account_delete.py`, `tests/integration/test_cascade.py` |
| Narrative and chat cache | `tests/integration/test_llm_cache.py` |
| Rate limits and atomic counters | `tests/integration/test_rate_limit.py` |

### 4.3 Contract and frontend checks

| Check | Command or file |
|---|---|
| OpenAPI contract matches the app | `python backend/scripts/export_openapi.py` plus `git diff --exit-code -- backend/openapi.json` |
| Generated TypeScript client matches the contract | `npm run check:api` in `web/` |
| TypeScript | `npx tsc --noEmit` in `web/` |
| Production build | `npm run build` in `web/` |
| Dependency audit | `npm audit --omit=dev` in `web/` |

### 4.4 Browser suites

| Area | Playwright spec |
|---|---|
| Landing, drop, confirm, run and report | `upload.spec.ts`, `upload-validation.spec.ts`, `skeleton.spec.ts`, `anonymous.spec.ts`, `auth-dialog.spec.ts`, `onboarding.spec.ts` |
| Verdict states and traceability | `verdicts.spec.ts`, `inconclusive.spec.ts`, `traceability.spec.ts` |
| Repairs, share, history and account | `repairs.spec.ts`, `share.spec.ts`, `history.spec.ts`, `account.spec.ts`, `profile.spec.ts` |
| Narrative, print and theme | `narrative.spec.ts`, `print.spec.ts`, `theme.spec.ts` |
| Accessibility and contrast | `a11y.spec.ts`, `contrast.spec.ts` |

### 4.5 Tests that protect the documents and privacy

| Test | Asserts |
|---|---|
| `tests/test_report_text.py` | Headlines, check sentences, amplification forms, privacy line and disclaimer match the UI/UX copy verbatim |
| `tests/integration/test_deciding_checks.py` | The stored deciding-check array matches the check rows that produced the verdict |
| `tests/test_no_row_data.py` | No serialised payload contains a cell value |

---

## 5. Known limits

| Limit | Behaviour |
|---|---|
| Anonymous sample results live in one process | 50-entry cap and 30-minute TTL; an expired or restarted run shows not-found. Signed-in runs are stored in Postgres |
| Repaired CSV downloads are in memory | 8 entries, 30-minute TTL and a 96 MB total cap; a file too large to cache can still be compared but its download expires |
| Definition sensitivity is skipped above 20,000 rows | Bounded to protect the 20 s warm target; the skip is recorded in the payload |
| Free-tier cold start | The first request after sleep can take 30–60 s; the keep-alive workflow pings health every 14 minutes |
| Password-reset mail on the free relay | Can land in spam without a custom sending domain with SPF/DKIM/DMARC |
| Live Google OAuth is not exercised in CI | Covered by integration tests for the provider flag and startup guards only; the deployed flow is verified manually |
| The 50,000 × 60 benchmark is synthetic | Real datasets with heavier encoding or proxy work can run slower; the 55 s request budget remains enforced |

---

*End of Implementation and Test Map.*
