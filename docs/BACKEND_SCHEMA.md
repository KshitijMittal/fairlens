# FairLens backend schema

|||
|---|---|
|Version|2.3|
|Status|Implemented. Decisions closed.|
|Date|28 October 2026|
|Baseline|`docs/PRD.md` (v2.3 incl. §8.5 correction), `docs/TRD.md` (v2.4), `docs/APP_FLOW.md` (v2.3), `docs/UI_UX.md` (v3.5)|
|Companion|`backend/app/db/migrations/*.sql` implements this specification|
|Related|`docs/IMPLEMENTATION.md` covers schema tests and known limits|

## Decisions (S1-S8)

|#|Decision|Consequence|
|---|---|---|
|S1|Hybrid: checks and groups as rows, metadata `jsonb`|Constraints reject nonsense rates and Inconclusive without a reason. Integrity over unused reporting queries|
|S2|Narrative in its own table|`analyses` is written once, so a slow LLM cannot hold its transaction open|
|S3|Triggers reject every update|No bug, script or migration edits stored numbers. Delete and re-run|
|S4|A repair is an `analyses` row with `parent_id` + `repair_strategy`|One read path and payload. History reads a view, so its top-level filter cannot drop|
|S5|Rate-limit identifiers are `sha256(pepper ‖ ip)`|The counter table cannot become a visitor log|
|S6|Server authors every sentence with a figure|One number formatter. Copy changes are backend deploys|
|S7|`deciding_checks text[]`, every check at the deciding state, empty on Pass|Ties stay honest. Cache owned by §3.3|
|S8|JSON export assembled from tables on demand|One result definition, nothing stored twice|

PRD §8.5 set `Fail > Inconclusive > Warn > Pass` and dropped "core": a Pass cannot coexist with an unjudgeable check.

## 1. Conventions

|Rule|Detail|
|---|---|
|Naming|`snake_case`, plural tables, singular columns, abbreviations only `id`, `ci`, `n`|
|Primary keys|`uuid` + `gen_random_uuid()` for (`users`, `analyses`), `text` for token hashes, their own key|
|Timestamps|`timestamptz not null default now()`, always UTC. Never `timestamp`: an ambiguous fairness-report date is a small lie|
|Booleans|`not null` with explicit default. No nullable booleans, since three-valued logic loses states|
|Enumerations|`text` + `check`, never Postgres `enum`. Enum types need migration work, and this vocabulary grows|
|Numbers|`double precision` for rates and metrics (estimates, not money), `integer` for counts, no `numeric`|
|Nullability|Only where absence has meaning. Undocumented nullable columns are defects|
|Case|Emails stored as given, compared with `lower(email)` through a unique index|
|No soft deletes|A deleted row is gone. No `deleted_at`, archive or tombstone|
|Extensions|None. `gen_random_uuid()` is core in Postgres 13+, deployment runs 16|

## 2. Entity map

```
users ─┬─< sessions
       ├─< auth_tokens            (password reset)
       └─< analyses ─┬─< analysis_checks      (exactly 5)
                     ├─< analysis_groups      (one row per group per scope; 2 scopes)
                     ├─< analysis_narratives  (0 or 1)
                     ├─< analysis_repairs     (0..3, one per strategy)
                     ├─< chat_messages
                     ├─< shares
                     └─< analyses             (parent_id: a repair's child analysis)

top_level_analyses   (view over analyses, parent_id is null)

rate_limits     (no foreign keys, counters keyed by bucket + identifier)
llm_cache       (optional FK to analyses, cascade)
schema_migrations (the runner's own bookkeeping)
```

`analysis_checks` and `analysis_groups` are relational so constraints reject nonsense rates and "inconclusive with no reason". `model_card`, `encoding`, `thresholds`, `proxies` and `sampling` stay `jsonb`: read whole, never filtered. Eight tables would add joins and enforce nothing.

## 3. The three invariants

### 3.1 No row data, ever

No column holds a value from the uploaded file: no cell, row, repaired dataset or bytes. Stored data is column names, counts, rates, intervals, thresholds, model metadata and prose. A shape test whitelists every column that could hold user content.

`analyses.source_sha256` fingerprints the file so a repair proves it rebuilds the same dataset (App Flow A6). Group labels and `positive_value` (including `definition_sensitivity` alternatives) are definition metadata, not row data. No feature value is stored.

### 3.2 Metrics are immutable

`analyses`, `analysis_checks`, `analysis_groups` and `analysis_repairs` reject `UPDATE` at the database level. Cascading deletes still work. No bug, migration or script can edit a stored number.

`analysis_repairs` was the one gap. Refresh is `DELETE` + `INSERT` in one transaction (`0008`).

### 3.3 `deciding_checks` is a cache, with one owner

A cache over `analysis_checks.state` so history lists need no join. The check rows remain the source of truth.

- Owner: the verdict function in `backend/app/core/verdict.py`. Nothing else writes it.
- Shape: check codes at the deciding state, `C1`-`C5` order. `Fail` -> every failing check, `Warn` -> every warning, `Inconclusive` -> every inconclusive check, `Pass` -> empty.
- Consistency test: CI against real Postgres, fails if the column disagrees with the rows:

```sql
select a.id
from analyses a
where a.deciding_checks <> case
  when a.verdict = 'pass' then '{}'::text[]
  else (
    select coalesce(array_agg(c.check_code order by c.check_code), '{}')
    from analysis_checks c
    where c.analysis_id = a.id and c.state = a.verdict
  )
end;
```

Zero rows expected. The database checks shape and verdict agreement. This test checks the rows.

## 4. Migration list

