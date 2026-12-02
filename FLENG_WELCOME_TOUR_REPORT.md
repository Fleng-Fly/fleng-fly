# Fleng English — Welcome Tour

## Реалізація

- Перший візит на публічну сторінку пропонує короткий гостьовий тур. Перший вхід
  до акаунта пропонує повний тур із 18 кроків на реальних сторінках Fleng.
- Маршрут охоплює Dashboard, щоденні цілі, курси, уроки, Course Words, My Words,
  тести словника, Reading, Placement Test, Fleng AI, Progress і досягнення,
  Leaderboard, профіль та Settings. Курс і урок беруться з опублікованого каталогу.
- Тур підсвічує поточний елемент, прокручує сторінку, показує стрілку й прогрес.
  Next і Back пересувають тур між сторінками. Close, Escape та Skip Tour
  закривають його. Недоступний елемент автоматично пропускається.
- Підказки, кнопки та доступні назви локалізовані українською й англійською.
  На завершенні є конфеті, зірки й переходи до навчання. Для
  `prefers-reduced-motion` рух вимикається.
- Гостьовий стан зберігається в `localStorage`, стан учня — у профілі.
  Перезавантаження посеред туру відновлює крок у тій самій вкладці.
  Settings → Restart Tutorial запускає тур знову.
- Перегляд уроку чи тесту в турі не створює запису про початок уроку і не
  зберігає чернетку тесту. У Settings показано вибір мови й наявні дії з
  акаунтом. Перемикача теми в поточному інтерфейсі немає.

## Змінені файли

| Область | Файли |
| --- | --- |
| Модуль та оформлення | `frontend/js/welcome-tour.js`, `frontend/js/welcome-tour-steps.js`, `frontend/css/welcome-tour.css`, `frontend/css/app.css` |
| Підключення та локалізація | `frontend/index.html`, `frontend/settings.html`, `frontend/js/home.js`, `frontend/js/workspace.js`, `frontend/js/api.js`, `frontend/js/lesson.js`, `frontend/js/vocabulary.js`, `frontend/js/i18n/en.js`, `frontend/js/i18n/uk.js` |
| Профіль і міграція | `backend/app/db/models.py`, `backend/app/modules/users/schemas.py`, `backend/app/modules/users/service.py`, `backend/alembic/versions/20261202_1200_welcome_tour.py` |
| Backend-тести | У `backend/tests/`: `test_users.py`, `test_a0_migration.py`, `test_letter_tiles_migration.py`, `test_postgres_dictionary.py`, `test_postgres_migrations.py`, `test_production_sqlite.py`, `test_sqlite_local.py` |
| Браузерні тести | У `e2e/`: `welcome-tour.spec.mjs`, `fixtures.mjs`, `integration-ux.spec.mjs`, `learning-experience.spec.mjs`, `learning-journey.spec.mjs`, `lesson-test-flow.spec.mjs`, `mixed-practice.spec.mjs`, `placement.spec.mjs`, `session-refresh.spec.mjs`, `universal-completion.spec.mjs`, `visible-changes.spec.mjs` |
| Документація | `docs/api.md`, `docs/03-backend/api-schemas.md`, `docs/04-frontend/state-management.md`, `docs/05-database/schema.md`, `project-map/api-map.md`, `project-map/modules.md`, `plans/frontend-plan.md` і цей звіт |

## Розгортання

Для робочої БД потрібна міграція Alembic `20261202_1200`. Під час реалізації
міграцію запускали тільки на тимчасових тестових SQLite.

## Перевірки

| Перевірка | Результат |
| --- | --- |
| Chromium E2E | 56 пройшли. Тур перевірено від першого входу до завершення всіх кроків, включно з повторним входом в іншому контексті браузера, перезапуском через Settings, переходами в обидва боки, перезавантаженням та пропуском прихованої цілі. |
| Мобільний інтерфейс і доступність | Повний тур пройшов при 390 × 700 із `prefers-reduced-motion`. Перевірено межі діалогів, клавіатурний фокус, Escape, українські й англійські підказки. Помилок JavaScript у сценарії повного туру не зафіксовано. |
| Навчальні регресії | Браузерні перевірки уроків, XP, Placement і словникових тестів пройшли. Під час туру мережевих записів про навчання й чернетки тесту не було. |
| Frontend unit | 129 пройшли, включно з перевіркою словників EN/UK. |
| Повний pytest | 2567 пройшли, 34 пропущено. Єдине падіння у першому прогоні було в перевірці історичної міграції A0. Після виправлення вона пройшла в цільовому прогоні нижче. |
| Профіль і міграції | У цільовому прогоні pytest 25 пройшли, 6 пропущено. SQLite migration smoke, повторна міграція, перевірка відповідності ORM та генерація PostgreSQL SQL пройшли. |
| Статичні перевірки | Ruff, mypy, pinned dependencies, PWA, контракти документації та перевірки навчального контенту пройшли. |

Під час саморев’ю перевірено маршрути, очікування цілей, відновлення стану,
фокус і відсутність автоматичних навчальних записів.

Живий PostgreSQL і `actionlint` не запускалися локально через відсутність
тестового PostgreSQL і Docker. Перевірка Chromium виконувалася на тимчасовій
SQLite. Після проходження тестів сервер завершено вручну через зависання
Playwright на етапі очищення в цьому середовищі Windows.
