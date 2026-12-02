# Project Map — Modules

Demo preparation: `backend/app/db/demo.py` runs only when explicitly selected in
development/demo with local SQLite. It reuses auth registration and graded lesson
submission services, stores credentials in ignored `backend/data/`, and is invoked
by `npm run demo:prepare`. The normal startup remains `npm run dev`.
`scripts/demo.mjs` is the presentation wrapper: it calls preparation, starts
the existing dev server when needed, then checks HTTP health and demo accounts.
The executable root `start.sh` is the single-command entry point for this flow.

> Status: M2/M3 implemented. Durable design: `docs/backend.md`, `docs/frontend.md`.
> Update when a module is created, renamed or gains a dependency.
> Legend: 🟢 implemented · 🟡 partial · 🔴 documented only.

## Backend (FastAPI / Python)

Feature modules live under `app/modules/<name>/`. A module exposes a service;
other modules import that service, not its internals.

| Module            | Status | Owns                                                                                                      | Depends on                    |
| ----------------- | ------ | --------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `health`          | 🟢     | `/health` status + database check                                                                         | db                            |
| `auth`            | 🟢     | register/login/refresh/logout, credentials, sessions, tokens                                              | db, users                     |
| `users`           | 🟢     | `GET /users/me` profile read                                                                              | db, auth                      |
| `progress`        | 🟢     | `GET /progress/me` aggregate progress                                                                     | db, auth                      |
| `catalog`         | 🟢     | read-only courses & lessons (`GET /courses`, `/courses/{slug}`, `/lessons/{slug}` incl. public exercises) | db, exercises (public schema) |
| `content`         | 🔴     | grammar/reading/listening materials                                                                       | catalog                       |
| `exercises`       | 🟢     | exercises, submissions, grading; lesson start/submit/progress                                             | db, progress                  |
| `vocabulary`      | 🟢     | personal words, due queue, review history, learned-word count                                             | db, auth, gamification        |
| `gamification`    | 🟢     | daily activity, derived streaks, deterministic achievements                                               | db, config                    |
| `challenges`      | 🔴     | challenge definitions, participation                                                                      | progress, gamification        |
| `recommendations` | 🟢     | deterministic analytics in ai/context.py                                                                  | db, progress, vocabulary      |
| `ai`              | 🟢     | provider, tutor/history, explanation, practice, recommendations, SSE, billing.py cost/budget math                                    | db, auth, core limits         |
| `notifications`   | 🔴     | in-app notification feed                                                                                  | users                         |
| `subscriptions`   | 🔴     | plans, billing state                                                                                      | users                         |
| `analytics`       | 🔴     | event recording                                                                                           | —                             |

### Infrastructure

| Component             | Status | Purpose                                                           |
| --------------------- | ------ | ----------------------------------------------------------------- |
| `app/core/config.py`  | 🟢     | pydantic-settings configuration (+ auth settings)                 |
| `app/core/errors.py`  | 🟢     | `ApiError` + exception handlers → standard envelope               |
| `app/core/schemas.py` | 🟢     | `CamelModel` base                                                 |
| `app/db/models.py`    | 🟢     | SQLAlchemy models (`User`, `Profile`, `RefreshToken`, `Progress`) |
| `app/db/session.py`   | 🟢     | async engine + `get_db` dependency                                |
| `app/api/deps.py`     | 🟢     | `get_current_user` (Bearer access JWT)                            |
| `app/api/router.py`   | 🟢     | aggregate `/api/v1` router                                        |
| `app/main.py`         | 🟢     | app factory + `StaticFiles` mount serving `frontend/`             |
| `frontend/`           | 🟢     | static HTML/CSS/JS UI (no build step)                             |

### Current dependency direction (allowed)

```
health   ──► db
auth     ──► db, users.service
users    ──► db, auth.security
progress ──► db, auth (dependency)
catalog  ──► db, exercises.schemas
exercises ──► db, progress.service
db       ──► core/config
api      ──► core/config, auth.security
```