|#|File|Creates|
|---|---|---|
|0001|`0001_users.sql`|`users`|
|0002|`0002_sessions.sql`|`sessions`|
|0003|`0003_auth_tokens.sql`|`auth_tokens`|
|0004|`0004_analyses.sql`|`analyses`|
|0005|`0005_analysis_checks.sql`|`analysis_checks`|
|0006|`0006_analysis_groups.sql`|`analysis_groups`|
|0007|`0007_analysis_narratives.sql`|`analysis_narratives`|
|0008|`0008_analysis_repairs.sql`|`analysis_repairs`|
|0009|`0009_chat_messages.sql`|`chat_messages`|
|0010|`0010_shares.sql`|`shares`|
|0011|`0011_rate_limits.sql`|`rate_limits`|
|0012|`0012_llm_cache.sql`|`llm_cache`|
|0013|`0013_top_level_analyses.sql`|history view|
|0014|`0014_immutability.sql`|rejection function + four triggers|
|0015|`0015_user_profile.sql`|`users` profile columns (`job_role`, `organisation`, `use_case`)|
|0016|`0016_user_profile_details.sql`|`users` profile detail columns (`job_title`, `sector`, `team_size`, `experience_level`)|
|0017|`0017_trim_use_cases.sql`|folds retired `use_case` into `other`|

The runner creates its own table first, since it needs it to know what to run:

```sql
create table if not exists schema_migrations (
  version    text primary key,
  checksum   text not null,
  applied_at timestamptz not null default now()
);
```

## 5. Identity and sessions

### 0001_users.sql

```sql
create table users (
  id                  uuid primary key default gen_random_uuid(),
  email               text not null,
  password_hash       text,
  google_sub          text,
  display_name        text,
  password_changed_at timestamptz not null default now(),
  created_at          timestamptz not null default now(),

  constraint users_email_shape
    check (position('@' in email) > 1 and length(email) <= 320),

  -- A user must be able to authenticate somehow.
  constraint users_has_a_method
    check (password_hash is not null or google_sub is not null)
);

create unique index users_email_lower_uniq on users (lower(email));
create unique index users_google_sub_uniq  on users (google_sub)
  where google_sub is not null;
```

|Column|Why|
|---|---|
|`password_hash` nullable|Google-only accounts have no password. argon2id (TRD §5.3)|
|`google_sub` nullable, unique|Google subject id. Email is not an identifier because addresses change hands|
|`password_changed_at`|Earlier reset tokens die. Replaces a token-invalidation table|
|`display_name`|Header only, never used for authorisation|

Both indexes exist because `unique` cannot express a normalised value or conditional presence.

### 0002_sessions.sql

```sql
create table sessions (
  token_hash text primary key,
  user_id    uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz,

  constraint sessions_expiry_after_creation check (expires_at > created_at)
);

create index sessions_user_idx   on sessions (user_id);
create index sessions_expiry_idx on sessions (expires_at);
```

- `token_hash` key: one index probe, no raw token to compare in constant time.
- `sessions_user_idx`: "sign out everywhere" is one `DELETE`, not a scan.
- `sessions_expiry_idx` serves the sweep (`DELETE ... WHERE expires_at < now()`) at container start and login (TRD §5.1), no cron.
- `last_seen_at` written at most hourly per session, or every request becomes a write.

### 0003_auth_tokens.sql

```sql
create table auth_tokens (
  token_hash text primary key,
  user_id    uuid not null references users(id) on delete cascade,
  purpose    text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz,

  constraint auth_tokens_purpose check (purpose in ('password_reset')),
  constraint auth_tokens_expiry_after_creation check (expires_at > created_at)
);

create index auth_tokens_user_idx on auth_tokens (user_id);
```

`purpose` has one value today so later token kinds need no twin table.

A token is valid when `used_at is null`, `expires_at > now()`, and `created_at > users.password_changed_at`. Password changes invalidate outstanding resets without deleting rows.

## 6. The analysis

### 0004_analyses.sql

```sql
create table analyses (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references users(id) on delete cascade,

  -- A repair produces a child analysis, so the comparison is a real row
  -- rather than a claim in prose (PRD F6).
  parent_id       uuid references analyses(id) on delete cascade,
  repair_strategy text,

  dataset_name   text not null,
  source_sha256  text not null
                 check (source_sha256 ~ '^[0-9a-f]{64}$'),
  is_sample      boolean not null default false,
  sample_slug    text,

  row_count      integer not null check (row_count >= 50),
  column_count   integer not null check (column_count between 2 and 60),
  columns        jsonb   not null,   -- [{name, inferred_type}] only, never values

  outcome_column text not null,
  positive_value text not null,
  group_column   text not null,
  group_count    smallint not null check (group_count between 2 and 10),
  age_banding    boolean not null default false,

  sampling       jsonb,              -- null when the whole file was analysed
  thresholds     jsonb not null,     -- echoed back with every result (F3-AC3)
  model_card     jsonb not null,
  encoding       jsonb not null,
  proxies        jsonb not null default '[]'::jsonb,

  -- The exact AnalysisResult returned to the client (S8). The tables below and
  -- analysis_checks/analysis_groups are the queryable projection; this column is
  -- what a stored read returns, so a stored result cannot drift from a fresh one.
  result         jsonb not null,

  verdict         text not null,
  -- Every check at the state that decided the verdict, C1..C5. Empty on a Pass.
  -- A cache owned by verdict.py; the consistency test lives in §3.3.
  deciding_checks text[] not null default '{}',

  seed           bigint  not null,
  engine_version text    not null,
  duration_ms    integer not null check (duration_ms >= 0),
  created_at     timestamptz not null default now(),

  constraint analyses_verdict
    check (verdict in ('fail', 'warn', 'inconclusive', 'pass')),

  -- A Pass with a deciding check, and a non-Pass with none, are both impossible.
  constraint analyses_deciding_checks_pass
    check ((verdict = 'pass') = (cardinality(deciding_checks) = 0)),

  constraint analyses_deciding_checks_vocabulary
    check (deciding_checks <@ array['C1','C2','C3','C4','C5']::text[]),

  -- At most five codes. Duplicates are prevented by the owner (§3.3):
  -- a check constraint cannot run the subquery that would detect them.
  constraint analyses_deciding_checks_length
    check (cardinality(deciding_checks) <= 5),

  constraint analyses_repair_strategy
    check (repair_strategy is null
           or repair_strategy in ('reweigh', 'resample', 'drop_proxies')),

  constraint analyses_parent_only_for_repairs
    check ((parent_id is null) = (repair_strategy is null))
);

create index analyses_user_created_idx on analyses (user_id, created_at desc);
create index analyses_parent_idx       on analyses (parent_id)
  where parent_id is not null;
create index analyses_sample_idx       on analyses (is_sample)
  where is_sample;
```

