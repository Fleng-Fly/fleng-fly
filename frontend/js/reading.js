import { READINGS, READING_LEVELS } from './reading-content.js';
import {
  gradeReading, restoreReading, PASS_SCORE, TEXT_SIZES, DEFAULT_TEXT_SIZE,
  restoreTextSize, stepTextSize, wordCount, readingMinutes, readingProgress,
} from './reading-state.js';
import { el } from './layout.js';
import { t, getLang, applyUserLanguage } from './i18n.js';
import { requireSession } from './session.js';
import { mountWorkspace, setWorkspaceUser } from './workspace.js';
import { catalogMessage } from './catalog-ui.js';
import { describeApiError } from './errors.js';

const $ = id => document.getElementById(id);
const catalog = $('reading-catalog');
const player = $('reading-player');
const search = $('reading-search');
const pageHeading = document.querySelector('.dashboard-page-heading');
// Per-browser display preference, like the AI chat size (fleng.ai.size.v1).
const TEXT_SIZE_KEY = 'fleng.reading.textSize.v1';
let detachReader = null;
let level = 'All';
let storageKey = null;
let progress = Object.create(null);
let ready = false;
let loading = false;
let storageFailed = false;

function button(label, action, className = 'catalog-button') {
  const node = el('button', className, label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}
function stateFor(reading) { return restoreReading(reading, progress[reading.id]); }
function store(reading, state) {
  progress[reading.id] = state;
  try { window.localStorage.setItem(storageKey, JSON.stringify(progress)); }
  catch { storageFailed = true; $('reading-storage-warning').hidden = false; }
}
function heading(reading) {
  const title = el('h2', undefined, reading.title);
  title.lang = 'en';
  return title;
}
function showCatalog() {
  const filters = $('reading-filters');
  filters.replaceChildren();
  for (const value of ['All', ...READING_LEVELS]) {
    const filter = button(value === 'All' ? t('courses.all') : value, () => {
      level = value;
      showCatalog();
      filters.querySelector('[aria-pressed="true"]')?.focus();
    }, '');
    filter.setAttribute('aria-pressed', String(level === value));
    filters.append(filter);
  }
  const query = search.value.trim().toLocaleLowerCase();
  const results = READINGS.filter(reading => (level === 'All' || reading.level === level) &&
    `${reading.title} ${reading.titleUk} ${reading.paragraphs.join(' ')}`.toLocaleLowerCase().includes(query));
  const passed = READINGS.filter(reading => (stateFor(reading).best ?? 0) >= PASS_SCORE).length;
  $('reading-count').textContent = t('reading.count', { count: results.length, passed, total: READINGS.length });
  const grid = $('reading-grid');
  grid.replaceChildren();
  if (!results.length) catalogMessage(grid, t('reading.empty'), t('reading.emptyDetail'));
  for (const reading of results) {
    const state = stateFor(reading);
    const card = el('article', 'catalog-panel catalog-card');
    const meta = el('div', 'catalog-card-meta');
    meta.append(el('span', 'catalog-badge', reading.level));
    if (state.best !== null) meta.append(el('span', 'catalog-status', t('reading.best', { score: state.best, total: reading.questions.length })));
    card.append(meta, heading(reading));
    if (getLang() === 'uk') card.append(el('p', 'catalog-description', reading.titleUk));
    card.append(el('p', 'catalog-description', t('reading.details', { words: wordCount(reading), total: reading.questions.length })));
    const link = el('a', 'catalog-button', state.finished ? t('reading.results') : state.answers.some(x => x !== null) ? t('reading.resume') : t('reading.open'));
    link.href = `/reading?text=${reading.id}`;
    card.append(link);
    grid.append(card);
  }
}
function testLink(label, className) {
  const link = el('a', className, label);
  link.href = '#reading-test';
  return link;
}
function textSizeControls(article, onChange) {
  let size = DEFAULT_TEXT_SIZE;
  try { size = restoreTextSize(window.localStorage.getItem(TEXT_SIZE_KEY)); } catch { /* Optional preference. */ }
  const group = el('div', 'reading-size');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', t('reading.textSize'));
  const control = (label, text, action) => {
    const node = button(text, () => { if (node.getAttribute('aria-disabled') !== 'true') action(); }, 'reading-size-button');
    node.dataset.label = label;
    return node;
  };
  const smaller = control('reading.textSmaller', 'A−', () => apply(stepTextSize(size, -1), true));
  const reset = control('reading.textReset', '', () => apply(DEFAULT_TEXT_SIZE, true));
  const larger = control('reading.textLarger', 'A+', () => apply(stepTextSize(size, 1), true));
  // aria-disabled (not disabled) keeps keyboard focus on a button that reaches its limit.
  function apply(value, persist) {
    size = value;
    article.style.setProperty('--reading-scale', String(size / 100));
    reset.textContent = `${size}%`;
    for (const node of [smaller, reset, larger]) node.setAttribute('aria-label', t(node.dataset.label, { percent: size }));
    smaller.setAttribute('aria-disabled', String(size === TEXT_SIZES[0]));
    larger.setAttribute('aria-disabled', String(size === TEXT_SIZES.at(-1)));
    reset.setAttribute('aria-disabled', String(size === DEFAULT_TEXT_SIZE));
    if (persist) {
      try { window.localStorage.setItem(TEXT_SIZE_KEY, String(size)); } catch { /* Optional preference. */ }
      onChange();
    }
  }
  apply(size, false);
  group.append(smaller, reset, larger);
  return group;
}
function readerArticle(reading, state) {
  const started = state.answers.some(value => value !== null);
  const action = state.finished ? t('reading.results') : started ? t('reading.resume') : t('reading.startTest');
  const article = el('article', 'reading-article');
  article.setAttribute('aria-labelledby', 'reading-title');
  const header = el('header', 'reading-header');
  const meta = el('p', 'reading-meta');
  meta.append(el('span', 'catalog-badge', reading.level),
    el('span', undefined, `${t('reading.minutes', { count: readingMinutes(reading) })} · ${t('reading.details', { words: wordCount(reading), total: reading.questions.length })}`));
  const title = el('h1', 'reading-title', reading.title);
  title.id = 'reading-title';
  title.lang = 'en';
  const subtitle = el('p', 'reading-subtitle', reading.titleUk);
  subtitle.lang = 'uk';
  const progressBar = el('div', 'reading-progress');
  progressBar.setAttribute('aria-hidden', 'true');
  const fill = el('span');
  progressBar.append(fill);
  const body = el('div', 'reading-body');
  body.lang = 'en';
  for (const text of reading.paragraphs) body.append(el('p', undefined, text));
  const end = el('div', 'reading-end');
  const endCopy = el('div');
  endCopy.append(el('p', 'reading-end-title', t('reading.endTitle')),
    el('p', 'reading-end-detail', `${t('reading.endDetail', { total: reading.questions.length })} ${t('reading.passRule')}`));
  end.append(endCopy, testLink(action, 'lesson-button lesson-button-primary'));
  const controller = new AbortController();
  let frame = 0;
  const paint = () => {
    frame = 0;
    const rect = body.getBoundingClientRect();
    fill.style.transform = `scaleX(${readingProgress(rect.top, rect.height, window.innerHeight)})`;
  };
  const schedule = () => { if (!frame) frame = window.requestAnimationFrame(paint); };
  const toolbar = el('div', 'reading-toolbar');
  toolbar.append(testLink(t('reading.jumpToTest'), 'reading-jump'), textSizeControls(article, schedule));
  header.append(meta, title, subtitle, toolbar);
  article.append(header, progressBar, body, end);
  window.addEventListener('scroll', schedule, { passive: true, signal: controller.signal });
  window.addEventListener('resize', schedule, { signal: controller.signal });
  schedule();
  detachReader = () => { controller.abort(); if (frame) window.cancelAnimationFrame(frame); };
  return article;
}
function showReading(reading) {
  detachReader?.();
  catalog.hidden = true;
  pageHeading.hidden = true;
  player.classList.add('is-reader');
  const state = stateFor(reading);
  player.replaceChildren();
  const back = el('a', 'catalog-back', t('reading.back'));
  back.href = '/reading';
  player.append(back);
  if (storageFailed) player.append(el('p', 'lesson-fine-print', t('reading.storageWarning')));
  player.append(readerArticle(reading, state));
  const section = el('section', 'catalog-lessons');
  section.id = 'reading-test';
  section.tabIndex = -1;
  section.append(el('h2', undefined, state.finished ? t('reading.results') : t('reading.test')));
  const summary = el('div', 'catalog-panel');
  const status = el('p', 'dashboard-muted');
  status.setAttribute('role', 'status');
  const track = el('div', 'catalog-track');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', t('reading.test'));
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', String(reading.questions.length));
  const fill = el('span', 'catalog-fill');
  track.append(fill);
  summary.append(status, track);
  section.append(summary);
  const form = el('form', 'lesson-answer-form');
  const list = el('div', 'catalog-lesson-list');
  const submit = el('button', 'lesson-button lesson-button-primary', t('reading.submit'));
  submit.type = 'submit';
  const update = () => {
    const answered = state.answers.filter(value => value !== null).length;
    track.setAttribute('aria-valuenow', String(answered));
    fill.style.width = `${answered / reading.questions.length * 100}%`;
    status.textContent = t('reading.answered', { answered, total: reading.questions.length });
    submit.disabled = answered !== reading.questions.length;
  };
  for (const [index, question] of reading.questions.entries()) {
    const card = el('section', 'lesson-card lesson-question');
    const field = el('fieldset');
    field.disabled = state.finished;
    const legend = el('legend', 'lesson-question-meta', `${index + 1}. ${t(question.type === 'true_false' ? 'reading.trueFalse' : 'reading.choice')}`);
    field.append(legend);
    const prompt = el('h2', undefined, question.prompt);
    prompt.id = `reading-question-${index}`;
    prompt.lang = 'en';
    field.setAttribute('aria-describedby', prompt.id);
    field.append(prompt);
    const options = el('div', 'lesson-options');
    for (const [optionIndex, text] of question.options.entries()) {
      const label = el('label', 'lesson-option');
      if (state.finished && optionIndex === question.answer) label.classList.add('is-correct');
      else if (state.finished && optionIndex === state.answers[index]) label.classList.add('is-incorrect');
      const input = el('input');
      input.type = 'radio';
      input.name = `question-${index}`;
      input.value = String(optionIndex);
      input.checked = state.answers[index] === optionIndex;
      input.addEventListener('change', () => {
        if (state.finished) return;
        state.answers[index] = optionIndex;
        store(reading, state);
        update();
      });
      const option = el('span', 'lesson-option-text', text);
      option.lang = 'en';
      label.append(input, option);
      options.append(label);
    }
    field.append(options);
    card.append(field);
    if (state.finished) {
      const correct = state.answers[index] === question.answer;
      const feedback = el('div', `lesson-feedback ${correct ? 'is-correct' : 'is-incorrect'}`);
      feedback.append(el('strong', undefined, t(correct ? 'reading.correct' : 'reading.incorrect')),
        el('p', undefined, t('reading.answer', { answer: question.options[question.answer] })));
      const evidence = el('p', undefined, question.evidence);
      evidence.lang = 'en';
      feedback.append(el('strong', undefined, t('reading.evidence')), evidence);
      card.append(feedback);
    }
    list.append(card);
  }
  form.append(list);
  const actions = el('div', 'lesson-question-navigation');
  if (state.finished) {
    const grade = gradeReading(reading, state.answers);
    const result = el('div', `lesson-feedback ${grade.passed ? 'is-correct' : 'is-incorrect'}`);
    result.setAttribute('role', 'status');
    result.append(el('strong', undefined, t('reading.score', { score: grade.score, total: grade.total })),
      el('p', undefined, t(grade.passed ? 'reading.passed' : 'reading.notPassed')));
    summary.append(result);
    actions.append(button(t('reading.retry'), () => {
      store(reading, { answers: reading.questions.map(() => null), finished: false, best: state.best });
      showReading(reading);
      player.querySelector('a').focus();
    }, 'lesson-button lesson-button-secondary'));
    const next = READINGS[READINGS.indexOf(reading) + 1];
    if (next) {
      const link = el('a', 'lesson-button lesson-button-primary', t('reading.next'));
      link.href = `/reading?text=${next.id}`;
      actions.append(link);
    }
  } else {
    actions.append(el('span', undefined, t('reading.passRule')), submit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const grade = gradeReading(reading, state.answers);
      if (!grade.complete || state.finished) return;
      state.finished = true;
      state.best = Math.max(state.best ?? 0, grade.score);
      store(reading, state);
      showReading(reading);
      const result = player.querySelector('[role="status"].lesson-feedback');
      result.tabIndex = -1;
      result.focus();
    });
  }
  form.append(actions);
  section.append(form);
  player.append(section);
  update();
}
function render() {
  if (!ready) return;
  const id = new URLSearchParams(window.location.search).get('text');
  const reading = READINGS.find(item => item.id === id);
  if (reading) showReading(reading);
  else {
    detachReader?.();
    detachReader = null;
    pageHeading.hidden = false;
    player.classList.remove('is-reader');
    player.replaceChildren();
    catalog.hidden = false;
    if (id) catalogMessage(player, t('reading.notFound'), t('reading.emptyDetail'));
    showCatalog();
  }
}
async function init() {
  if (loading) return;
  loading = true;
  ready = false;
  catalog.hidden = true;
  player.setAttribute('aria-busy', 'true');
  catalogMessage(player, t('reading.loading'), '');
  try {
    const user = await requireSession({ throwOnUnavailable: true });
    if (!user) return;
    await applyUserLanguage(user);
    setWorkspaceUser(user);
    storageKey = `fleng.reading.v2:${user.id}`;
    storageFailed = false;
    progress = Object.create(null);
    try {
      const raw = JSON.parse(window.localStorage.getItem(storageKey) || '{}');
      for (const reading of READINGS) if (raw && Object.hasOwn(raw, reading.id)) progress[reading.id] = restoreReading(reading, raw[reading.id]);
    } catch { storageFailed = true; }
    $('reading-storage-warning').hidden = !storageFailed;
    ready = true;
    render();
  } catch (error) {
    catalogMessage(player, t('reading.loadFailed'), describeApiError(error), init);
  } finally {
    loading = false;
    player.setAttribute('aria-busy', 'false');
  }
}
mountWorkspace('reading');
search.addEventListener('input', showCatalog);
window.addEventListener('fleng:language-changed', render);
window.addEventListener('pageshow', event => { if (event.persisted) init(); });
init();