### Planned direction (do not create cycles)

```
catalog/content ──► db
exercises ──► catalog
progress  ──► gamification
recommendations ──► ai ──► AI layer
challenges ──► progress/gamification
```

## Frontend (static HTML / CSS / vanilla JavaScript)

Served by FastAPI from `frontend/`; no framework and no build step. HTTP goes
through `frontend/js/api.js`; protected pages use `requireSession()`.

| Area                                                     | Page                 | Status | Notes                                                                                                             |
| -------------------------------------------------------- | -------------------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| Landing                                                  | `/index.html`        | 🟢     | hero + live backend status                                                                                        |
| Login                                                    | `/login.html`        | 🟢     | real session                                                                                                      |
| Register                                                 | `/register.html`     | 🟢     | account creation                                                                                                  |
| Dashboard                                                | `/dashboard.html`    | 🟢     | protected; sidebar, catalog search, current course, profile, progress, streak and learned-word count from the API |
| Courses                                                  | `/courses.html`      | 🟢     | protected; catalog list (`GET /courses`)                                                                          |
| Course                                                   | `/course.html?slug=` | 🟢     | protected; course detail + lesson list                                                                            |
| Lesson                                                   | `/lesson.html?slug=` | 🟢     | protected; Theory/Practice/Test/Vocabulary, grading, progress and saved words                                     |
| Settings                                                 | `/settings.html`     | 🟢     | protected; profile/email editing, language preference, password change, logout                                    |
| Lesson player (quiz)                                     | —                    | 🟢     | exercises, submission and grading via the exercises API                                                           |
| Words | `/vocabulary.html`, `/course-words.html` | 🟢 | personal words/practice and published course vocabulary |
| Progress | `/progress.html` | 🟢 | real progress analytics and streaks |
| Challenges / AI Tutor | — | 🔴 |                                                                                                                   |

## AI layer

Implemented inside `app/modules/ai/`: provider protocol, async OpenRouter adapter,
prompts/context, validation, quotas and persistence. Tests inject mocks; production
never silently substitutes a mock. See `plans/ai-plan.md`.

`frontend/css/star4life.css` adapts the `CSS.star4life/CSS/` visual reference for the static pages; FastAPI serves it at `/css/star4life.css` alongside `/api/v1`.

## Backend extension status — 2026-10-18 (supersedes planned rows above)

| Module          | Status                       | Owns / dependencies                                                                                   |
| --------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| vocabulary      | implemented                  | words, due queue, review history; db/auth/gamification                                                |
| gamification    | implemented                  | activity days, streak analytics, deterministic achievements; db/config                                |
| users           | extended                     | own profile PATCH, CEFR level/language; db/auth                                                       |
| password_reset  | implemented                  | reset request/confirm, SMTP; db/auth security/core limits                                             |
| ai              | implemented                  | OpenRouter transport, tutor/history, explanation, practice, recommendations, SSE; db/auth/core limits |
| recommendations | implemented in ai/context.py | deterministic learning analytics, no provider required                                                |

`core/body_limit.py` bounds API bodies; `core/limits.py` stores persistent windows
and serializes global AI reservations. `httpx` is now a runtime dependency.
`exercises/service.py` calls gamification within the learning transaction. AI
receives read-only analytics and never invokes learning mutation services.
`ai/` is a documentation entry point, not a separate Python service/package.
Runtime PostgreSQL/live AI verification remains blocked in this environment.

## Lessons workspace (2026-10-22)

`frontend/js/workspace.js` owns the shared Dashboard/Lessons sidebar, mobile
drawer, catalog search and profile menu. `frontend/js/lesson.js` owns only the
lesson tabs, questions, submission UI and preview. Practice and Test share
the same automatic advance and retry order. `frontend/js/letter-tiles.js` renders
the letter bank and slots for configured text exercises. The lesson page calls the existing
`catalog`, `exercises` and `vocabulary` APIs through `frontend/js/api.js`.
`exercises` now returns the caller's latest answer in lesson progress, and
`vocabulary` can filter owned words by `lessonId`. Migration `20261114_1200` adds
optional letter-tile configuration to exercises.

