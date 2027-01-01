# FairLens

FairLens checks a tabular dataset for bias before a model is trained on it. Upload a CSV, confirm what the columns mean, and see what your data would teach a model before the model learns it.

[![CI](https://github.com/KshitijMittal/fairlens/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KshitijMittal/fairlens/actions/workflows/ci.yml)
[![Next.js](https://img.shields.io/badge/Next.js-15.5.31-black?logo=nextdotjs)](https://nextjs.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.162-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)](https://www.python.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Live demo:** [fairlens-app.vercel.app](https://fairlens-app.vercel.app)  
**API health:** [kshitijmittal07-fairlens-probe.hf.space/v1/health](https://kshitijmittal07-fairlens-probe.hf.space/v1/health)

## Demo video

A 90-second walkthrough of a real run: upload, confirm the columns, verdict, repairs, then share, open the link signed out, and revoke it.

<video controls muted playsinline preload="metadata" poster="docs/screenshots/demo-poster.jpg" width="100%">
  <source src="docs/demo.mp4" type="video/mp4">
  <a href="docs/demo.mp4">Open the demo video (MP4, 20 MB)</a>
</video>

If the player does not load, [download or open `docs/demo.mp4`](docs/demo.mp4) directly.

![FairLens landing page](docs/screenshots/landing-light.png)

## What it does

FairLens accepts CSV and XLSX files up to 50 MB and 100,000 rows. Datasets over 50,000 rows get a seeded random sample option, and three bundled samples run in one click without an upload.

It returns one verdict (`Fail`, `Warn`, `Inconclusive` or `Pass`) with the checks that decided it. `Inconclusive` never counts as `Pass`. Every check shows its value, a 95% confidence interval and a plain-English sentence.

| Code | Check | What it looks at |
|---|---|---|
| C1 | Historical disparity | Selection rates between groups in the recorded outcomes |
| C2 | Model disparity | Selection rates between groups in the model's predictions |
| C3 | Amplification | Whether the model widens, preserves or narrows the gap already in the data |
| C4 | Equal opportunity | True-positive-rate gap between groups |
| C5 | Sample adequacy | Whether group sizes and outcome counts are enough to trust the result |

The overall verdict takes the most severe state across the checks, in the order `Fail` > `Inconclusive` > `Warn` > `Pass`. Confidence intervals come from a seeded 1,000-resample bootstrap, so the same file and confirmations always produce the same numbers.

The report also shows who is affected and by how much, plus a technical view with per-group selection rates, TPR/FPR, the model card, encoding choices, proxy scan, SHAP influence, stress tests and definition sensitivity. Repairs reweigh, resample or drop sensitive columns and proxies. Each repair runs on the same folds and seed as the report and sits side by side for comparison. Reports have short and full views, print in greyscale, and can be shared through a revocable link. Narrative prose and report chat are checked against server-authored numbers, with a labelled template fallback when no model is configured. Accounts support email/password and Google sign-in, saved history, profile settings, theme and full account deletion.

### Bundled samples

| Sample | Group column | Outcome | Parity ratio | Verdict |
|---|---|---|---|---|
| `loan_approvals.csv` | `gender` | `decision = approved` | 0.695 | **Fail**, C1 and C2 fail |
| `hiring_shortlist.csv` | `ethnicity` | `shortlisted = yes` | 0.875 | **Warn**, C1 and C2 warn |
| `scholarship.csv` | `region` | `awarded = yes` | 0.995 | **Pass**, all five checks green |

Sources, perturbations and licences are in [`samples/README.md`](samples/README.md).

## Screenshots

| Confirm the columns | Compare repairs |
|---|---|
| ![Confirmation step](docs/screenshots/confirmation.png) | ![Repair comparison](docs/screenshots/repairs.png) |

![Report view](docs/screenshots/report-light.png)

## How an analysis runs

```mermaid
flowchart LR
    A[Upload CSV / XLSX or pick a sample] --> B[Inspect: parse, clean, detect columns]
    B --> C[Confirm outcome, positive value, group]
    C --> D[Engine: C1-C5, bootstrap CIs, model card, proxies]
    D --> E[Verdict, narrative, report]
    E --> F[Optional: repairs re-scored on the same folds]
    E --> G[Optional: share link or report chat]
```

Upload and analysis progress stream as NDJSON through the Next.js rewrite, so the stage list updates while the engine runs.

## Architecture

```mermaid
flowchart TB
    subgraph Browser
        U[Visitor]
    end

    subgraph Vercel["Vercel (Next.js 15 App Router)"]
        W[Pages and components]
        M[Middleware: forwards client IP with shared secret]
        R[/api/* rewrite/]
    end

    subgraph Space["Hugging Face Space (Gradio SDK mount, free tier)"]
        API[FastAPI: all maths, SQL, secrets]
        E[Engine: scikit-learn, fairlearn, SHAP, bootstrap]
        API --> E
    end

    DB[(Neon Postgres 16<br/>aggregates, report text, tokens only)]

    U --> W
    W --> M --> R -->|HTTPS, streamed| API
    API -->|psycopg3 pool| DB
```

The browser only talks to the Next.js origin. Vercel rewrites `/api/*` to the Hugging Face Space, and the FastAPI backend is never called directly. A shared secret (`TRUSTED_PROXY_SECRET`) lets the Vercel middleware pass the real visitor IP to the API for rate limiting. The backend runs in one uvicorn worker inside a Gradio mount, applies 17 SQL migrations under an advisory lock at boot, and keeps the analysis deterministic.

### Privacy and security

- The uploaded file is parsed, analysed and discarded in one request. No row from the file reaches the database. Only aggregates, generated report text, share tokens and account records are stored. `tests/test_no_row_data.py` enforces this. Repaired CSVs are generated on demand and served through a short-lived download token.
- Every analysis is independent. There are no third-party cookies or tracking, and nothing is trained across users.
- Passwords use argon2id and need at least 8 characters with upper, lower, numeric and special characters. Sessions use `HttpOnly`, `SameSite=Lax` cookies that are `Secure` in production. Google sign-in uses the authorization-code flow with PKCE and minimal scopes, and existing email accounts are never auto-linked.
- Client IPs are hashed with `RATE_LIMIT_PEPPER` before rate-limit counters touch the database. Production boot refuses to start without `BREVO_API_KEY`, `BREVO_SENDER` and `RATE_LIMIT_PEPPER`.
- Share links can be revoked at any time. Account deletion cascades through every table and leaves zero rows.
- LLM output is validated against server-authored numbers. A mismatch or provider failure falls back to a labelled deterministic template.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 (App Router), React 18, TypeScript, self-hosted Geist fonts, inline SVG charts, custom CSS with light/dark tokens |
| Backend | Python 3.12+, FastAPI, uvicorn, pandas, NumPy, SciPy, scikit-learn, fairlearn, SHAP, openpyxl, psycopg3 |
| Data | PostgreSQL 16 (Neon in production), plain SQL migrations, no ORM |
| Auth | argon2id, Google OAuth 2.0 (PKCE), Brevo HTTPS API for password reset |
| AI narrative | Gemini 3.5 Flash Lite primary, OpenRouter fallback, deterministic template fallback |
| Testing | pytest (unit, golden, integration, contract, log hygiene), Playwright, axe-core, contrast specs |
| Deployment | Vercel Hobby, Hugging Face Space (Gradio SDK, ZeroGPU free tier), Neon free tier, Docker Compose locally |

## Getting started

### Full stack with Docker

Docker Desktop is required.

```bash
git clone https://github.com/KshitijMittal/fairlens.git
cd fairlens
cp .env.example .env    # fill in what you need. everything optional has a fallback
docker compose up -d --build
```

This starts Postgres 16 on `127.0.0.1:5433` and the API on `127.0.0.1:7860`. Start the web app separately:

```bash
cd web
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

A few things that will save you time:

- `API_ORIGIN` defaults to `http://127.0.0.1:7860`. Use the IP rather than `localhost`. On Windows, `localhost` resolves to `::1` first while the compose port is IPv4, so proxied calls fail.
- Keep the web port equal to `APP_ORIGIN` in the API environment. Otherwise password-reset and OAuth redirect links point at the wrong address.
- Do not run `next build` while `next dev` is serving. Both use `web/.next`, and the build replaces chunks the dev server has already loaded. Stop the dev server, build, then start it again.
- Without AI keys the app starts in template-fallback mode. Without Google client credentials the Google sign-in button is hidden.

### Tests

```bash
# Backend: unit and golden tests need no database
python -m venv .venv
.\.venv\Scripts\Activate.ps1    # macOS/Linux: source .venv/bin/activate
pip install -e "./backend[dev]"
pytest -q --ignore=tests/integration

# Integration tests against the compose Postgres.
# TEST_DATABASE_URL must point at a disposable database: the suite recreates the schema.
$env:TEST_DATABASE_URL = "postgresql://fairlens:fairlens@localhost:5433/fairlens"
pytest tests/integration -q

# Frontend checks
cd web
npm ci
npx tsc --noEmit
npm run build

# End-to-end (requires the compose stack and the web server on :3000)
npx playwright install chromium
npm run test:e2e
```

## Environment variables

Copy `.env.example` to `.env`. It lists every variable. The backend reads its own process environment and `.env`.

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Pooled Postgres connection string |
| `DATABASE_URL_UNPOOLED` | Yes | Direct connection used for migrations. falls back to `DATABASE_URL` |
| `ENV` | No | `development` by default. `production` enables strict startup guards and secure cookies |
| `APP_ORIGIN` | Yes | Public web origin, used for password-reset links and the Google OAuth callback |
| `API_ORIGIN` | Yes (web) | Backend origin the Next server proxies to. defaults to `http://127.0.0.1:7860` |
| `HF_TOKEN` | Deploy only | Hugging Face token used by `backend/scripts/deploy_space.py`. never read by the app |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth client ID. sign-in is hidden when unset |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth client secret |
| `BREVO_API_KEY` | Yes (production) | Brevo API key for password-reset emails over HTTPS |
| `BREVO_SENDER` | Yes (production) | Verified sender address in Brevo |
| `GEMINI_API_KEY` | Optional | Primary AI narrative provider |
| `OPENROUTER_API_KEY` | Optional | Fallback AI narrative provider |
| `OPENROUTER_BASE_URL` | Optional | OpenRouter base URL. defaults to `https://openrouter.ai/api/v1` |
| `RATE_LIMIT_PEPPER` | Yes (production) | Pepper for hashing client IPs in rate-limit counters. production boot refuses to start without it |
| `TRUSTED_PROXY_SECRET` | Recommended | Shared secret between the Vercel middleware and the API for forwarding client IPs. set the same value in Vercel and the Space |

## Testing and CI

Every push to `main` and every pull request runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

- **Contract:** exports OpenAPI from the FastAPI app and fails if `backend/openapi.json` drifted. It also checks that `web/lib/api-types.ts` matches the contract.
- **Backend:** pytest against a Postgres 16 service, covering unit logic, golden sample verdicts, integration flows against the real schema, the payload contract, deterministic report text, log hygiene and the no-row-data guarantee.
- **Frontend:** `npm ci`, `npm audit --omit=dev`, `tsc --noEmit` and `next build`.
- **End-to-end:** boots the compose stack, verifies the image migrates and analyses a sample, then runs the Playwright suite (upload, confirmation, verdicts, repairs, sharing, accounts, accessibility, contrast, print, theme, narrative).

## Project structure

```text
fairlens/
├── backend/
│   ├── app/
│   │   ├── api/          # FastAPI routers: auth, account, analyses, chat, shares
│   │   ├── auth/         # argon2id hashing, sessions, Google OAuth
│   │   ├── core/         # config, verdicts, report text, caches, problem responses
│   │   ├── db/           # pool, repository, migrations/*.sql, queries/*.sql
│   │   └── services/     # engine, parsing, upload, repairs, rate limit, LLM narrative
│   ├── scripts/          # deploy_space.py, export_openapi.py, make_big_csv.py
│   ├── space/            # Hugging Face Gradio mount wrapper
│   ├── Dockerfile
│   ├── openapi.json
│   └── pyproject.toml
├── web/
│   ├── app/              # Next.js routes: landing, analysis/[id], shared/[token], auth, account
│   ├── components/       # landing, report, dropzone, confirmation, run log, auth
│   ├── e2e/              # Playwright specs and fixtures
│   ├── lib/              # API client types, profile options, error helpers
│   ├── middleware.ts     # forwards visitor IP behind a shared secret
│   └── package.json
├── samples/              # three bundled datasets and their sources
├── scripts/              # make_samples.py
├── tests/                # pytest suites. integration/ recreates the schema
├── docs/                 # product, technical, UI, schema and demo docs
├── docker-compose.yml
├── LICENSE
└── README.md
```

## Documentation

| Document | Contents |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | Product requirements, users, features, acceptance criteria |
| [`docs/TRD.md`](docs/TRD.md) | Technical architecture, pipeline, API, security, deployment |
| [`docs/APP_FLOW.md`](docs/APP_FLOW.md) | Routes, states and transitions |
| [`docs/UI_UX.md`](docs/UI_UX.md) | Visual system, copy, components, accessibility, performance |
| [`docs/BACKEND_SCHEMA.md`](docs/BACKEND_SCHEMA.md) | Entities, invariants, migrations, queries, payload contract |
| [`docs/IMPLEMENTATION.md`](docs/IMPLEMENTATION.md) | Code map, invariants, verified deployment results, test map, known limits |
| [`docs/demo.mp4`](docs/demo.mp4) | 90-second demo video |
| [`samples/README.md`](samples/README.md) | Bundled samples, sources, licences, perturbations |

## License

FairLens is released under the [MIT License](LICENSE). Bundled sample datasets carry their own licences, noted in [`samples/README.md`](samples/README.md). `loan_approvals.csv` is derived from UCI Statlog (German Credit) data under CC BY 4.0, and the other two samples are synthetic CC0.