|Column|Why|
|---|---|
|`parent_id` + `repair_strategy`|F6 creates a child analysis per repair, F9 saves the chosen repair. Pairing constraint prevents an orphan child|
|`deciding_checks`|S7. Array because a Fail with two failing checks has two reasons, and picking one presents choice as fact|
|`deciding_checks` empty on Pass|`analyses_deciding_checks_pass`. Under §8.5 every check was judged and passed|
|`group_count` between 2 and 10|Database and parser, since eleven breaks layout and checks|
|`columns` jsonb|Names and types only. Technical view and fingerprint check read it|
|`result` jsonb|Payload as returned. `GET /v1/analyses/{id}` reads this column, so stored and fresh reads cannot drift (S8). `analysis_checks` and `analysis_groups` stay the queryable projection for history, repairs and consistency|
|`seed`|Derived seed (TRD §6.2), for reproducibility tests and repair fold reuse (F6-AC2)|
|`duration_ms`|Model card, and first place to look when slow|

Duplicates are prevented by the owner: a `check` cannot run a subquery, so `array['C1','C1']` passes the vocabulary and length checks. `verdict.py` builds the array, and the §3.3 test catches duplicates.

Anonymous samples never reach this table. `user_id` is `NOT NULL`, so no row exists without an owner. Anonymous results live in the API process's memory cache (TRD §8.1, `docs/IMPLEMENTATION.md` §5) for 30 minutes (F9-AC5).

### 0005_analysis_checks.sql

```sql
create table analysis_checks (
  analysis_id uuid not null references analyses(id) on delete cascade,
  check_code  text not null,
  state       text not null,
  value       double precision,
  ci_low      double precision,
  ci_high     double precision,
  threshold   jsonb not null,
  reason      text,

  primary key (analysis_id, check_code),

  constraint analysis_checks_code
    check (check_code in ('C1', 'C2', 'C3', 'C4', 'C5')),
  constraint analysis_checks_state
    check (state in ('pass', 'warn', 'fail', 'inconclusive')),
  constraint analysis_checks_interval
    check (ci_low is null or ci_high is null or ci_low <= ci_high),
  -- An inconclusive check always says why, and a decided one never does.
  constraint analysis_checks_reason
    check ((state = 'inconclusive') = (reason is not null)),
  constraint analysis_checks_reason_vocabulary
    check (reason is null or reason in (
      'group_too_small', 'interval_too_wide',
      'no_positives', 'no_negatives'))
);
```

Five rows per analysis: application-enforced and test-asserted, since a `check` cannot count rows and a trigger would fire on every batch insert.

`threshold` is `jsonb` because its shape varies per check, and echoed verbatim so the UI never hardcodes a limit (F3-AC3).

`reason` is a closed vocabulary for translation and counting. The `check` makes "inconclusive without a reason" and "decided with a reason" impossible.

### 0006_analysis_groups.sql

```sql
create table analysis_groups (
  analysis_id    uuid not null references analyses(id) on delete cascade,
  scope          text not null,
  group_label    text not null,
  n              integer not null check (n >= 0),
  positives      integer not null check (positives >= 0),
  selection_rate double precision not null
                 check (selection_rate >= 0 and selection_rate <= 1),
  rate_ci_low    double precision,
  rate_ci_high   double precision,
  tpr            double precision check (tpr is null or tpr between 0 and 1),
  fpr            double precision check (fpr is null or fpr between 0 and 1),
  accuracy       double precision check (accuracy is null or accuracy between 0 and 1),

  primary key (analysis_id, scope, group_label),

  constraint analysis_groups_scope check (scope in ('historical', 'model')),
  constraint analysis_groups_positives check (positives <= n),
  constraint analysis_groups_interval
    check (rate_ci_low is null or rate_ci_high is null
           or rate_ci_low <= rate_ci_high)
);
```

One table for both scopes keeps the chart and technical per-group table on the same rows.

`tpr` is null when a group lacks negatives or positives. That yields the `no_positives` / `no_negatives` reason instead of a fabricated zero, and under §8.5 decides the verdict.

### 0007_analysis_narratives.sql

```sql
create table analysis_narratives (
  analysis_id uuid primary key references analyses(id) on delete cascade,
  kind        text not null,
  body        text not null,
  provider    text,
  model_name  text,
  created_at  timestamptz not null default now(),

  constraint analysis_narratives_kind check (kind in ('template', 'ai')),
  constraint analysis_narratives_provider
    check ((kind = 'ai') = (provider is not null))
);
```