## Windows local launcher (2026-11-11)

`START-WINDOWS.cmd` runs the existing setup and dev scripts from its own folder.
The backend dependency `tzdata` supplies IANA time zones on Windows. The setup
instructions are in `docs/01-getting-started/windows.md`; developer integration notes are in
`docs/learning-handoff.md`.

## SQLite database preparation

`app/db/prepare.py` checks SQLite write access, upgrades through Alembic, validates
tables/columns and seeds an empty catalog before `scripts/dev.mjs` or the
production launcher `backend/run.py` starts the server. `core/config.py` resolves env
files and SQLite paths independently of cwd; `db/session.py` creates the data
directory and configures every SQLite connection. Preparation runs once in the
launcher, outside ASGI workers; errors stop startup. PostgreSQL requires explicit
migration commands; there is no fallback. Free Render storage is ephemeral.

## Backend stabilization — 2026-10-28

- `auth/security.password_work`: shared AnyIO four-worker budget for async Argon2 paths.
- `auth/router`: persistent peer-IP/email throttling via `core/limits` before hashing.
- `auth/service`: conditional refresh claims, rollback, locked issuance and shared
  `invalidate_password_sessions` used by `users` and `password_reset`.
- `gamification.lock_learner`: PostgreSQL row lock / SQLite no-op write lock;
  auth/password/learning transactions use the same identity lock order.
- `tests/test_stabilization.py`: isolated file-SQLite concurrency suite, optional
  isolated PostgreSQL schemas; no application database used.
- `scripts/backend-stabilization-smoke.py`: temporary SQLite dev-server/API/restart checks.

No new modules/tables or migration. Settings only clears auth state and redirects
after password change. Live PostgreSQL/OpenRouter/SMTP remain unverified here.


## Fleng AI widget — 2026-11-01

- `frontend/js/ai-assistant.js`: shared authenticated Dashboard/Lessons floating
  chat, history selection/reload, composer, visibility and request states.
- `frontend/js/ai-stream.js`: bounded UTF-8 SSE reader; no build/dependency.
- `frontend/css/ai-assistant.css`: dark compact responsive window/focus styling.
- Existing `modules/ai`: authenticated configuration status, validated lesson/
  exercise context and request-ID deduplication using existing AIUsage.
- `20261101_1200_ai_request_id.py`: nullable request UUID + per-user unique index.
- `scripts/test-ai-stream.mjs`: standalone Node tests of stream framing/failures.

- `scripts/test-ai-api.mjs`: auth-refresh/raw-stream and no-retry client regressions.


## Leaderboard and hosting preparation — 2026-11-04

- Existing `gamification` router/service/schemas now own the authenticated
  all-time ranking. Window functions rank Profile XP with a stable UUID tie-break;
  Progress supplies completed lessons and batched LearningActivity supplies streaks.
  No new table, migration, package or service.
- `frontend/leaderboard.html`, `js/leaderboard.js`, `css/leaderboard.css` use the
  existing workspace sidebar/header and API/session helpers. Dashboard and sidebar
  link to the screen. Top 100 and own global position come from `/leaderboard`.
- `backend/run.py` + root `Procfile`: production uvicorn process without reload,
  Settings-based port and explicit proxy trust. `health/ready`: DB readiness.
- `.env.production.example` and `docs/deployment.md`: single-service HTTPS release
  with explicit migrations, optional initial catalog and managed PostgreSQL.

## Course surfaces — 2026-11-04

- `frontend/courses.html` + `js/courses.js`: published course catalog with local
  title/description search + CEFR filter; real course progress from `/progress/me`.
- `frontend/course.html` + `js/course.js`: slug-based course hero and ordered
  published lesson list; individual statuses from `/lessons/{slug}/progress`.
