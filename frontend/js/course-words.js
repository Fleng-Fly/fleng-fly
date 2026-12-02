import { addVocabulary, listCourses, listCourseWords } from './api.js';
import { el } from './layout.js';
import { t, tn } from './i18n.js';
import { requireSession } from './session.js';
import { describeApiError } from './errors.js';
import { mountWorkspace, setWorkspaceUser } from './workspace.js';

const $ = (id) => document.getElementById(id);
let courses = new Map(), words = [], request = 0, sessionReady = false;
const saved = new Set();
const PAGE_SIZE = 100, FETCH_SIZE = 1000;
let pageIndex = 0;
const normalizeSearch = (value) => value.normalize('NFKC').toLowerCase()
  .replace(/[’‘ʼ]/g, "'").trim().replace(/\s+/g, ' ');
const englishKeys = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const ukrainianKeys = 'йцукенгшщзхїфівапролджєячсмитьбю';

function alternateLayout(query) {
  const ukrainian = /[а-яіїєґ]/u.test(query);
  if (ukrainian === /[a-z]/.test(query)) return '';
  const [source, target] = ukrainian ? [ukrainianKeys, englishKeys] : [englishKeys, ukrainianKeys];
  return [...query].map((key) => target[source.indexOf(key)] ?? key).join('');
}

/** Display-only course title: drop a CEFR level the title repeats next to the level
 * badge ("A2 — Elementary" → "Elementary", "Vocabulary Workshop A2" → "Vocabulary Workshop"). */
export function courseDisplayTitle({ level, title }) {
  if (!level) return title;
  const code = level.replace(/[^\w]/g, '');
  const repeated = new RegExp(`^${code}\\b\\s*[—–:·|-]?\\s*|\\s*[—–:·|-]?\\s*\\b${code}$`, 'giu');
  return title.replace(repeated, '').trim() || title;
}

function searchWords(scoped, query) {
  const terms = query.split(' ');
  const exact = [], prefix = [], partial = [], context = [];
  for (const word of scoped) {
    const course = courses.get(word.courseId);
    const entries = [word.word, word.translation,
      ...word.translation.split(/[,;\/|\n](?![^()]*\))/u)].map(normalizeSearch).filter(Boolean);
    const lexical = entries.join(' ');
    const searchable = normalizeSearch([lexical, word.example, word.lessonTitle,
      course?.title, course?.level].join(' '));
    if (!terms.every((term) => searchable.includes(term))) continue;
    if (entries.includes(query)) exact.push(word);
    else if (entries.some((entry) => entry.startsWith(query))) prefix.push(word);
    else if (terms.every((term) => lexical.includes(term))) partial.push(word);
    else context.push(word);
  }
  return [...exact, ...prefix, ...partial, ...context];
}

