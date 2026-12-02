import { READINGS, READING_LEVELS } from './reading-content.js';
import {
  gradeReading, restoreReading, PASS_SCORE, TEXT_SIZES, DEFAULT_TEXT_SIZE,
  restoreTextSize, stepTextSize, wordCount, readingMinutes, readingProgress,
  currentParagraph, paragraphLabel, questionStatus, testActionKey,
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
const OPTION_KEYS = 'ABCDEFGH';
function link(label, href, className) {
  const node = el('a', className, label);
  node.href = href;
  return node;
}
function textSizeControls(target, onChange) {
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
    target.style.setProperty('--reading-scale', String(size / 100));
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

// Article header: way back, level and facts, then the English title with its translation.
function readerHeader(reading) {
  const header = el('header', 'reading-header');
  const meta = el('p', 'reading-meta');
  meta.append(
    el('span', 'reading-level', reading.level),
    el('span', 'reading-fact', t('reading.minutes', { count: readingMinutes(reading) })),
    el('span', 'reading-fact', t('reading.wordsCount', { count: wordCount(reading) })),
    el('span', 'reading-fact', t('reading.questionsCount', { count: reading.questions.length })),
  );
  const title = el('h1', 'reading-title', reading.title);
  title.id = 'reading-title';
  title.lang = 'en';
  const subtitle = el('p', 'reading-subtitle', reading.titleUk);
  subtitle.lang = 'uk';
  header.append(link(t('reading.back'), '/reading', 'reading-back'), meta, title, subtitle);
  if (storageFailed) header.append(el('p', 'reading-notice', t('reading.storageWarning')));
  return header;
}

// Side panel: reading progress and text size, the passage's paragraphs, and the test.
// On narrow screens CSS keeps only the progress, size and test link as a compact block.
function readerAside(reading, state, scaleTarget, onResize) {
  const total = reading.questions.length;
  const aside = el('aside', 'reading-aside');
  aside.setAttribute('aria-label', t('reading.tools'));

  const progressSection = el('section', 'reading-aside-section reading-aside-progress');
  const progressRow = el('div', 'reading-aside-row');
  const percent = el('span', 'reading-percent', '0%');
  progressRow.append(el('h2', 'reading-aside-title', t('reading.progress')), percent);
  const meter = el('div', 'reading-meter');
  meter.setAttribute('aria-hidden', 'true');
  const meterFill = el('span');
  meter.append(meterFill);
  const position = el('p', 'reading-position');
  const sizeRow = el('div', 'reading-aside-row reading-size-row');
  sizeRow.append(el('span', 'reading-aside-label', t('reading.textSize')), textSizeControls(scaleTarget, onResize));
  progressSection.append(progressRow, meter, position, sizeRow);

  const contents = el('nav', 'reading-aside-section reading-contents');
  const contentsTitle = el('h2', 'reading-aside-title', t('reading.contents'));
  contentsTitle.id = 'reading-contents-title';
  contents.setAttribute('aria-labelledby', contentsTitle.id);
  const contentsList = el('ol', 'reading-contents-list');
  const contentLinks = reading.paragraphs.map((text, index) => {
    const item = el('li');
    const anchor = link(paragraphLabel(text), `#reading-p-${index + 1}`);
    anchor.lang = 'en';
    item.append(anchor);
    contentsList.append(item);
    return anchor;
  });
  contents.append(contentsTitle, contentsList);

  const testSection = el('section', 'reading-aside-section reading-aside-test');
  const trueFalse = reading.questions.filter(question => question.type === 'true_false').length;
  const map = el('ol', 'reading-map');
  map.setAttribute('aria-label', t('reading.questionMap'));
  const mapLinks = reading.questions.map((_, index) => {
    const item = el('li');
    const anchor = link(String(index + 1), `#reading-q-${index + 1}`, 'reading-map-item');
    item.append(anchor);
    map.append(item);
    return anchor;
  });
  const status = el('p', 'reading-aside-status');
  const testLink = link(t(testActionKey(state)), '#reading-test', 'lesson-button lesson-button-primary reading-test-link');
  testSection.append(
    el('h2', 'reading-aside-title', t('reading.test')),
    el('p', 'reading-aside-note', t('reading.testBreakdown', { choice: total - trueFalse, trueFalse })),
    el('p', 'reading-aside-note', t('reading.passRule')),
    map,
    status,
    testLink,
  );
  aside.append(progressSection, contents, testSection);

  let shownPercent = -1;
  let shownParagraph = -1;
  return {
    aside,
    setProgress(ratio, paragraph) {
      const value = Math.round(ratio * 100);
      meterFill.style.transform = `scaleX(${ratio})`;
      if (value !== shownPercent) {
        shownPercent = value;
        percent.textContent = `${value}%`;
      }
      if (paragraph !== shownParagraph) {
        contentLinks[shownParagraph]?.removeAttribute('aria-current');
        contentLinks[paragraph]?.setAttribute('aria-current', 'location');
        shownParagraph = paragraph;
        position.textContent = t('reading.paragraphPosition', { current: paragraph + 1, total: reading.paragraphs.length });
      }
    },
    setAnswers() {
      for (const [index, anchor] of mapLinks.entries()) {
        const value = questionStatus(reading, state, index);
        anchor.dataset.status = value;
        anchor.setAttribute('aria-label', t(`reading.map.${value}`, { number: index + 1 }));
      }
      // The first answer turns "Start the test" into "Continue reading test" without a re-render.
      testLink.textContent = t(testActionKey(state));
      const answered = state.answers.filter(value => value !== null).length;
      if (state.finished) {
        const grade = gradeReading(reading, state.answers);
        status.textContent = t('reading.score', { score: grade.score, total });
      } else {
        status.textContent = t('reading.answered', { answered, total });
        if (state.best !== null) status.textContent += ` · ${t('reading.best', { score: state.best, total })}`;
      }
    },
  };
}

function questionCard(reading, state, index, onAnswer) {
  const question = reading.questions[index];
  const status = questionStatus(reading, state, index);
  const card = el('li', 'reading-question');
  card.id = `reading-q-${index + 1}`;
  if (state.finished) card.dataset.status = status;
  const field = el('fieldset');
  field.disabled = state.finished;
  const legend = el('legend', 'reading-question-head');
  // The space keeps "1 Choose one answer" apart for screen readers; flex gap spaces it visually.
  legend.append(el('span', 'reading-question-number', String(index + 1)), ' ',
    el('span', 'reading-question-type', t(question.type === 'true_false' ? 'reading.trueFalse' : 'reading.choice')));
  const prompt = el('p', 'reading-question-prompt', question.prompt);
  prompt.id = `reading-question-${index}`;
  prompt.lang = 'en';
  field.setAttribute('aria-describedby', prompt.id);
  const options = el('div', `reading-options${question.type === 'true_false' ? ' is-binary' : ''}`);
  for (const [optionIndex, text] of question.options.entries()) {
    const label = el('label', 'reading-option');
    if (state.finished && optionIndex === question.answer) label.classList.add('is-correct');
    else if (state.finished && optionIndex === state.answers[index]) label.classList.add('is-incorrect');
    const input = el('input');
    input.type = 'radio';
    input.name = `question-${index}`;
    input.value = String(optionIndex);
    input.checked = state.answers[index] === optionIndex;
    input.addEventListener('change', () => onAnswer(index, optionIndex));
    const key = el('span', 'reading-option-key', OPTION_KEYS[optionIndex] ?? String(optionIndex + 1));
    key.setAttribute('aria-hidden', 'true');
    const option = el('span', 'reading-option-text', text);
    option.lang = 'en';
    label.append(input, key, option);
    options.append(label);
  }
  field.append(legend, prompt, options);
  card.append(field);
  if (state.finished) {
    const correct = status === 'correct';
    const feedback = el('div', `reading-feedback ${correct ? 'is-correct' : 'is-incorrect'}`);
    const verdict = el('p', 'reading-feedback-verdict');
    verdict.append(el('strong', undefined, t(correct ? 'reading.correct' : 'reading.incorrect')));
    if (!correct) verdict.append(' ', el('span', undefined, t('reading.answer', { answer: question.options[question.answer] })));
    const evidence = el('blockquote', 'reading-evidence');
    const quote = el('p', undefined, question.evidence);
    quote.lang = 'en';
    evidence.append(el('span', 'reading-evidence-label', t('reading.evidence')), quote);
    feedback.append(verdict, evidence);
    card.append(feedback);
  }
  return card;
}

// The comprehension test: the second stage of the same workspace, below the passage.
function readerQuiz(reading, state, sidebar) {
  const total = reading.questions.length;
  const section = el('section', `reading-quiz${state.finished ? ' is-finished' : ''}`);
  section.id = 'reading-test';
  section.tabIndex = -1;
  const header = el('header', 'reading-quiz-header');
  if (!state.finished) header.append(el('p', 'reading-quiz-eyebrow', t('reading.endTitle')));
  const title = el('h2', 'reading-quiz-title', state.finished ? t('reading.results') : t('reading.test'));
  title.id = 'reading-test-title';
  section.setAttribute('aria-labelledby', title.id);
  header.append(title, el('p', 'reading-quiz-intro', `${t('reading.endDetail', { total })} ${t('reading.passRule')}`));
  section.append(header);

  if (state.finished) {
    const grade = gradeReading(reading, state.answers);
    const result = el('div', `reading-result ${grade.passed ? 'is-passed' : 'is-failed'}`);
    result.setAttribute('role', 'status');
    const score = el('p', 'reading-result-score');
    score.append(el('strong', undefined, `${grade.score}/${grade.total}`));
    const copy = el('div', 'reading-result-copy');
    copy.append(el('p', 'reading-result-title', t('reading.score', { score: grade.score, total: grade.total })),
      el('p', 'reading-result-detail', t(grade.passed ? 'reading.passed' : 'reading.notPassed')));
    result.append(score, copy);
    section.append(result);
  }

  const form = el('form', 'reading-quiz-form');
  const list = el('ol', 'reading-questions');
  const footer = el('div', 'reading-quiz-footer');
  const progressText = el('p', 'reading-quiz-progress');
  progressText.setAttribute('role', 'status');
  const track = el('div', 'reading-quiz-track');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', t('reading.test'));
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', String(total));
  const fill = el('span');
  track.append(fill);
  const submit = el('button', 'lesson-button lesson-button-primary', t('reading.submit'));
  submit.type = 'submit';
  const update = () => {
    const answered = state.answers.filter(value => value !== null).length;
    track.setAttribute('aria-valuenow', String(answered));
    fill.style.transform = `scaleX(${answered / total})`;
    progressText.textContent = t('reading.answered', { answered, total });
    submit.disabled = answered !== total;
    sidebar.setAnswers();
  };
  const onAnswer = (index, optionIndex) => {
    if (state.finished) return;
    state.answers[index] = optionIndex;
    store(reading, state);
    update();
  };
  for (const index of reading.questions.keys()) list.append(questionCard(reading, state, index, onAnswer));
  form.append(list);

  if (state.finished) {
    const actions = el('div', 'reading-quiz-actions');
    actions.append(button(t('reading.retry'), () => {
      store(reading, { answers: reading.questions.map(() => null), finished: false, best: state.best });
      showReading(reading);
      player.querySelector('a').focus();
    }, 'lesson-button lesson-button-secondary'));
    const next = READINGS[READINGS.indexOf(reading) + 1];
    if (next) actions.append(link(t('reading.next'), `/reading?text=${next.id}`, 'lesson-button lesson-button-primary'));
    footer.append(actions);
  } else {
    const summary = el('div', 'reading-quiz-summary');
    summary.append(progressText, track);
    footer.append(summary, submit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const grade = gradeReading(reading, state.answers);
      if (!grade.complete || state.finished) return;
      state.finished = true;
      state.best = Math.max(state.best ?? 0, grade.score);
      store(reading, state);
      showReading(reading);
      const result = player.querySelector('.reading-result');
      result.tabIndex = -1;
      result.focus();
    });
  }
  form.append(footer);
  section.append(form, el('p', 'reading-local', t('reading.local')));
  return { section, update };
}

function showReading(reading) {
  detachReader?.();
  catalog.hidden = true;
  pageHeading.hidden = true;
  player.classList.add('is-reader');
  const state = stateFor(reading);
  const workspace = el('article', 'reading-workspace');
  workspace.setAttribute('aria-labelledby', 'reading-title');
  const controller = new AbortController();
  let frame = 0;
  const schedule = () => { if (!frame) frame = window.requestAnimationFrame(paint); };
  const sidebar = readerAside(reading, state, workspace, schedule);

  // A slim line keeps reading progress visible on narrow screens, where the panel scrolls away.
  const topline = el('div', 'reading-topline');
  topline.setAttribute('aria-hidden', 'true');
  const toplineFill = el('span');
  topline.append(toplineFill);
  const body = el('div', 'reading-body');
  body.lang = 'en';
  const paragraphs = reading.paragraphs.map((text, index) => {
    const paragraph = el('p', undefined, text);
    paragraph.id = `reading-p-${index + 1}`;
    body.append(paragraph);
    return paragraph;
  });
  const quiz = readerQuiz(reading, state, sidebar);
  workspace.append(readerHeader(reading), sidebar.aside, topline, body, quiz.section);

  function paint() {
    frame = 0;
    const rect = body.getBoundingClientRect();
    const ratio = readingProgress(rect.top, rect.height, window.innerHeight);
    toplineFill.style.transform = `scaleX(${ratio})`;
    const line = window.innerHeight * 0.35;
    sidebar.setProgress(ratio, currentParagraph(paragraphs.map(node => node.getBoundingClientRect().top), line));
  }
  player.replaceChildren(workspace);
  quiz.update();
  window.addEventListener('scroll', schedule, { passive: true, signal: controller.signal });
  window.addEventListener('resize', schedule, { signal: controller.signal });
  schedule();
  detachReader = () => { controller.abort(); if (frame) window.cancelAnimationFrame(frame); };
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