- Both reuse `js/workspace.js`, `css/dashboard.css`, shared `js/catalog-ui.js`
  state/progress rendering and scoped `css/courses.css`. No new backend module.
- `scripts/test-courses.mjs`: DOM regression coverage; real HTTP coverage in
  `scripts/backend-stabilization-smoke.py`. Browser/Stitch QA remains pending.

## Global assistant and security — 2026-11-04

`workspace.setWorkspaceUser()` owns initialization on all six protected pages.
`ai-assistant.js` owns singleton UI, selected-conversation restoration and destruction;
`api.js` signals session termination/cross-tab logout and accepts stream abort signals.
Lessons registers only lesson/exercise context IDs. Backend AI request schemas reject
extra fields; existing reservations now also enforce assembled input-token bounds.
Evidence: `docs/ai-security-audit.md`, `backend/tests/test_ai_security.py`,
`scripts/test-ai-widget.mjs`, `scripts/audit-ai-secrets.py`.

## SQLite runtime diagnostics — 2026-11-04

`backend/app/db/diagnostics.py` provides allowlisted SQLite exception categories,
post-migration and production FastAPI connection snapshots, and an existing-file
inspection CLI (`python -m app.db.diagnostics`). It reports schema/configuration
metadata only; no SQL parameters, connection URL, private rows or raw exceptions.
Alembic preserves existing application loggers. Preparation additionally checks
foreign keys, now() and SQLite RETURNING support; schema/write checks remain.
See `docs/render-sqlite-registration-diagnostics.md` for the live Render procedure
and the distinction between local success and unconfirmed live causation.


## Vocabulary flashcards — 2026-11-10

Vocabulary now includes flashcards.py: curated CourseVocabularyItem reads, owned FlashcardSession snapshots and completed-set handoff helper. No grading/XP changes.


## A0–B2 curriculum — 2026-11-10

`core/levels.py` centralizes Fleng A0 + CEFR A1–C2. `db/curriculum.py` validates packaged `db/content/curriculum-a0-b2.json` and preflights explicit draft/reviewed imports into existing models. No provider calls or test engine. Migration 20261110_1400 extends Course CHECK.

## Curriculum verification — 2026-11-11

`services/curriculum_validation/` audits the existing draft JSON through importer
schemas and the real objective grader; it never opens a DB or imports/publishes.
Local licensed evidence adapters, provenance/issue reports, SHA-guarded separate
draft normalization and opt-in bounded existing OpenRouter transport are owned
here. Entry points: `scripts/validate_curriculum.py` and
`scripts/prepare_curriculum_sources.py`. No new endpoint/table/frontend dependency.
See `docs/curriculum-validator.md`, source licenses and generated quality report.

## Local curriculum visual preview — 2026-11-11

`app/preview.py` is a separate development-only app factory over private prepared
SQLite + marker, with loopback/Host guards and normal JWT authentication restricted
to one reviewer UUID. `scripts/preview_curriculum.py` exclusively prepares/starts
that database through existing migrations/seed/draft import. Catalog, lesson
resolution, progress reads and course-word selection accept an internal
`include_drafts=False` keyword; only preview wrappers opt in. Standard routes and
publication flags remain unchanged; grading/XP services are reused.
`review_curriculum_browser.py` provides optional real Firefox BiDi screenshots.
See `docs/curriculum-visual-review.md` and `reports/curriculum-preview/`.
## Cross-platform backend commands

`scripts/backend.mjs` runs Python modules from `backend/` using the existing
virtualenv. npm database, demo and quality commands use it on all platforms.
It forwards arguments and exit codes and supports paths containing spaces.

## Desktop application and integration — 2026-11-14 (retired 2026-11-16)

Desktop launch and PWA installation were removed. Fleng runs in a browser;
legacy worker/cache cleanup is kept for existing visitors. See `docs/website-release.md`.

## PWA — 2026-11-13 (retired 2026-11-16)

Desktop launch and PWA installation were removed. Fleng runs in a browser;
legacy worker/cache cleanup is kept for existing visitors. See `docs/website-release.md`.