function render() {
  const input = $('course-word-search');
  const query = normalizeSearch(input.value);
  $('course-word-clear').hidden = !input.value;
  const lessonId = $('word-lesson').value;
  const scoped = lessonId ? words.filter((word) => word.lessonId === lessonId) : words;
  let visible = query ? searchWords(scoped, query) : scoped;
  if (!visible.length && query) {
    const alternate = alternateLayout(query);
    if (alternate) visible = searchWords(scoped, alternate);
  }
  const loading = !$('course-words-loading').hidden;
  $('course-word-count').textContent = !visible.length && loading ? '' : tn('vocab.count', visible.length);
  const target = $('course-word-list');
  target.replaceChildren();
  if (!visible.length) {
    $('course-word-pager').hidden = true;
    if (!$('course-words-loading').hidden || !$('course-words-error').hidden) return;
    target.append(el('p', 'word-empty', query ? t('cw.noMatch') : t('cw.none')));
    return;
  }
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  pageIndex = Math.min(pageIndex, pages - 1);
  const pager = $('course-word-pager');
  pager.hidden = pages <= 1;
  $('course-word-page').textContent = t('cw.page', { page: pageIndex + 1, pages });
  $('course-word-prev').disabled = pageIndex === 0;
  $('course-word-next').disabled = pageIndex >= pages - 1;
  for (const word of visible.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE)) {
    const row = el('article', 'word-row course-word-row');
    const copy = el('div', 'word-copy');
    const course = courses.get(word.courseId);
    const meta = el('small', 'course-word-meta');
    if (course?.level) meta.append(el('span', 'course-word-level', course.level));
    meta.append(el('span', undefined, [course ? courseDisplayTitle(course) : t('cw.course'), word.lessonTitle].filter(Boolean).join(' · ')));
    copy.append(meta, el('h3', undefined, word.word), el('p', undefined, word.translation));
    if (word.example) copy.append(el('small', undefined, word.example));
    if (word.lessonSlug) {
      const link = el('a', 'dashboard-text-button', t('cw.openLesson', { lesson: word.lessonTitle || word.lessonSlug }));
      link.href = `/lesson?slug=${encodeURIComponent(word.lessonSlug)}`;
      copy.append(link);
    }
    const actions = el('div', 'word-row-actions');
    const save = el('button', 'lesson-button lesson-button-secondary', saved.has(word.id) ? t('cw.saved') : t('cw.save'));
    save.type = 'button'; save.disabled = saved.has(word.id);
    const practice = el('button', 'lesson-button lesson-button-primary', t('cw.savePractise'));
    practice.type = 'button';
    async function persist(startPractice) {
      save.disabled = practice.disabled = true;
      $('course-word-feedback').textContent = '';
      try {
        if (!saved.has(word.id)) {
          try { await addVocabulary({ word: word.word, translation: word.translation, example: word.example || '' }); }
          catch (error) { if (error.code !== 'WORD_EXISTS') throw error; }
        }
        saved.add(word.id);
        save.textContent = t('cw.saved');
        $('course-word-feedback').textContent = t('cw.ready');
        if (startPractice) location.assign(`/vocabulary?${new URLSearchParams({ mode: 'flashcards', word: word.word })}`);
      } catch (error) {
        $('course-word-feedback').textContent = describeApiError(error);
      } finally {
        save.disabled = saved.has(word.id); practice.disabled = false;
      }
    }
    save.addEventListener('click', () => persist(false));
    practice.addEventListener('click', () => persist(true));
    actions.append(save, practice); row.append(copy, actions); target.append(row);
  }
}

function fillLessons() {
  const select = $('word-lesson');
  const lessons = new Map(words.filter((word) => word.lessonId).map((word) => [word.lessonId, word.lessonTitle || word.lessonSlug]));
  select.replaceChildren(new Option(t('cw.allLessons'), ''), ...[...lessons].map(([id, title]) => new Option(title, id)));
  select.disabled = lessons.size === 0;
}

async function load() {
  const serial = ++request;
  pageIndex = 0;
  $('course-word-pager').hidden = true;
  words = [];
  $('word-lesson').value = '';
  $('word-lesson').disabled = true;
  $('course-words-loading').hidden = false;
  $('course-words-error').hidden = true;
  $('course-word-count').textContent = '';
  $('course-word-list').replaceChildren();
  try {
    if (!sessionReady) {
      const user = await requireSession({ throwOnUnavailable: true });
      if (!user || serial !== request) return;
      setWorkspaceUser(user);
      const catalog = await listCourses();
      if (serial !== request) return;
      courses = new Map(catalog.map((course) => [course.id, course]));
      $('word-course').replaceChildren(new Option(t('cw.allCourses'), ''), ...catalog.map((course) => new Option(`${course.level} · ${course.title}`, course.id)));
      sessionReady = true;
    }
    const courseId = $('word-course').value;
    for (let offset = 0; ; offset += FETCH_SIZE) {
      const page = await listCourseWords(courseId, offset, FETCH_SIZE);
      if (serial !== request) return;
      words.push(...page);
      if (page.length < FETCH_SIZE) break;
      if ($('course-word-search').value.trim()) render();
    }
    fillLessons();
    $('course-words-loading').hidden = true;
    render();
  } catch (error) {
    if (serial !== request) return;
    if (error.status === 401) { location.replace('/login'); return; }
    $('course-words-error-text').textContent = describeApiError(error);
    $('course-words-error').hidden = false;
  } finally {
    if (serial === request) $('course-words-loading').hidden = true;
  }
}

mountWorkspace('course-words');
$('word-course').addEventListener('change', load);
const resetPage = () => { pageIndex = 0; render(); };
$('word-lesson').addEventListener('change', resetPage);
$('course-word-search').addEventListener('input', resetPage);
$('course-word-prev').addEventListener('click', () => { pageIndex = Math.max(0, pageIndex - 1); render(); });
$('course-word-next').addEventListener('click', () => { pageIndex++; render(); });
$('course-word-clear').addEventListener('click', () => {
  const input = $('course-word-search');
  input.value = '';
  resetPage();
  input.focus();
});
$('course-words-retry').addEventListener('click', load);
load();
