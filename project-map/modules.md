# Project Map — Modules

Test completion: `frontend/js/test-completion.js` and
`frontend/css/test-completion.css` render confirmed lesson, Mixed Practice
and Placement results. The lesson, vocabulary and placement page modules adapt
their existing progress and review data and own the actions.
The course page links completed lessons to the same result in the lesson player.
See [Test completion](../docs/frontend.md#test-completion).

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
| `exercises`       | 🟢     | exercises, submissions, grading, first-try XP; lesson start/submit/progress                               | db, progress                  |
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
| `app/main.py`         | 🟢     | app factory + `WebsiteFiles` mount serving `frontend/` with clean page URLs |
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

Shared EN/UK dictionaries cover interface text, test copy, Fleng AI controls and
Progress achievements. `placement-copy.js` maps diagnostic results and course
recommendations into the active locale. See [frontend localization](../docs/frontend-i18n.md).

Served by FastAPI from `frontend/`; no framework and no build step. HTTP goes
through `frontend/js/api.js`; protected pages use `requireSession()`.

| Area                                                     | Page                 | Status | Notes                                                                                                             |
| -------------------------------------------------------- | -------------------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| Landing                                                  | `/`                  | 🟢     | hero + live backend status                                                                                        |
| Login                                                    | `/login`        | 🟢     | real session                                                                                                      |
| Register                                                 | `/register`     | 🟢     | account creation                                                                                                  |
| Dashboard                                                | `/dashboard`    | 🟢     | protected; sidebar, catalog search, welcome hero, quick access, current course, daily goals, profile, progress, streak and learned-word count from the API |
| Courses                                                  | `/courses`      | 🟢     | protected; catalog list (`GET /courses`)                                                                          |
| Course                                                   | `/course?slug=` | 🟢     | protected; course detail + lesson list                                                                            |
| Lesson                                                   | `/lesson?slug=` | 🟢     | protected; Theory/Practice/Test/Vocabulary, grading, progress and saved words                                     |
| Settings                                                 | `/settings`     | 🟢     | protected; profile/email editing, language preference, password change, logout                                    |
| Lesson player (quiz)                                     | —                    | 🟢     | exercises, submission and grading via the exercises API                                                           |
| Words | `/vocabulary`, `/course-words` | 🟢 | personal words, Mixed Practice with single-pass traversal and reload recovery, and published course vocabulary |
| Progress | `/progress` | 🟢 | real progress analytics and streaks |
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

`backend/app/modules/exercises/guidance.py` serves authored hints, EN/UK explanations and lesson
guides from `db/content/exercise-guidance-a0-a1.json` (`docs/exercise-guidance.md`); `lesson.js` shows
the hint toggle, explanations and the Explanation block.
`frontend/js/i18n.js` + `frontend/js/i18n/{en,uk}.js` provide EN/UK interface i18n
(`docs/frontend-i18n.md`); `frontend/js/placement-guidance.js` renders the dashboard
placement next-step card from the Placement API.
`frontend/js/workspace.js` owns the shared Dashboard/Lessons sidebar, mobile
drawer, catalog search and profile menu. `frontend/js/lesson.js` owns only the
lesson tabs, questions, submission UI and preview. All Practice formats share
the same advance and retry order. `frontend/js/letter-tiles.js` renders
the letter bank and slots for configured text exercises. The lesson page calls the existing
`catalog`, `exercises` and `vocabulary` APIs through `frontend/js/api.js`.
`exercises` returns the caller's latest answer, first outcome and unvisited IDs in lesson
progress. The lesson player keeps the active exercise in session storage scoped
to user and lesson, and restores it only when it matches the server attempt counts.
Self-check preview displays the model before the learner chooses an assessment.
The optional submission attempt count protects current clients against concurrent
or retried writes. The `vocabulary` module can filter owned words by `lessonId`.
Migration `20261114_1200` adds
optional letter-tile configuration to exercises.

`frontend/js/auto-check.js` schedules text answer checks for `lesson.js` and
`vocabulary.js`. Each practice page submits through its existing API.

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

## VPS deployment preparation — 2026-11-17

- `deploy/`: nginx site, systemd service/backup timer, backup and restore-drill scripts,
  env template. Not applied anywhere; see `docs/09-deployment/vps.md`.
- `run.py` listens on Settings `host` (`HOST`): loopback by default, `0.0.0.0` when
  `RENDER_EXTERNAL_URL` is set. No new module, dependency or API.

## Course surfaces — 2026-11-04

- `frontend/courses.html` + `js/courses.js`: published course catalog with local
  title/description search + CEFR filter; real course progress from `/progress/me`.
- `frontend/course.html` + `js/course.js`: slug-based course hero and ordered
  published lesson list; individual statuses from `/lessons/{slug}/progress`.
- Both reuse `js/workspace.js`, `css/dashboard.css`, shared `js/catalog-ui.js`
  state/progress rendering and scoped `css/courses.css`. No new backend module.
- Next-course recommendation: `js/next-course.js` (pure logic) and
  `js/next-course-ui.js` (data loading + card), used by `dashboard.js` and `course.js`;
  frontend-only, reads `/courses`, `/progress/me` and placement summaries.
- Curriculum extensions: `backend/app/db/extension.py` + `content/curriculum-extension-*.json`
  (additive lessons for the pinned A0–B2 release, SHA-gated publication in `db/prepare.py`);
  plan in `docs/curriculum-expansion-plan.md`.
- Daily goals card: `js/daily-goals.js` + `js/daily-goals-ui.js` on the dashboard, reads
  `GET /progress/daily`, writes goals/time zone through `PATCH /users/me`.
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
`app.main.WebsiteFiles` revalidates static responses; Netlify `_headers` matches it. It also serves clean page URLs (`/dashboard` → `dashboard.html`, `/dashboard.html` → 301 `/dashboard`); `netlify.toml` mirrors the rules.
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
  pagination, catalog course filtering and local search by word, translation,
  example, lesson, course title or level. Exact English and Ukrainian matches
  rank ahead of partial matches across all API pages. Results respect selected
  filters, and clearing the query restores the filtered catalog order.
  Uses the existing personal-word
  save/practice flow. The Tests link opens My Words in Mixed Practice mode. No API/schema/model change.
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

## Full local integration — 2026-11-17

CI automation, platform polish and UX/i18n are combined. `exercises/guidance.py`
loads authored A0–A1 sidecar text; its draft review gate stays disabled in production.
The existing published curriculum and XP rules are unchanged. Integration browser
regressions in `e2e/integration-ux.spec.mjs` cover shared pages at four widths,
EN/UK persistence and A0 hint/guide/feedback rendering.

## Development launcher checkout safety

`scripts/dev-helpers.mjs` detects linked checkouts, resolves the interpreter and
checks the requested port before preparation. `app/development.py` refuses mixed
checkout imports/frontends and unintended new worktree databases, reports local
paths and exposes the loopback-only checkout header. Existing SQLite is backed
up and prepared in place; no migration or API/business-policy change is introduced.

## Learning Experience 2.0 — 2026-11-18

- `auth/google.py` (new): server-side Google OAuth 2.0 + PKCE, signed state cookie,
  ID-token verification. `auth/service.sign_in_with_google` resolves by Google `sub`, else
  creates a user; an existing email is refused (`google_link_required`). Linking to a
  password account is `POST /auth/google/link` (password re-entry, account-bound state,
  Google email must equal the account email; `service.link_google`). Table `oauth_identities`.
  Off unless `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI` are set.
- Frontend session: `session.redirectIfSignedIn()` on landing/login/register; a non-secret
  `fleng.session.hint` lets `i18n-boot.js` hide those pages while restoring (no login flash).
  The logo links to the dashboard when signed in.
- `vocabulary` is one personal dictionary across courses: `collect_lesson_words` (called
  inside lesson completion in `exercises/service.py`) copies the lesson's curated words
  (`course_vocabulary_items.lesson_id`) insert-or-ignore; dictionary reads backfill earlier
  completions. `GET /vocabulary` search/course/lesson filters + `X-Total-Count`;
  `GET /vocabulary/groups`. SRS-ready word state (`interval_days`, `repetitions`,
  `last_reviewed_at`). Migrations `20261118_1200`, `20261118_1400`.
- `db/practice.py` (new): additive practice supplement
  (`content/curriculum-practice-supplement.json`, 4 per lesson → 12 per lesson) imported by
  `prepare` after the pinned curriculum; never rewrites existing rows.
- `db/practice.py` also imports `content/curriculum-vocabulary-supplement.json`
  through `prepare`. It links ten additional words to each of the 50 A0–B2
  lessons and adds one graded translation question per new word.
- `exercises/instructions.py` (new): EN/UK task instruction for every exercise.
- `ai`: chat accepts `currentAnswer`; `context.exercise_context` adds instruction, options,
  draft and last attempt (no answer keys); `prompts.EXERCISE_HELP` teaching rules.
- Frontend: `lesson.js` task line, step-by-step theory, "I don't understand" →
  `workspace.askWorkspaceAI` → `ai-assistant.askAIAssistant`; `vocabulary.js` course/lesson
  filters and word details.

- `db/demo_lessons.py` + `content/demo-lessons-extras.json`: additive vocabulary (10 words)
  and 7 extra exercises (10 per lesson) for the six seeded demo lessons (English Foundations,
  Everyday Conversations), imported on every `app.db.prepare` after the curriculum/practice
  steps. Without it the first two courses in the catalog kept the pre-2.0 experience.

## AI availability and Auto Router — 2026-11-19

- `modules/ai/provider.py`: `unavailable_reason()` (disabled, missing_api_key, missing_model,
  missing_pricing, unsupported_model, auto_router_not_enabled) feeds `GET /ai/status`;
  `model_supported()` allows concrete models, or `openrouter/auto` only with `AI_ALLOW_AUTO_ROUTER`.
- `modules/ai/billing.py`: for `openrouter/auto` only `usage.cost` settles; otherwise the hold.
- `GET /vocabulary/course-words` additionally returns `lessonId/lessonSlug/lessonTitle`.
- Course Words links to A0–B2 tests. `vocabulary.js` samples the existing
  level-filtered catalog and reuses Mixed Practice with tab-local results.
- `db/vocabulary_courses.py` publishes five supplementary workshops during
  catalog preparation using existing course, lesson and exercise models.

## Reading practice (frontend)

- `frontend/reading.html`: protected workspace catalog and reading player.
- `frontend/js/reading-content.js`: 30 original passages, A0–B2, 300 questions.
- `frontend/js/reading-state.js`: practice grading, validation, draft restore and pure reader helpers (reading time, text size steps, scroll progress, current paragraph, contents labels, question states, test call to action).
- `frontend/js/reading.js`: catalog, filters, reading workspace (article header, side panel with progress, text size, paragraph contents, question map and test link), compact comprehension test, results and per-account browser storage.
- `frontend/css/reading.css`: reading workspace layout (centred, up to 1200px: ~832px article column + 300px side panel from a 1200px viewport; one column below), typography, side panel, test list and result states, phone layout.
- `scripts/test-reading.mjs`: content/grade/restore and workspace helper tests; `e2e/reading-workspace.spec.mjs`: browser journeys (header, text size, progress, test, local results, phones, Ukrainian).
- Uses existing workspace, session, i18n, catalog and lesson styles; no backend or AI changes.
- Browser-local progress is separate from server-verified XP and course completion.

## Welcome tour

- `frontend/js/welcome-tour.js` manages the modal, spotlight, responsive geometry,
  keyboard navigation, persistence and handoff between pages.
- `frontend/js/welcome-tour-steps.js` lists the real interfaces to highlight and
  resolves a course and lesson from the published catalog.
- The landing page offers the guest tour. Protected pages initialize the account
  tour through `workspace.js`. The shared sidebar and Settings both offer a replay.
- `profiles.welcome_tour` is read and written through the existing profile API.
  See [state management](../docs/04-frontend/state-management.md#welcome-tour).
- `e2e/fixtures.mjs` dismisses the first-visit modal for feature specs including Reading.
  `e2e/welcome-tour.spec.mjs` exercises the unmodified first-visit experience and Tutorial replay.