A separate table because `analyses` is immutable (§3.2) and the narrative arrives after metrics (TRD §6.1 stage 7), avoiding a column-level trigger exception.

`kind = 'template'` is a first-class result, not a failure state (PRD C5). `provider` names the model, or nothing when none wrote prose.

## 7. Repairs, chat and sharing

### 0008_analysis_repairs.sql

```sql
create table analysis_repairs (
  analysis_id         uuid not null references analyses(id) on delete cascade,
  strategy            text not null,
  changed_rows        integer,
  changed_columns     jsonb   not null default '[]'::jsonb,
  dropped_columns     jsonb   not null default '[]'::jsonb,
  parity_after        double precision,
  amplification_after double precision,
  tpr_gap_after       double precision,
  accuracy_after      double precision,
  verdict_after       text,
  recommended         boolean not null default false,
  summary             text not null,
  created_at          timestamptz not null default now(),

  primary key (analysis_id, strategy),

  constraint analysis_repairs_strategy
    check (strategy in ('reweigh', 'resample', 'drop_proxies')),
  constraint analysis_repairs_verdict_after
    check (verdict_after is null
           or verdict_after in ('fail', 'warn', 'inconclusive', 'pass'))
);

create index analysis_repairs_recommended_idx on analysis_repairs (analysis_id)
  where recommended;
```

`summary` is server-authored prose for the comparison table. `recommended` is a boolean (F6-AC4 allows at most one, usually none), with a partial index.

Refresh is `DELETE` + `INSERT` because the §3.2 trigger blocks updates:

```sql
-- one transaction
delete from analysis_repairs where analysis_id = %(analysis_id)s;
insert into analysis_repairs (...) values (...), (...), (...);
```

Re-running replaces all three rows, so no stale recommendation survives. Partial refresh is impossible without a disagreeing comparison. The same transaction replaces the parent's three child `analyses` rows. A set would grow storage per click and leave old children reachable by id. Anonymous samples have no parent row, so their comparison stays in memory.

### 0009_chat_messages.sql

```sql
create table chat_messages (
  id          bigint generated always as identity primary key,
  analysis_id uuid not null references analyses(id) on delete cascade,
  role        text not null,
  body        text not null,
  citations   jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),

  constraint chat_messages_role check (role in ('user', 'assistant'))
);

create index chat_messages_analysis_idx
  on chat_messages (analysis_id, created_at);
```

`citations` holds the metric keys an answer drew on, so a reviewer can check it came from the stored payload rather than the model (F10). An empty array signals no citation.

Chat messages are not immutable: a transcript is conversation, not a stored result. Only owner turns are stored. A viewer's question is answered and discarded.

### 0010_shares.sql

```sql
create table shares (
  token_hash     text primary key,
  analysis_id    uuid not null references analyses(id) on delete cascade,
  created_at     timestamptz not null default now(),
  last_viewed_at timestamptz,
  view_count     integer not null default 0 check (view_count >= 0)
);

create index shares_analysis_idx on shares (analysis_id);
```

Revocation is `DELETE`, hence no `revoked` or expiry column. A revoked link and an invented link look identical (App Flow §4.3).

`view_count` uses the rate limiter's `UPDATE ... RETURNING` pattern, so a double load cannot lose an update.

## 8. Abuse and cost control

### 0011_rate_limits.sql

```sql
create table rate_limits (
  bucket       text not null,
  identifier   text not null,
  window_start timestamptz not null,
  count        integer not null default 0 check (count >= 0),

  primary key (bucket, identifier, window_start)
);

create index rate_limits_window_idx on rate_limits (window_start);
```

The counter statement, verbatim:

```sql
insert into rate_limits (bucket, identifier, window_start, count)
values (%(bucket)s, %(identifier)s, date_trunc('hour', now()), 1)
on conflict (bucket, identifier, window_start)
do update set count = rate_limits.count + 1
returning count;
```

- `identifier` is `sha256(pepper || ip)` for anonymous buckets, user id for authenticated ones. Raw IPs are never stored, so no visitor log.
- Pseudonymisation, not anonymisation: pepper plus table could brute-force a small IPv4 space. The table alone is useless, and the pepper sits with other secrets.
- The primary key is the whole lookup: one probe, one atomic increment, no race, no prior `select`.
- `rate_limits_window_idx` sweeps windows older than a day.

### 0012_llm_cache.sql

```sql
create table llm_cache (
  key_hash       text primary key,
  analysis_id    uuid references analyses(id) on delete cascade,
  kind           text not null,
  prompt_version text not null,
  response       jsonb not null,
  created_at     timestamptz not null default now(),

  constraint llm_cache_kind check (kind in ('narrative', 'chat'))
);

create index llm_cache_analysis_idx on llm_cache (analysis_id)
  where analysis_id is not null;
```

`analysis_id` is nullable so only chat answers tied to an analysis are cached, and no cache row outlives the report it quotes. The cascade enforces that.

`prompt_version` in the key misses old entries after a prompt edit, no flush (TRD §10.2). Stored narratives are not rewritten.

## 9. Views and immutability

### 0013_top_level_analyses.sql

```sql
create view top_level_analyses
with (security_invoker = true) as
select id, user_id, dataset_name, is_sample, row_count, column_count,
       verdict, deciding_checks, engine_version, duration_ms, created_at
from analyses
where parent_id is null;
```

S4 nests repair children under their parent, so every history read needs `parent_id is null`. A filter in a query file gets deleted in a refactor, and a repair silently appears as an unrelated upload. The view makes it structural.