## Persistence and CI verification — 2026-11-14

- `app.db.backup`: explicit read-only-source SQLite online backup, integrity checks,
  private new file and overwrite refusal; no startup hook.
- `tests/test_database_pipeline.py`: Alembic-based SQLite/isolated PostgreSQL checks,
  idempotent seeds/imports, learner/card preservation and FK integrity.
- `.github/workflows/database.yml`: mandatory SQLite/application and disposable
  PostgreSQL jobs with an always-running success aggregator; no production access.
- Root npm commands expose the existing isolated draft preview without publication.
- Production target: managed PostgreSQL after an approved/rehearsed data transfer;
  actual hosting settings and data migration remain external manual operations.

## Git integration ? 2026-11-14

Combined desktop/PWA and database persistence work, preserving both sets of
npm commands and ignore rules. Database commands use the cross-platform backend
runner; persistence test counts include the new present-perfect lesson. Backup
permission-bit checks apply on POSIX; Windows backup protection uses inherited ACLs.

## Infrastructure transfer and recovery (2026-11-14)

- `backend/app/db/transfer.py`: explicit snapshot backup → typed schema/FK checks → locked empty PostgreSQL target → transactional import → complete row reconciliation → dry-run rollback or explicit apply. No startup/API hook.
- `backend/tests/test_database_transfer.py`: disposable SQLite refusal/rollback tests and opt-in real asyncpg learner transfer.
- `backend/tests/test_postgres_recovery.py`: pg_dump/pg_restore on two newly created disposable databases, typed comparison and auth/card resume.
- `scripts/check-test-report.py`: mandatory PostgreSQL JUnit gate, rejects missing/skipped/failed evidence.
- `.github/workflows/database.yml`: existing workflow, now includes docs/contracts, actionlint, pinned Ubuntu and PostgreSQL transfer/recovery tests. `.github/main-ruleset.json`: owner-importable main policy, not applied.
- Live observations/runbooks: `docs/09-deployment/final-infrastructure-integration.md`, `docs/05-database/transfer-and-recovery.md`. Hosted settings and new PostgreSQL drills remain pending.

## Default local development curriculum — 2026-11-14

`app/development.py` owns the npm dev-only preparation/factory: back up existing SQLite → existing Alembic preparation → idempotent unpublished curriculum import → loopback-only authenticated draft routes. It reuses `preview_router` with ordinary learner authentication; the separate private reviewer still passes its explicit UUID. `scripts/dev.mjs` starts this factory on 127.0.0.1; production/normal factories remain published-only. Existing users, sessions, XP and lesson data stay in the configured local file.

## SQLite release catalog bootstrap — 2026-11-14

`app/db/prepare.py` now imports the packaged A0–B2 curriculum as unpublished rows
after migrations and legacy-catalog initialization. `run.py` reuses this path,
so a fresh configured SQLite database is populated without uploading private DB
files. Import preflight preserves IDs, rejects conflicting draft content and avoids
duplicates; existing user data and publication flags are not overwritten. Normal
public routes remain published-only. PostgreSQL startup remains explicit.

## Owner-authorized A0–B2 publication — 2026-11-14

SQLite preparation now publishes only the exact `OWNER_AUTHORIZED_CURRICULUM_SHA` release through `import_curriculum(owner_authorized_sha=...)`. It preserves ordinary draft imports and rejects mismatched/ambiguous publication approvals. All seven catalog courses/50 A0–B2 lessons/500 words become available through standard published-only APIs. Linguistic review is explicitly incomplete.

## Render Free account durability — 2026-11-14

`app/db/storage.py` rejects Render SQLite unless the configured file is beneath an actual /var/data mount. `db/session.py` checks before engine creation; `run.py` reports a safe actionable error. `db/prepare.py` initializes only an empty PostgreSQL schema under an advisory lock/transaction, then reuses the approved catalog loader; existing schemas must be at head and are never auto-upgraded/reset. Settings maps sslmode to asyncpg ssl and hides credentials in validation errors. New storage/PostgreSQL startup tests cover process replacement, schema preservation and rollback.

