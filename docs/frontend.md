# Frontend

> Status: **M2 implemented (Phase A)**. Stack: plain HTML5 / CSS3 / vanilla
> JavaScript. The static files are served by the FastAPI backend from the same
> origin as `/api/v1`. Pages use clean URLs (`/`, `/login`, `/dashboard`,
> `/lesson?slug=…`); see [Clean page URLs](#clean-page-urls).

> **UX overhaul:** EN/UK interface i18n is described in `docs/frontend-i18n.md`; the Our Team
> page was removed; the dashboard, catalog and lesson player were simplified.

## 1. Responsibilities

The frontend renders the product, manages navigation and local UI state, and
communicates with the backend over REST. It contains no business rules, never
talks to the database or AI providers, and holds no secrets.

## 2. Delivery model

There is **no frontend build step and no separate frontend server**. The pages,
styles and scripts live in `frontend/` and are mounted by the backend
(`backend/app/main.py`) with Starlette's `StaticFiles(html=True)` at `/`, after
the `/api/v1` router. The frontend therefore runs on the same origin as the API,
which keeps the HttpOnly refresh cookie first-party and removes the need for CORS
in the browser.

### Clean page URLs

Every top-level `frontend/*.html` file is a page addressed without its extension.
The HTML files stay where they are; only the URL changes.

| Clean URL | File | Notes |
| --- | --- | --- |
| `/` | `index.html` | landing; `/index` is 404 |
| `/login`, `/register`, `/reset-password` | `login.html`, `register.html`, `reset-password.html` | public; reset reads `?token=` |
| `/dashboard`, `/courses`, `/progress`, `/leaderboard`, `/reading` | matching `.html` | signed in; `/reading?text=<id>` |
| `/course?slug=…`, `/lesson?slug=…` | `course.html`, `lesson.html` | lesson also `&view=results`, `&tab=practice` |
| `/vocabulary`, `/course-words` | `vocabulary.html`, `course-words.html` | vocabulary `?mode=…&level=…&word=…` |
| `/placement-test` | `placement-test.html` | `?attempt=<id>` |
| `/settings` | `settings.html` | `?google=linked`, `?googleError=…`, `#email-change=<token>` |
| `/install`, `/offline` | `install.html`, `offline.html` | legacy PWA leftovers; install redirects to `/dashboard` |

Rules (identical locally, on Render and on Netlify):

- `GET`/`HEAD /<page>` serves `<page>.html` with 200; the address bar keeps the clean URL.
- `/<page>.html` answers **301** to `/<page>` with the query string kept; browsers keep
  the `#fragment` across the redirect. `/index.html` answers 301 to `/`. One hop, no loop.
- Assets (`/css/*`, `/js/*`, `/fonts/*`, `/sw.js`, …), `/api/*`, nested paths, extensionless
  asset names (`/js/api`), `/<page>/` with a trailing slash and unknown paths are not
  rewritten (unknown paths stay 404).
- FastAPI implements this in `WebsiteFiles` (`backend/app/main.py`), which serves both
  `npm run dev` and the Render deployment. Netlify uses explicit rules in `netlify.toml`
  (see `docs/deployment.md`).
- Internal links, JS redirects and backend redirects (Google sign-in, `RESET_URL`,
  `EMAIL_CHANGE_URL` defaults) use clean URLs only. Page detection compares the exact
  pathname (`js/i18n-boot.js`), never a substring.
- Adding a page: create `frontend/<page>.html`, then add its two rules to `netlify.toml`.
  `backend/tests/test_clean_urls.py` and `scripts/test-clean-urls.mjs` fail until both
  the inventory and Netlify rules include it.

Consequences:

- Pages use clean URLs (`/login`, `/lesson?slug=…`); see below.
- JavaScript is loaded as ES modules (`<script type="module">`), which requires
  the `text/javascript` MIME type that `StaticFiles` provides.
- The API base URL is the relative `/api/v1`, so there is no environment
  configuration in the frontend.
- `frontend_dir` in `Settings` overrides the served directory; by default the
  repository `frontend/` directory is used.

## 3. Project structure

```
frontend/
├── index.html          # landing (hero, features, live backend status)
├── login.html          # sign in
├── register.html       # create account
├── dashboard.html      # protected: profile + progress from the API
├── courses.html        # protected: course catalog
├── course.html         # protected: course detail + lesson list (?slug=...)
├── lesson.html         # protected: lesson player (?slug=...)
├── settings.html       # protected: account settings
├── css/app.css         # design tokens + shared styles
└── js/
    ├── api.js          # fetch wrapper + endpoint helpers
    ├── errors.js       # describeApiError
    ├── session.js      # loadSession / requireSession
    ├── layout.js       # shared header, backend-status badge, DOM helpers
    ├── home.js
    ├── login.js
    ├── register.js
    ├── dashboard.js
    ├── workspace.js    # Dashboard/Lessons sidebar, header, search and profile menu
    ├── courses.js      # catalog list
    ├── course.js       # course detail + lesson list
    ├── lesson.js       # theory + exercises + submissions + progress
    └── settings.js
```

## 4. API client and session

`js/api.js` is the only place that calls `fetch`. It mirrors the previous typed
client:

- keeps the access token in a module variable (memory only, never
  `localStorage`/`sessionStorage`);
- sends `credentials: 'include'` so the HttpOnly refresh cookie is sent;
- attaches `Authorization: Bearer` when a token is present;
- on a `401` performs at most one refresh (`POST /auth/refresh`) and retries the
  request once; concurrent refreshes are de-duplicated;
- returns parsed JSON on success (and `undefined` for `204`);
- normalises failures into `ApiError { status, code, details }`:
  `NETWORK_ERROR` (status `0`), the backend error `code`, and
  `INVALID_RESPONSE` for a non-JSON body.

`js/session.js`:

- `loadSession()` calls `GET /users/me`, which transparently refreshes the
  access token from the refresh cookie, and returns the user or `null`.
- `requireSession()` is used by protected pages; it redirects to `login.html`
  when there is no session.

`js/errors.js` turns errors into user-facing messages for 401, 403, 404, 422,
503, network failure and the default case.

`js/api.js` also exposes the catalog reads and lesson flow used by the course
pages: `listCourses()`, `getCourse(slug)`, `getLesson(slug)`,
`startLesson(slug)`, `getLessonProgress(slug)`, `submitAnswer(slug, payload)`
and `getLessonVocabulary(lessonId, offset, limit)`.

### Course pages

`courses.html`, `course.html` and `lesson.html` load data client-side and render
it with `layout.js` helpers, always via `textContent`:

- `courses.js` lists published courses as cards (title, CEFR level, description,
  lesson count), with loading, empty and error states.
- `course.js` reads `?slug=` and shows the course header plus its ordered lesson
  list; a missing/unpublished course shows a friendly "not found" state.
- `lesson.js` loads the published lesson and the caller's lesson progress, then
  starts the lesson only if it has not begun. Theory uses the existing safe text
  renderer. Theory is the default; Practice shows exercises one at a time with
  Previous/Next and a current-lesson preview. Valid tab query parameters select
  Practice/Vocabulary; obsolete Test links fall back to Theory. Practice retains
  the same server submissions and progress. Radios (`single_choice`), short answers (`text`),
  and self-assessment (`self_check`) are supported. The Vocabulary tab loads
  only the caller's saved words filtered by this lesson ID; it shows an honest
  empty state when there are none. Last submitted answers are restored from
  `GET /lessons/{slug}/progress`; unsent drafts exist only in page memory.
  Answer keys remain available only in the submission response. XP and
  completion are computed by the backend. The custom template builder is
  disabled because it has no API; “Use template” opens Practice.
  All server text is inserted with `textContent`.

`dashboard.html` and `lesson.html` use `js/workspace.js` for their sidebar and topbar. The mobile sidebar
opens as a keyboard-accessible drawer; the profile menu links to Settings and
uses the existing logout API. The topbar searches published course titles,
descriptions, levels and lesson titles/summaries through the existing catalog
API. Dedicated word/topic search and notifications remain unavailable.
Leaderboard now uses the same workspace (see 2026-11-04 update).

`dashboard.js` renders `GET /users/me`, `GET /progress/me`,
`GET /streaks/me` and `GET /vocabulary/stats`. The ring is completed published
lessons divided by all published lessons; no denominator displays an unavailable
state. Study time is the sum of estimated minutes of completed lessons. The
current course is an unfinished started course with the highest completion
ratio; catalog order breaks ties. If no unfinished course remains, a completed
course is shown for review. A course with no started lessons is never labelled
current. `frontend/css/dashboard.css` contains the scoped visual treatment and
respects reduced motion. No local progress cache is used.

`js/layout.js` renders the shared header (brand, nav, session-aware
login/logout), the live backend-status badge from `GET /health` (polled every
15s), and a small `el()` DOM helper.

## 5. Design system

### Test completion

`js/test-completion.js` and `css/test-completion.css` provide the shared
result screen for Course Lessons, My Words Mixed Practice (including the
Course Words Tests entry point), and Placement Test. Each page supplies a
confirmed result and binds its own review, retry, and navigation actions.
The shared lesson player opens `TestCompletionScreen` from confirmed lesson
progress, regardless of the final task format. New lessons on that player
inherit this behavior. The course page links completed lessons to
`lesson.html?slug=…&view=results`, which opens and focuses their saved result.
Lesson title, course title and level come from the lesson catalog response.
The renderer has no API calls. Lesson completion and XP come from lesson
progress, Placement uses its completed attempt, and Mixed Practice finishes
when each word has an acknowledged review or a locally saved skip.

The main pass advances after every saved answer or skip. Lessons and Placement
resume the first unvisited question from server state. Lesson course mastery
still requires every exercise to be correct. Optional Retry Mistakes begins
a separate round from the result screen. Placement mistake practice is
server-graded and excluded from the diagnostic history.

First-try accuracy counts unique tasks answered correctly on their first
attempt. Lesson and Mixed Practice mistake counts are unique tasks that needed
correction, while retries count repeated attempts. Placement can show first-try
accuracy from immutable saved outcomes. Lesson first outcomes are saved
server-side. Mixed Practice and additional lesson retry details are tab-session
data. Available metrics and mistake details vary with the data supplied by each test.

Design tokens from `design/colors.md` and `design/typography.md` live in
`:root` in `css/app.css` (dark `ink-*` palette, violet/cyan accents, semantic
colors, radius, focus ring). Shared patterns: `.card`, `.btn`, `.field`,
`.alert`, `.badge`, `.stat`, `.definition`. Components must not introduce raw
hex values when a token exists.

Visual concept: premium dark, purple/violet with blue/cyan accents, subtle
gradients, rounded cards, clean typography, responsive desktop + mobile.

## 6. Accessibility

- Focus is always visible (global `:focus-visible` ring).
- Form controls are labelled; form errors use `role="alert"`.
- Forms use native validation (`required`, `type="email"`, `minlength`).
- Layout works from small mobile widths up.

## 7. Security rules for the frontend

- Render all user-controlled or server-provided text with `textContent`, never
  `innerHTML`.
- Never store tokens in `localStorage`/`sessionStorage`; the access token is
  memory-only and the refresh token is an HttpOnly cookie.
- No secrets, keys or provider credentials in frontend files.
- No `fetch` calls outside `js/api.js`.

## 8. Testing

There is no frontend test framework (no build system). Behaviour is covered by:

- backend tests that serve the static files over ASGI
  (`backend/tests/test_frontend.py`) and exercise the auth/progress API
  (`test_auth.py`, `test_users.py`, `test_progress.py`);
- manual/browser verification of the critical journey (register → login →
  dashboard → reload → logout).

Browser end-to-end tests (Playwright) remain planned.

## 9. Conventions

- One page per HTML file; one script per page; shared logic in `js/`.
- JavaScript is straightforward ES modules; no abstractions without a clear need.
- Keep `js/api.js` the single HTTP chokepoint.
- Update `design/` and this document when the visual language changes.

The styles from `CSS.star4life/CSS/` are adapted in `frontend/css/star4life.css`, loaded after `app.css` on every page. Login and registration use the `log-in` and `sign-up` body classes. Invalid reference syntax, fixed desktop dimensions and the missing font dependency are omitted; existing API forms and responsive layouts are preserved.


### Floating Fleng AI — 2026-11-01

Authenticated Dashboard and Lessons reuse `js/ai-assistant.js`, `js/ai-stream.js`
and `css/ai-assistant.css`. The component calls the existing authenticated AI API,
restores owned conversations, renders user text literally and renders assistant
Markdown through an allowlisted DOM renderer with URL validation. Lessons
provides a callback for current lesson/exercise IDs; backend owns context loading.
Close/minimize retains the in-flight response on-page. Navigation disconnects it.
Responsive/keyboard behavior is implemented but browser/device QA remains pending.
See [AI integration](ai-assistant-integration.md).


## Leaderboard — 2026-11-04

`/leaderboard` shares Dashboard/Lessons workspace chrome. The authenticated
`GET /leaderboard` response drives top-3 cards and the ranked table; caller rows
are highlighted and an out-of-top-100 position stays visible. All names use
textContent. Cards stack below 540px; the semantic table has a keyboard-focusable
horizontal scroll region. Loading, empty and retryable error states include
session-unavailable handling. Browser/Figma visual comparison remains unverified.

## Courses Catalog and Course Details — 2026-11-04

Both course pages now mount the existing workspace sidebar/topbar, profile menu,
global search and mobile drawer. `mountWorkspace('courses')` selects the Courses
entry; Dashboard/Leaderboard layouts and lesson grading remain unchanged.
`css/courses.css` scopes the two-column catalog, single-column mobile layout,
compact lesson rows, purple tokens, focus/hover states and reduced-motion rules.
`js/catalog-ui.js` shares progress bars and loading/empty/error messages.

**Next-course recommendation.** `js/next-course.js` is a pure function
(`recommendNextCourse`) over `GET /courses`, `GET /progress/me` and, optionally, the
estimated level of the latest completed placement attempt. The main line is
A0 → A1 → A2 → B1 → B2 and consists only of the curated `fleng-a0` … `fleng-b2` courses; demo
courses of the same level (`english-foundations`, `everyday-conversations`) are ignored. Completed courses and courses already in progress are never
offered; courses below the placement level are skipped; `afterSlug` limits the
result to courses after a just-finished one. Result `status`: `next`, `complete`
(all main-line courses finished) or `none` (render nothing). `js/next-course-ui.js`
loads the inputs and renders the card used by the dashboard (shown once at least one
course is completed) and by the finished-course banner in `course.js`. No backend
endpoint or migration. Tests: `scripts/test-next-course.mjs`.
`pickCurrentCourse` (same module) chooses the dashboard's current course: the furthest
unfinished started course, else the furthest finished one; never an old finished course
while a newer one is active. The Placement prompt is hidden once the main line is complete.

**Daily goals.** `js/daily-goals.js` (pure: percent, goal-met, time-zone sync check, input
parsing) and `js/daily-goals-ui.js` (card on the dashboard). On load the browser's IANA zone
(`Intl.DateTimeFormat().resolvedOptions().timeZone`) is sent with `PATCH /users/me` only when
it differs from the profile, then `GET /progress/daily` is rendered as two bars (lessons,
words). "Edit goals" saves `dailyLessonsGoal`/`dailyWordsGoal` on the profile, so they follow
the learner across devices. A failed zone save or goals request never blocks the rest of the
dashboard. Tests: `scripts/test-daily-goals.mjs` and the dashboard cases in
`scripts/test-courses.mjs`.

- Catalog reads `GET /courses` and `GET /progress/me`. Search matches title and
  description without case sensitivity and combines with All/A1/A2/B1/B2 CEFR
  filters locally. Clear removes only the query; Reset filters removes both.
- Course details read `GET /courses/{slug}`, `/progress/me` and existing
  `GET /lessons/{slug}/progress` for each published lesson. Per-lesson reads are
  needed because the aggregate endpoint does not expose individual statuses.
- Completion percentage is rounded `lessonsCompleted / lessonsTotal * 100`
  (zero for an empty course). Start/Continue/Review uses server counts;
  lesson actions use `completed` and `startedAt`. No local progress storage,
  start requests or XP writes occur on either course page. Unavailable progress
  produces an error rather than fabricated zero progress.
- Catalog actions open `/course?slug=...`; lesson actions open the existing
  `/lesson?slug=...`. The lesson response already supplies `courseSlug`
  for its breadcrumb and completion link. Course Details has Back to Courses.
- Initial navigation, cached history restoration, window focus and returning
  from a hidden tab reload current data; concurrent loads are de-duplicated.
  Missing/unpublished content, no lessons, empty/no-match catalog, API errors,
  retry, unavailable session services and expired sessions are handled.
- AI remains attached explicitly by Dashboard/Lessons, not automatically by
  workspace. Course pages do not create another assistant or change AI APIs.

Verification and source limitations: [course implementation report](courses-implementation.md).

## Global assistant — 2026-11-04

Supersedes the page-specific AI mounting described above: every authenticated
`setWorkspaceUser()` now mounts the singleton assistant, including Courses,
Course Details, Leaderboard and Settings. Dashboard/Lessons share that path;
Lessons supplies context with `setWorkspaceAIContext()`. Logout/account change
clears private UI, aborts generation and removes the selection for that user;
ordinary navigation preserves the selection and restores owned backend history.
Cached-document restoration verifies the session first. Public pages stay unchanged.
See [AI security audit](ai-security-audit.md) for checks and deployment limits.


## Progress analytics UI — 2026-11-16

`progress.html`, `js/progress.js` and page-scoped `css/progress.css` consume the
existing authenticated GET /api/v1/progress/me. Completed lessons, active courses,
XP, current/best streak and per-course completion come directly from the response.
Unavailable daily XP history is explained without drawing a chart. The source
commit had no Progress HTML page; the new page reuses existing workspace/theme
assets without changing shared styles or other pages. Its Progress navigation
entry exists on this page only; adding entry points elsewhere is outside scope.

Loading, new-user/catalog-empty, invalid data, network/service error and retry
states are supported. Values use textContent; course links encode slugs. Session
end clears pending/private data and redirects to login; BFCache restore reloads
the authenticated state. No mock production analytics or new API is introduced.

Verification: npm run frontend:test — 46 passed; test:pwa passed. Headless Firefox
checked 1440/768/390/360 px without horizontal overflow, with a disposable account
and lesson graded through the real API on an isolated SQLite DB (AI/SMTP off).
Empty/loading/error/retry and unavailable-history states passed. Screenshots:
/tmp/fleng-progress-ui-review. No backend changes, commit, push or merge.

## Reading practice

`/reading` is a signed-in workspace page linked from the sidebar. It uses
existing catalog and lesson styles. The published course levels A0, A1, A2, B1
and B2 each have six original passages, with ten questions per passage (six
multiple-choice and four True/False). A0 is the introductory Fleng level.
The catalog supports search in English and Ukrainian titles, level filters and
best-score badges. Learners can read the passage while answering. All ten
answers are required before submission. A score of 8/10 or higher is a pass.
The result explains the correct answers with evidence from the passage.

`frontend/js/reading-content.js` contains stable content IDs;
`reading-state.js` validates draft answers and calculates results;
`reading.js` renders the page and saves drafts, results and best scores to
`fleng.reading.v2:<user.id>` in localStorage. This is browser-local practice,
not server-verified assessment: it does not award XP, update course progress,
sync across devices, or invoke an AI provider. Existing AI modules, API,
database and CSS are unchanged. The user interface follows existing EN/UK i18n.

The reader (`?text=<id>`) is a two-stage workspace styled by `css/reading.css`:
the passage, then the comprehension test on the same page.

- **Layout.** From 75rem (1200px) the work area has two columns, left-aligned
  with the top bar: the main column (up to 54rem) and a side panel
  (16–19rem). Below 75rem there is one column (up to 48rem) and the panel
  becomes a compact block under the header (progress, text size, test link);
  the contents and question map are left out there. A 3px progress line then
  sticks to the top of the viewport. The global sidebar and top bar are kept.
- **Header.** Way back to `/reading`, CEFR badge, estimated reading time (130
  words per minute), word and question counts, English title as the page `h1`
  and the Ukrainian title.
- **Typography.** Body 17px on phones up to 19px on desktop, line height 1.8
  (1.75 on phones), at most 68 characters per line, paragraphs as plain text,
  not cards. Poppins has no Cyrillic, so the reader names system fallbacks
  with Cyrillic (Segoe UI, system-ui, Roboto, Noto Sans).
- **Side panel** (sticky on wide screens, at most `100vh − 7rem` tall so it
  ends above the floating Fleng AI button; it scrolls inside when taller):
  reading progress with a percentage and "Paragraph N of M"; text size;
  "In this text", the passage's paragraphs by their opening words (passages
  have no headings), highlighting the current one and linking to
  `#reading-p-N` (the target paragraph is tinted briefly); the test summary
  (question types, pass rule), a map of the ten questions (open, answered,
  then correct/incorrect) linking to `#reading-q-N`, and a call to action
  (start, continue or results) to `#reading-test`.