Explicit columns stop new `analyses` columns from widening what history exposes.

`security_invoker = true` (Postgres 15+) runs the view with caller privileges, so a future read-only role cannot escalate through it. One role today.

The view is not a security boundary: queries still filter by `user_id`.

### 0014_immutability.sql

```sql
create or replace function reject_metric_update() returns trigger
language plpgsql as $$
begin
  raise exception
    'fairlens: % is immutable; delete the analysis and run it again', tg_table_name
    using errcode = 'restrict_violation';
end;
$$;

create trigger analyses_immutable
  before update on analyses
  for each row execute function reject_metric_update();

create trigger analysis_checks_immutable
  before update on analysis_checks
  for each row execute function reject_metric_update();

create trigger analysis_groups_immutable
  before update on analysis_groups
  for each row execute function reject_metric_update();

create trigger analysis_repairs_immutable
  before update on analysis_repairs
  for each row execute function reject_metric_update();
```

`before update` only. `before delete` would block the `ON DELETE CASCADE` account deletion needs (F9-AC1).

The message names no row id. The draft read `old.id`, absent from `analysis_checks` and `analysis_groups`, raising `record "old" has no field "id"` on the first update.

A wrong number cannot be patched: delete and re-run, which also keeps the engine version honest. Renames or tags get their own table, not a column on `analyses`.

## 10. Cascade and deletion

|Deletion|Cascades to|
|---|---|
|`users` row deleted|`sessions`, `auth_tokens`, `analyses`|
|`analyses` row deleted|`analysis_checks`, `analysis_groups`, `analysis_narratives`, `analysis_repairs`, `chat_messages`, `shares`, `llm_cache`, and child analyses through `parent_id`|
|`shares` row deleted|nothing, the link simply stops resolving|

The deletion test (F9-AC1) runs in CI against real Postgres:

```sql
-- Before: one account with one analysis, a share, three chat messages,
-- a narrative and three repairs.
delete from users where id = %(user_id)s;

-- After: every count must be zero.
select
  (select count(*) from sessions            where user_id      = %(user_id)s) as sessions,
  (select count(*) from auth_tokens         where user_id      = %(user_id)s) as tokens,
  (select count(*) from analyses            where user_id      = %(user_id)s) as analyses,
  (select count(*) from analysis_checks     where analysis_id  = %(analysis_id)s) as checks,
  (select count(*) from analysis_groups     where analysis_id  = %(analysis_id)s) as groups,
  (select count(*) from analysis_narratives where analysis_id  = %(analysis_id)s) as narratives,
  (select count(*) from analysis_repairs    where analysis_id  = %(analysis_id)s) as repairs,
  (select count(*) from chat_messages       where analysis_id  = %(analysis_id)s) as chats,
  (select count(*) from shares              where analysis_id  = %(analysis_id)s) as shares,
  (select count(*) from llm_cache           where analysis_id  = %(analysis_id)s) as cache;
```

Ten zeros, asserted individually, because one total would hide a missed table. The fixture includes a repair child analysis, since `parent_id` cascade can deadlock or recurse if the trigger becomes `before delete`. The test captures the child id before deletion and runs the same five `analysis_id` counts against it.

`rate_limits` is left out: no user data, and counters expire on their own.

## 11. `AnalysisResult`, the payload both views read

One object, returned by the final stream frame, `GET /v1/analyses/{id}`, and `GET /v1/shared/{token}`. Both views read it, so F4-AC2 and F5-AC2 hold by construction.