## Website-only release — 2026-11-16

`frontend/vocabulary.html` + vocabulary.js own personal word collection and four
existing-API review modes. The former Our Team page (`team.html`) was removed in the UX overhaul;
`css/motion.css` provides optional motion with reduced-motion support.
`app.main.WebsiteFiles` revalidates static responses; Netlify `_headers` matches it.
`version.json` and sidebar/footer expose the release. Desktop shell removed;
use `npm run dev` or `START-WINDOWS.cmd` (START-FLENG aliases removed 2026-12-02). See docs/website-release.md.


## AI budget concurrency verification — 2026-11-16

`backend/tests/test_ai_limits.py` holds the fake provider until all budget
competitors finish admission, checks settled charges plus open holds, and covers
chat/streaming with simultaneous/staggered arrivals and post-settlement retry.
Existing `test_ai_sqlite_audit.py` covers independent OS processes. Runtime
reservation/settlement code and dependencies are unchanged. Investigation and
verification: [AI budget concurrency](../docs/ai-budget-concurrency.md).

## Security/stability follow-up — 2026-11-16

- `frontend/login.html` / `js/login.js`: password-reset request through the existing
  rate-limited API; `reset-password.html` / `js/reset-password.js`: in-memory token,
  confirmation, success/retry/expired states using the existing auth styles.
- `frontend/js/layout.js`: public-header Logout reports failure and retains the
  current session until the server confirms revocation.
- `modules/ai/service.py`: persistent reservation precedes local provider capacity
  for every transport; portable CASE settlement, no limit/timeout increase.
- `scripts/test-auth-ui.mjs`: dependency-free DOM behavior regressions, included in
  `npm run frontend:test`. Backend admission and settlement regressions live in
  `tests/test_ai_limits.py`.

Verification and pending contract boundaries are recorded in
`docs/security-stability-fixes-2026-11-16.md`. Same-origin Web Locks coordination
lives in the existing API client; no token is stored in shared browser storage.

## Words navigation and compact AI — 2026-11-16

- `workspace.js`: native Words disclosure, My Words/Course Words child links,
  current section state; mobile focus trap ignores collapsed links.
- `course-words.html` / `js/course-words.js`: existing `/vocabulary/course-words`
  pagination, catalog course filtering, local search and existing personal-word
  save/practice flow. No API/schema/model change.
- `js/markdown.js`: fixed DOM tag allowlist, bounded inline parsing, safe URL
  policy; used only for AI messages. User text remains literal.
- `ai-assistant.js` / `css/ai-assistant.css`: compact panel, hidden refresh menu,
  status/retry, 500-character composer, typing and scroll-follow recovery.
- `scripts/test-markdown-words.mjs`: Markdown/XSS, Words selection, course-word
  pagination/filter/save/practice; existing widget tests cover limits/manual scroll.

## Fleng 1.0 local integration

Security precedes Placement; Progress Analytics precedes Progress UI; Content Audit
precedes Published Content and the separate Draft candidate. Runtime module/API
changes are documented above. Gate results, exclusions and conflict decisions:
[local integration report](../docs/qa/fleng-1.0-integration.md).

## Fleng 1.0 local integration — 2026-11-17

Completed: ready feature branches combined in isolated release worktree, backend/
frontend/static quality and disposable SQLite gates; separate integration fixes.
Completed: E2E 9/9; approved local promotion uses guarded fast-forward after
confirming unchanged main. Original work is preserved in a retained stash.
Next: human draft review and separately authorized publication; optional live
PostgreSQL/SMTP/OpenRouter verification. No deployment or push authorized.
Evidence: [integration report](../docs/qa/fleng-1.0-integration.md).

## VPS deployment preparation — 2026-11-17

