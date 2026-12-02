# Fleng

Fleng is a dark-themed web platform for learning English, with structured
A0–B2 courses, graded exercises, personal vocabulary, reading practice and
progress tracking.

**Website:** <https://fleng.courses>

One Python/FastAPI application serves both the REST API (`/api/v1`) and a plain
HTML/CSS/vanilla JavaScript frontend. There is no frontend build step.

## Features

| Area                | What learners get                                                                                                                                               |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Courses and lessons | Five A0–B2 courses plus two legacy courses; theory, vocabulary and server-graded exercises (multiple choice, letter tiles, short answers, self-check)           |
| Results             | Shared completion screen with statistics, voluntary "Retry Mistakes" and Next Lesson                                                                            |
| Progress            | Once-only XP, per-course progress, daily goals, streaks and achievements on Dashboard and Progress                                                              |
| Vocabulary          | My Words with Mixed Practice (flashcards, translation choice, typing, missing letters) and a 1-day/7-day review schedule; Course Words catalog with level tests |
| Reading             | 30 original A0–B2 texts with ten-question comprehension tests (browser-local, no XP)                                                                            |
| Placement test      | Resumable CEFR diagnostic with course suggestions                                                                                                               |
| Leaderboard         | All-time ranking by earned XP                                                                                                                                   |
| Account             | Registration, login, rotating refresh sessions, settings, password change and reset                                                                             |
| AI assistant        | Optional OpenRouter-backed tutor with streaming replies and usage limits (disabled by default)                                                                  |
| Interface           | English and Ukrainian UI, responsive layout for desktop and phone                                                                                               |

Known gaps (adaptive SRS, numeric level progression, live PostgreSQL
verification and others) are listed in
[known limitations](docs/12-reference/known-limitations.md).

## Technology

- **Backend:** Python 3.11+, FastAPI, Pydantic, SQLAlchemy 2 (async), Alembic,
  Argon2id, PyJWT; modular monolith in `backend/app/modules/`.
- **Database:** SQLite + aiosqlite by default; PostgreSQL + asyncpg supported.
- **Frontend:** HTML5, CSS3 and vanilla JavaScript ES modules, served by the
  backend from the same origin. No framework, TypeScript or bundler.
- **AI:** OpenRouter, called only by the backend.
- **Tooling:** Node.js 20+ runs repository scripts (`package.json`); pytest,
  Ruff, mypy, Node test runner, Playwright; GitHub Actions CI.

```text
Browser (HTML / CSS / JS)  ──same-origin fetch──▶  FastAPI: static frontend + /api/v1
                                                       │ SQLAlchemy 2 async
                                                       ▼
                                              SQLite (local) / PostgreSQL
```

## Local development

Requirements: **Python 3.11+** (with venv) and **Node.js 20+**. No separate
database server is needed.

```bash
npm run dev
```

The launcher creates `backend/.venv` and installs dependencies if needed, backs
up and migrates the local SQLite database (`backend/data/fleng.db`, ignored by
Git), loads the course catalog and starts a loopback-only server:

- Application: <http://localhost:3001>
- Interactive API docs: <http://localhost:3001/docs>
- Health check: <http://localhost:3001/api/v1/health>

The frontend and backend run together: FastAPI serves `frontend/`, so there is
no separate frontend server. Set `PORT` to use another port. Accounts and
progress persist across restarts.

Other entry points:

| Command                                  | Purpose                                                                                                          |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `npm run setup`                          | Create/update the backend virtualenv only                                                                        |
| `./start.sh` / `npm run demo`            | Prepare fictional demo accounts, start and check the app — see the [demo guide](docs/01-getting-started/demo.md) |
| `START-WINDOWS.cmd`                      | Double-click launcher for Windows — see the [Windows guide](docs/01-getting-started/windows.md) (Ukrainian)      |
| `npm run db:migrate` / `npm run db:seed` | Apply migrations / update the demo catalog                                                                       |
| `cd backend && python run.py`            | Production launcher (prepares the database, no reload)                                                           |

Configuration comes from environment variables or an ignored `.env` file; see
[.env.example](.env.example) and [configuration](docs/01-getting-started/configuration.md).
AI (`AI_ENABLED`, `OPENROUTER_*`) and reset e-mail (`RESET_DELIVERY=smtp`) are
off by default. Production requires a real `JWT_ACCESS_SECRET`; see
[.env.production.example](.env.production.example).

## Tests and checks

```bash
npm run backend:test        # pytest
npm run backend:lint        # Ruff
npm run backend:typecheck   # mypy
npm run frontend:test       # frontend unit tests (Node test runner)
npm run test:e2e            # Playwright, Chromium (first: npm run test:e2e:install)
npm run docs:check          # Markdown links and API/schema/config docs contracts
npm run check:all           # everything above plus migrations, curriculum and PWA checks
```

CI workflow and troubleshooting: [CI automation](docs/10-testing/ci-automation.md).
Testing overview: [docs/10-testing](docs/10-testing/README.md).

## Repository layout

```text
frontend/      Static pages, CSS and browser JavaScript
backend/       FastAPI app, Alembic migrations, tests, curriculum content
e2e/           Playwright end-to-end tests
scripts/       Development, database, validation and test tooling
deploy/        VPS deployment files (nginx, systemd, backups)
docs/          Developer documentation
design/        Visual language and UX documentation
project-map/   Living map of modules, API and data flows
plans/         Roadmap, milestones and per-area plans
reports/       Curriculum validation and visual review artifacts
ai/            Entry point for the backend AI integration docs
```

## Documentation

- [Documentation home](docs/README.md) — index of all sections
- [Getting started](docs/01-getting-started/README.md) · [Architecture](docs/02-architecture/README.md)
- [Backend and API](docs/03-backend/README.md) · [Frontend](docs/04-frontend/README.md)
- [Database](docs/05-database/README.md) · [Learning system](docs/06-learning/README.md) · [AI](docs/07-ai/README.md)
- [Security](docs/08-security/README.md) · [Deployment](docs/09-deployment/README.md) · [Testing](docs/10-testing/README.md)
- [Project map](project-map/README.md) · [Roadmap](plans/roadmap.md) · [Milestones](plans/milestones.md)

## Contributing

Read [AGENTS.md](AGENTS.md) before making changes: keep the existing stack,
work in small logical commits, run the relevant checks, review independently
and keep `docs/`, `project-map/` and `plans/` in sync with the code. See also
[contributing](docs/11-contributing/README.md).