```jsonc
{
  "id": "3f2b…",
  "created_at": "2026-10-27T09:14:22Z",
  "engine_version": "2.0.0",
  "duration_ms": 8421,
  "seed": 3184221531,

  "dataset": {
    "name": "loans.csv",
    "sha256": "9c1f…",
    "rows": 900,
    "columns": 8,
    "column_names": ["applicant_id", "…"],
    "is_sample": false,
    "sheet": null,
    "sample": null
  },

  "confirmation": {
    "outcome":  { "column": "approved", "positive_value": "yes", "positive_count": 612 },
    "groups":   { "column": "gender",
                  "values": [ { "label": "female", "n": 318 },
                              { "label": "male",   "n": 582 } ] },
    "age_banding": { "applied": true,
                     "bands": [ { "band": "18-29", "n": 96, "positives": 41 } ] },
    "factor_columns": 6
  },

  "verdict": "fail",
  "deciding_checks": ["C1"],

  "lead": {
    "state": "fail",
    "headline": "This data would teach a model to treat people unequally.",
    "consequence": "One or more of the five checks failed. Training on this data as it is would reproduce the disparity the data already contains."
  },

  "checks": [
    {
      "code": "C1",
      "name": "Historical disparity",
      "core": true,
      "state": "fail",
      "value": 0.66,
      "interval": [0.58, 0.74],
      "threshold": { "pass_at": 0.90, "warn_at": 0.80, "direction": "above" },
      "method": "Ratio of the lower group's selection rate to the higher, 95% bootstrap interval.",
      "sentence": "The decisions already in your data do not treat these groups equally.",
      "reason": null
    }
  ],

  "groups": {
    "historical": [
      { "label": "male",   "n": 582, "positives": 361, "selection_rate": 0.62,
        "interval": [0.58, 0.66], "tpr": 0.71, "fpr": 0.18, "accuracy": null },
      { "label": "female", "n": 318, "positives": 130, "selection_rate": 0.41,
        "interval": [0.36, 0.46], "tpr": 0.55, "fpr": 0.21, "accuracy": null }
    ],
    "model": [
      { "label": "male",   "n": 582, "positives": 375, "selection_rate": 0.64,
        "interval": [0.60, 0.68], "tpr": 0.74, "fpr": 0.20, "accuracy": 0.79 },
      { "label": "female", "n": 318, "positives": 95,  "selection_rate": 0.30,
        "interval": [0.25, 0.35], "tpr": 0.49, "fpr": 0.19, "accuracy": 0.76 }
    ]
  },

  "affected": [
    { "group": "female",
      "sentence": "For women: 41% approved, for men: 62%, a 21-point gap (95% CI 14-28)." }
  ],

  "amplification": {
    "sentence": "The model makes the gap wider.",
    "detail": "Your data already approves men at 62% and women at 41%, a 21-point gap. A model trained on it widens that gap to 34 points. It learned the pattern and pushed harder than the data did.",
    "historical_gap": 0.21,
    "model_gap": 0.34,
    "difference": 0.13
  },

  "model_card": {
    "algorithm": "logistic_regression",
    "hyperparameters": { "max_iter": 1000, "solver": "lbfgs", "class_weight": null },
    "folds": 5,
    "oof_accuracy": 0.78,
    "oof_precision": 0.74,
    "oof_recall": 0.71,
    "positive_label": "yes",
    "sensitive_as_feature": true,
    "engine_version": "2.0.0"
  },

  "encoding": {
    "categorical": [ { "column": "region", "mapping": { "north": 0, "south": 1 } } ],
    "numeric":     [ { "column": "income", "imputed_median": 41250 } ],
    "dropped":     [ { "column": "applicant_id", "reason": "identifier" } ],
    "grouped_rare": [ { "column": "job_title", "kept": 30 } ]
  },

  "influence": {
    "available": true,
    "reason": null,
    "method": "mean absolute SHAP",
    "rows": 500,
    "features": [ { "feature": "interview_score", "value": 0.4123 } ]
  },

  "stress": {
    "method": "Bootstrap from the analysed rows. Each resample re-applies thresholds and group-size rules. Interval-width rules are not re-estimated inside each resample.",
    "guardrail": "A stress check describes how stable the verdict is. It is not guidance for editing records.",
    "assumption": "Add-only: records with the positive outcome are added to lower-rate groups; remaining groups are unchanged.",
    "stability": {
      "resamples": 1000,
      "same_verdict": 1000,
      "same_verdict_rate": 1.0,
      "counts": { "fail": 1000, "warn": 0, "inconclusive": 0, "pass": 0 },
      "sentence": "100% of resamples give the same verdict: Fail."
    },
    "margins": [
      { "code": "C1", "name": "Historical disparity", "value": 0.66, "state": "fail",
        "next_state": "warn", "distance": 0.14, "threshold": 0.8, "kind": "metric",
        "sentence": "Check C1 (Historical disparity) is 0.140 from the Warn line." }
    ],
    "closest_check": {
      "code": "C1", "name": "Historical disparity", "value": 0.66, "state": "fail",
      "next_state": "warn", "distance": 0.14, "threshold": 0.8, "kind": "metric",
      "sentence": "The closest line is C1 (Historical disparity): 0.140 from Warn."
    },
    "flip_distance": {
      "C1": {
        "state": "fail", "positive_value": "yes",
        "targets": [
          { "state": "warn", "threshold": 0.8, "add_positive_rows": 46,
            "by_group": [ { "group": "female", "add_positive_rows": 46,
                            "selection_rate": 0.41, "target_rate": 0.5 } ] }
        ],
        "sentence": "At least 46 more records with the positive outcome \"yes\" (female +46) would move C1 to Warn."
      },
      "C5": {
        "state": "warn", "target_state": "pass", "min_group_rows": 100,
        "add_rows": 0, "by_group": [ { "group": "female", "have": 318, "need_rows": 0 } ],
        "interval_half_width": 0.064, "interval_ok": false,
        "sentence": "Every group already has at least 100 rows. C5 needs the interval half-width to narrow to 0.05, which takes more rows."
      }
    }
  },

  "definition_sensitivity": {
    "status": "tested",
    "reason": null,
    "note": "Alternative definitions are hypothetical re-analyses of your data under the same seed and thresholds. They do not change your primary verdict.",
    "callout": null,
    "tested": 1,
    "holds": true,
    "changed_verdicts": 0,
    "changed_states": 1,
    "sentence": "The verdict holds under all 1 alternative definition tested, though at least one check state changed.",
    "variants": [
      { "kind": "wider_age_bands", "label": "20-year age bands",
        "description": "Group age_years into 20-year bands instead of 10-year bands.",
        "definition": { "age_band_width": 20 },
        "verdict": "fail", "same_verdict": true,
        "states": { "C1": "fail", "C2": "fail", "C3": "warn", "C4": "fail", "C5": "inconclusive" },
        "changed_checks": [ { "code": "C5", "from": "warn", "to": "inconclusive" } ],
        "sentence": "20-year age bands: Fail, the same as the primary verdict. Changed checks: C5 Warn -> Inconclusive." }
    ]
  },

  "proxies": [
    { "column": "postcode",   "measure": "cramers_v",        "value": 0.41 },
    { "column": "job_title",  "measure": "cramers_v",        "value": 0.33 }
  ],

  "sampling": null,

  "thresholds": {
    "parity": { "pass_at": 0.90, "warn_at": 0.80 },
    "amplification": { "warn_at": 0.05, "fail_at": 0.15 },
    "equal_opportunity": { "pass_at": 0.05, "fail_at": 0.15 },
    "bootstrap": { "resamples": 1000, "confidence": 0.95, "max_half_width": 0.10 },
    "min_group_rows": 30
  },

  "narrative": {
    "kind": "template",
    "body": "…",
    "provider": null
  },

  "privacy_line": "We processed your file in memory and did not keep it. …",
  "disclaimer": "These limits are our defaults, based on the common 80% rule. …"
}
```