Completed locally: `HOST` setting (loopback default, Render keeps 0.0.0.0), `deploy/`
nginx/systemd/backup files, `docs/09-deployment/vps.md`. Not executed on any server.
In progress/next: owner runs the VPS steps; verify TLS on the sslip.io host; backup +
restore drill. Blocked on owner: Render data transfer (needs separate approval; must
precede the first service start on the target DB), Netlify proxy switch, push.
Next after proxy: verify client-IP rate limits behind Netlify (shared quota risk).

## Learning Experience 2.0 — 2026-11-18

Completed: persistent sessions (entry pages → dashboard, logo → dashboard), Google OAuth
(code + PKCE, verified email, safe linking; not live-verified without credentials), unified
personal dictionary with automatic lesson collection, search and course/lesson filters,
explicit instructions on every exercise, step-by-step theory layout, 4 new practice formats
per curriculum lesson (12 exercises each), "I don't understand" Fleng AI help with
exercise context. Migrations `20261118_1200`, `20261118_1400`.
Pending/blocked: Google Cloud Console client + live OAuth check (owner), live PostgreSQL
migration run, human linguistic review of the practice supplement, live OpenRouter check of
the exercise-help prompt. Next: spaced-repetition scheduler on the stored word state;
pronunciation and example sentences for curated words (currently empty in the content).

## Learning Experience 2.0 — QA and security review — 2026-11-18

Completed: Google linking no longer resets passwords or revokes sessions. An existing email
is refused at Google sign-in (`google_link_required`); linking happens from Settings after
password re-entry (`POST /auth/google/link`), with an account-bound state cookie and a
required email match. PostgreSQL 16 (disposable local cluster) ran the whole backend suite,
both new migrations (fresh, upgrade from `20261117_1200` with data, downgrade, re-upgrade),
`app.db.prepare` twice, OAuth/dictionary constraints and concurrent word collection.
Playwright E2E ran in Chromium (18 specs).
Pending/blocked: live Google OAuth and OpenRouter checks (owner credentials), production
PostgreSQL migration rehearsal on a copy of production data, unlink endpoint.
Refresh-rotation sign-outs (root cause found): a refresh request aborted by navigation had
still rotated the token on the server, so the old cookie was replayed and treated as reuse.
Fixed with a bounded retry window (`REFRESH_REUSE_GRACE_SECONDS`, default 10, 0 = off); see
docs/authentication.md. Pending: run the new backend and browser regression tests locally.

## Learning Experience 2.0 — visible-changes investigation — 2026-11-18

Cause: the 2.0 frontend and data were served correctly, but the first two courses in the
catalog are the seeded demo courses, which had 3 exercises per lesson and no vocabulary, so
nothing new appeared and the dictionary stayed empty. Fixed with additive demo-lesson
content (`db/demo_lessons.py`) and shorter, sentence-merged rule steps in the theory view.
Google sign-in UI stays hidden until `GOOGLE_*` are set; AI help needs `AI_ENABLED`.
Pending: human review of the demo content; the A0 "Explanation" guide card still shows above
the new theory steps (pre-existing draft guidance).

## Test stabilization and Fleng AI availability — 2026-11-19

- Done: frontend unit tests run without manual Node flags (`scripts/require-vm-modules.mjs`);
  `npx playwright test` works from the repo root; test servers/suites no longer read a local
  `.env` (Google values blanked); My Words delete and lesson info on Course Words; Words sidebar
  group restored.
- Done: `GET /ai/status` now returns `{available, reason, maxInputChars}`; empty
  `AI_*_PRICE_PER_MTOK_USD` means "unset"; env templates list the required prices.
- Done: opt-in `AI_ALLOW_AUTO_ROUTER` (default off) for `openrouter/auto`; prices act as a ceiling,
  only provider `usage.cost` settles, missing cost charges the whole hold.
- Open: verify on a few real requests that OpenRouter honours `provider.max_price` for the Auto
  Router; intermittent `test_placement` failure in full backend runs.

## Placement Test redesign — 2026-11-19