- **Test.** One compact list of questions separated by rules (no card per
  question): number badge, question type, prompt, options with letter keys.
  True/False options sit side by side. The native radio inputs stay in the
  keyboard order and accessibility tree. The selected option is filled with
  the accent; after checking, the right answer is green, a wrong choice red,
  and each question shows the verdict, the correct answer and the evidence
  quote. A result block (score, pass message) receives focus after checking.
  The footer shows answered count and the "Check answers" button (enabled
  once all ten are answered), or "Try again" and "Next text →".
- **Phones.** Options are at least 48px tall; buttons take the full width.
  On screens up to 40rem the Fleng AI launcher shows only its mark (its name
  stays available to assistive technology), so it covers less of the passage.

Progress uses a `requestAnimationFrame`-throttled passive scroll listener and
`transform: scaleX()` fills (no layout shift); listeners are removed through an
`AbortController` whenever the view re-renders. Text size controls (A−, reset
showing the current percentage, A+) step through 90/100/112/125/140% and are
saved per browser in `fleng.reading.textSize.v1`, like the AI chat size. Limits
use `aria-disabled` so keyboard focus is not lost. Grading, the pass rule and
the `fleng.reading.v2:<user.id>` storage format are unchanged, so existing
drafts, results and best scores are restored as before.

Run `node --test scripts/test-reading.mjs` for content structure, grading and
restoration checks or `npm run frontend:test` for the existing frontend suite
plus Reading tests.