### Rules attached to this contract

|Rule|Why|
|---|---|
|Server authors every sentence with a number: `lead.headline`, `lead.consequence`, `checks[].sentence`, `affected[].sentence`, `amplification.sentence`, `amplification.detail`, `narrative.body`, `analysis_repairs.summary`|F4-AC6: client renders verbatim, never composes around figures. Copy in `backend/app/core/report_text.py`|
|`checks[]` has five entries, `C1`-`C5` order|An omitted check hides Inconclusive|
|`deciding_checks` equals codes whose `state` matches the verdict, `[]` on Pass|Stored, not recomputed. History and lead read the same list|
|`affected` lists every historical group except the best-off, with gap and paired-bootstrap interval, `[]` on Pass|No victims when no check failed. One group's rate interval is the wrong statistic|
|`lead.headline` follows `verdict`, never failing-check count|One verdict, one sentence. One failing check does not soften copy|
|`groups.historical` and `groups.model` share labels and order|Chart aligns by index, so a mismatch mis-pairs bars|
|`interval` is `null` or a two-element ascending array|Whisker only when present|
|`thresholds` echoed in full|F3-AC3: UI never hardcodes a limit|
|`sampling` is `null` or a row-cap object|F1-AC7: recorded on report and JSON|
|`influence` is `{ "available": false, "reason": "unavailable" }` when SHAP fails, nothing else changes|F3-AC5: broken explainer costs one section, not the verdict|
|`stress`: `stability.counts` sums to `resamples`, `margins` covers every check with a finite value and numeric margin (C5 `group_too_small` omitted), `closest_check` is the smallest `kind: "metric"` margin, `flip_distance.C1` / `.C5` carry exact add-only row counts|F13: no row counts for C2, C3 or C4. Row distances stay out of `closest_check` so units cannot mix|
|`definition_sensitivity`: `status: "tested"` with at most two variants, `"no_variants"` when outcome binary and no age banding, or `"skipped"` with `reason` `file_too_large` / `unavailable`. `holds` true only if every tested variant keeps the primary verdict. `callout` non-null only when a verdict changes|F13: tested deterministically under parent seed. Skip by row count, never wall-clock. Sentences from `report_text.py`|
|Repairs set `stress` and `definition_sensitivity` to `null`. Pre-F13 payloads omit both, and readers treat them optional|No DDL migration, `analyses.result` stores the payload unchanged|
|`narrative` is never `null`|No `analysis_narratives` row returns template `kind: "template"`. F4-AC4 is structural, not a database promise|
|No field holds a cell value|§3.1|
|JSON export is this object, serialised|F5-AC4: no client recomputation. S8: built from tables on every read|

Server-authored copy makes a sentence change a backend deploy, fitting a product that claims no number is invented client-side. `report_text.py` and `UI_UX.md` §7 must stay in step. A test asserts every check sentence and the four lead headlines match the spec verbatim.

## 12. Streaming frames

`Content-Type: application/x-ndjson`, one JSON object per line (TRD §7).

```jsonc
{"event":"stage","stage":"parsing","index":1,"total":6,"label":"Reading your file…"}

{"event":"stage","stage":"training","index":3,"total":6,"label":"Training a model on your data…"}

{"event":"stage","stage":"training","index":3,"total":6,
 "label":"Training fold 3 of 5…","fold":3,"folds":5}

{"event":"ping"}

{"event":"result","payload":{ /* AnalysisResult */ }}

{"event":"error","problem":{ /* RFC 9457, identical to a JSON error body */ }}
```

|Field|Rule|
|---|---|
|`stage`|One of `parsing`, `cleaning`, `training`, `measuring`, `influence`, `saving`|
|`index` / `total`|Pipeline position, 1-based. `total` always 6|
|`label`|Exact display string from the server, so copy has one home (§11). Client never maps stage codes to words|
|`fold` / `folds`|Only on fold frames, the App Flow A3 variant|
|`ping`|Every 5 seconds during a slow stage. No payload, no display|
|`result` / `error`|Exactly one, terminal, nothing after|

Fold frames carry both stage `label` and fold `label`, so a client ignoring `fold` still renders a coherent line. The fold variant ships without a coordinated frontend release.

## 13. Query catalogue

Queries are named files under `backend/app/db/queries/`, loaded at import, parameterised with `%(name)s`. None are assembled from user input. Column names reaching SQL come from the parsed header allow-list (TRD §4).