- Done: `/placement-test.html` moved into the Courses area (dashboard layout, breadcrumb, no
  sidebar item, "Find your level" link on Courses); compact intro, four CEFR cards with the
  current level, one-line attempt rows; EN/UK. History summaries now include `correct`.
- Open: the approved reference screenshot was not visible to the implementer; the layout follows
  the written specification and needs a visual comparison.

## Next-course recommendation — 2026-11-20

Completed: deterministic frontend recommendation (A0→A1→A2→B1→B2, placement-aware,
never offers completed courses, reports main-line completion) on the dashboard and
on finished course pages; EN/UK; unit tests. Next: daily-goals design proposal
(no migration yet), then curriculum quality review and A0–B2 expansion plan.

## Daily goals (backend) — 2026-11-20

Completed: profile goal settings + timezone, `GET /progress/daily`, derived progress, tests.
Frontend integration completed on the existing dashboard styles (card with two bars, inline
goal editor, browser time zone sync); the full Dashboard redesign still waits for a reference.

## Curriculum expansion — 2026-11-20

Completed: audit of the 50 lessons, additive extension pipeline (validator, importer, SHA gate),
A0 lessons 11–15 authored as unpublished draft, tests. Blocked on review: publication (owner adds
the SHA). Next: A1 lessons 11–15, then A2, B1, B2 per `docs/curriculum-expansion-plan.md`.

## A0–B2 vocabulary expansion

- Completed: five Vocabulary Workshops with two themed lessons and a link to
  the matching level test in each course.

- Completed: 200 curated words per curriculum course and 500 new graded translation
  questions across the five courses.
- Next: human linguistic review of the new vocabulary and answer choices.


## Reading practice

- Completed: browser-based A0–B2 reading practice with 30 passages and local progress.
- Completed: editorial reading view (readable column, article header, reading progress line, persisted text size controls, final test CTA).
- Completed (2026-12-01): reading workspace redesign — two-column layout with a sticky side panel (progress, text size, paragraph contents, question map, test link), compact comprehension test with clear selected/correct/incorrect states, phone layout; storage format and grading unchanged. E2E: `e2e/reading-workspace.spec.mjs`.
- Completed (2026-12-02): reading UI polish — the side panel's test link follows answers live ("Start the test" → "Continue reading test"); the sticky panel ends above the floating Fleng AI button at 1280–1440px and its contents list fills the free height; phone progress row no longer wraps.
- Next: structured headings/callouts would need a content-model change; server-side Reading progress remains out of scope (results stay in this browser).

## XP integrity — 2026-12-01

- Completed: first-try XP policy. `single_choice`/`text` earn their `points` only for a correct first attempt; a corrected retry, a repeat or a skip earns none; `self_check` completes but earns no XP (public `points` is 0). Claimed atomically (`xp_awarded` false AND `attempts = 1`) under the learner lock; lesson completion stays one-shot. No migration (uses `first_result` from `20261124_1200`). Lesson progress `pointsAwarded`/`xpEarned` now report XP actually granted. Tests: `backend/tests/test_xp_integrity.py`, including real concurrent requests on separate connections.
- Historical XP: kept as granted; no recalculation, no leaderboard reset.
- Blocked/next: verifying the new tests on PostgreSQL locally (no local server); the CI `postgres` job runs them. An optional, permission-gated plan for reviewing historical awards is in the TASK 03 report; nothing was run.

## Clean page URLs — 2026-11-29

- Completed: all 17 pages use extensionless URLs (`/dashboard`, `/lesson?slug=…`); legacy
  `/<page>.html` answers 301 to the clean path (query kept). FastAPI `WebsiteFiles` serves
  local dev and Render; `netlify.toml` mirrors the rules. Internal links, JS redirects and
  backend redirects use clean URLs. Convention: `docs/frontend.md` ("Clean page URLs").
- Blocked/external: live Netlify behaviour must be checked after the next deploy (commands in
  `docs/deployment.md`); only a local simulation of the rules was run.