|File|Purpose|Used by|
|---|---|---|
|`users_insert.sql`|Create account|`/auth/signup`|
|`users_by_email.sql`|Login, reset lookup|`/auth/login`, `/auth/reset/request`|
|`users_by_google_sub.sql`|OAuth callback|`/auth/google/callback`|
|`users_set_password.sql`|Reset completion, bumps `password_changed_at`|`/auth/reset/confirm`|
|`sessions_insert.sql`|New login session|`/auth/login`|
|`sessions_by_hash.sql`|Every authenticated request|middleware|
|`sessions_delete.sql` / `sessions_delete_all_for_user.sql`|Logout, sign out everywhere|`/auth/logout`, password change|
|`sessions_delete_expired.sql`|Sweep|container start, login|
|`auth_tokens_insert.sql` / `auth_tokens_consume.sql`|Reset flow|`/auth/reset/*`|
|`analyses_insert.sql`|Analysis row incl. exact `AnalysisResult`|stream `saving`. `Repository.create_analysis` writes checks and groups in same transaction|
|`narrative_insert.sql` / `narrative_by_analysis.sql`|Narrative after metrics|stream `saving` (child write), report read|
|`analyses_by_id.sql` / `analyses_for_user.sql`|Report and history|`GET /analyses/{id}`, `/history`|
|`analyses_delete.sql`|Owner deletion|`DELETE /analyses/{id}`|
|`analyses_by_share_token.sql`|Share read path|`/shared/{token}`|
|`repairs_delete.sql` / `repairs_insert.sql` / `repairs_by_analysis.sql`|Three-strategy comparison: read for report, replaced as a set on re-run|`GET /analyses/{id}`, `/analyses/{id}/repairs`|
|`chat_insert.sql` / `chat_by_analysis.sql`|Chat|`/analyses/{id}/chat`|
|`shares_insert.sql` / `shares_by_hash.sql` / `shares_delete.sql` / `shares_touch.sql`|Share lifecycle|`/analyses/{id}/shares`, `/shared/{token}`|
|`rate_limit_hit.sql`|UPSERT counter|every limited endpoint|
|`rate_limits_sweep.sql`|Old windows|container start, login|
|`llm_cache_get.sql` / `llm_cache_put.sql`|Narrative and chat cache|`/analyses/{id}`, `/chat`|
|`account_export_counts.sql`|Delete-dialog counts|`/account`|

Three files carry a rule a refactor can break:

- `analyses_for_user.sql` reads `top_level_analyses`, never `analyses`, keeping repair children nested (S4).
- `analyses_insert.sql` alone writes `deciding_checks`, from `verdict.py`'s return, not a second SQL computation.
- `repairs_delete.sql` and `repairs_insert.sql` share one transaction. No upsert, since the table is immutable (§7).

The delete dialog gets its counts in one round trip from `account_export_counts.sql`, so its categories match what gets deleted.

## 14. Index rationale

Only indexes that exist for a named query. An unused index is a write cost with no reader.

|Index|Serves|Why not covered by something else|
|---|---|---|
|`users_email_lower_uniq`|Login, signup duplicate check, reset lookup|Unique constraint is the index. Case-sensitive uniqueness would allow `A@b.com` and `a@b.com`|
|`users_google_sub_uniq` (partial)|OAuth callback|Mostly null, uniqueness only where present|
|`sessions_user_idx`|Sign out everywhere|PK is token, not user|
|`sessions_expiry_idx`|Sweep|PK sweep would scan|
|`analyses_user_created_idx`|History newest first, owner deletion|Composite for user filter plus date order. `top_level_analyses` filters `parent_id is null` over this scan, cheaper than a second index on the same prefix|
|`analyses_parent_idx` (partial)|Repair children, parent cascade|Only repairs have a parent|
|`analysis_repairs_recommended_idx` (partial)|"Which strategy was recommended"|At most one row per analysis, so tiny|
|`chat_messages_analysis_idx`|Loading a transcript|Ordered composite supplies the sort|
|`shares_analysis_idx`|Listing report links|PK is token, not analysis|
|`rate_limits_window_idx`|Sweeping old windows|PK starts with `bucket`, unusable for a time range|
|`llm_cache_analysis_idx` (partial)|Cascade and inspection|Cache rows without analysis are legal|

No index on `deciding_checks`: it is read with the row history, never filtered on.

## 15. What must never be stored

|Never stored|Where it would have leaked in|
|---|---|
|A cell value, a row, a column's distinct values|Nowhere. Review and the §3.1 shape test|
|The uploaded file, including base64|Nowhere. Parsing returns aggregates and drops the frame|
|A repaired dataset|Nowhere. Regenerated per download from re-uploaded file (App Flow A6)|
|A raw IP address|Peppered hash in `rate_limits.identifier`|
|A password, session token, reset token or share token|Only SHA-256 digests reach the database|
|A reset or share token in a log line|Redaction filter and test (F8-AC4)|
|An OAuth access or refresh token|Nothing stored after callback. No offline access requested|
|A prompt containing column names|Built at request time, never persisted|

## 16. Traceability

|Schema decision|Serves|
|---|---|
|Immutability triggers on `analyses`, `analysis_checks`, `analysis_groups`, `analysis_repairs`|PRD F3 "a result is immutable once stored", S3 traceability|
|`parent_id` + `repair_strategy` on `analyses`|F6 "a child analysis linked to it"|
|`top_level_analyses` view|F6 nesting, S4. History filter cannot drop|
|`analysis_repairs` table|F9 "the chosen repair and its comparison", F6-AC4|
|`source_sha256`|App Flow A6 fingerprint check|
|`analysis_narratives.kind`|F4-AC4 template labelling|
|`chat_messages.citations`|F10 "cites only stored numbers"|
|`shares` with no revoked/expiry column|F7 deletion revocation, F7-AC2|
|`rate_limits.identifier` hashed|PRD §10 privacy table|
|`analysis_checks.reason` closed vocabulary|PRD §8.4 fixed reasons|
|`thresholds` jsonb on `analyses`|F3-AC3, §8.6 "one place"|
|`sampling` jsonb|F1-AC7|
|Server-authored sentence fields|F4-AC6|
|`deciding_checks` array + constraints|PRD §8.5 precedence, F4-AC1. Ties named, not picked|
|`deciding_checks` consistency test|§3.3. Cache cannot drift from check rows|
|Cascade rules + ten-zero test|F9-AC1|
|No row data anywhere|C3, F6-AC6, F7-AC3, PRD §10|
|`columns` names and types only|F5 technical view, fingerprint check, privacy claim|
