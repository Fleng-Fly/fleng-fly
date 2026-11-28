import { el, mountHeader } from './layout.js';
import { t } from './i18n.js';

const SAMPLE_EXERCISES = [
  {
    prompt: 'I ___ happy to practise English every morning.',
    options: ['am', 'is', 'are'],
    correctIndex: 0,
    expKey: 'home.exQ1Exp',
    hintKey: 'home.exQ1Hint',
  },
  {
    prompt: '___ you ever been to London?',
    options: ['Did', 'Have', 'Were'],
    correctIndex: 1,
    expKey: 'home.exQ2Exp',
    hintKey: 'home.exQ2Hint',
  },
  {
    prompt: '___ help me carry these books, please?',
    options: ['Could you', 'Do you can', 'Are you'],
    correctIndex: 0,
    expKey: 'home.exQ3Exp',
    hintKey: 'home.exQ3Hint',
  },
];

const SAMPLE_CARDS = [
  {
    word: 'settle in',
    meaningKey: 'home.fcW1Meaning',
    example: '“Take a few days to settle in and meet the team.”',
  },
  {
    word: 'straightaway',
    meaningKey: 'home.fcW2Meaning',
    example: '“You see the result straightaway after checking an answer.”',
  },
  {
    word: 'momentum',
    meaningKey: 'home.fcW3Meaning',
    example: '“Ten minutes a day is enough to keep your momentum going.”',
  },
];

function initTabs() {
  const tabs = [...document.querySelectorAll('.showcase-tab[role="tab"]')];
  if (!tabs.length) return;

  function selectTab(target, moveFocus = false) {
    for (const tab of tabs) {
      const selected = tab === target;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panelId = tab.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (panel) panel.hidden = !selected;
    }
    if (moveFocus) target.focus();
  }

  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      let nextIndex = null;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabs.length - 1;
      if (nextIndex === null) return;
      event.preventDefault();
      selectTab(tabs[nextIndex], true);
    });
  }
}

function initExerciseDemo() {
  const promptEl = document.getElementById('demo-exercise-prompt');
  const optionsEl = document.getElementById('demo-exercise-options');
  const feedbackEl = document.getElementById('demo-exercise-feedback');
  const nextBtn = document.getElementById('demo-exercise-next');
  if (!promptEl || !optionsEl || !feedbackEl || !nextBtn) return () => {};

  let sampleIndex = 0;
  let selectedIndex = null;

  function render() {
    const sample = SAMPLE_EXERCISES[sampleIndex];
    promptEl.textContent = sample.prompt;
    optionsEl.textContent = '';

    sample.options.forEach((label, index) => {
      const btn = el('button', 'demo-option');
      btn.type = 'button';
      const isSelected = selectedIndex === index;
      const isCorrect = index === sample.correctIndex;
      if (isSelected) {
        btn.classList.add(isCorrect ? 'is-correct' : 'is-wrong');
      }
      btn.setAttribute('aria-pressed', String(isSelected));
      btn.append(el('span', undefined, label));
      if (isSelected) {
        btn.append(el('span', 'demo-option-tag', isCorrect ? '✓' : '✕'));
      }
      btn.addEventListener('click', () => {
        selectedIndex = index;
        render();
      });
      optionsEl.append(btn);
    });

    feedbackEl.textContent = '';
    feedbackEl.className = 'demo-feedback';
    if (selectedIndex === null) {
      feedbackEl.append(el('span', undefined, t('home.exSelectPrompt')));
      return;
    }
    const ok = selectedIndex === sample.correctIndex;
    feedbackEl.classList.add(ok ? 'is-ok' : 'is-bad');
    feedbackEl.append(
      el('strong', undefined, ok ? t('home.exCorrect') : t('home.exWrong')),
      el('span', undefined, t(ok ? sample.expKey : sample.hintKey)),
    );
  }

  nextBtn.addEventListener('click', () => {
    sampleIndex = (sampleIndex + 1) % SAMPLE_EXERCISES.length;
    selectedIndex = null;
    render();
  });

  render();
  return render;
}

function initFlashcardDemo() {
  const cardBtn = document.getElementById('demo-flashcard');
  const wordEl = document.getElementById('demo-fc-word');
  const meaningEl = document.getElementById('demo-fc-meaning');
  const exampleEl = document.getElementById('demo-fc-example');
  const counterEl = document.getElementById('demo-fc-counter');
  const prevBtn = document.getElementById('demo-fc-prev');
  const nextBtn = document.getElementById('demo-fc-next');
  if (!cardBtn || !wordEl || !meaningEl || !exampleEl || !counterEl || !prevBtn || !nextBtn) {
    return () => {};
  }

  const frontFace = cardBtn.querySelector('.flashcard-front');
  const backFace = cardBtn.querySelector('.flashcard-back');
  let cardIndex = 0;
  let flipped = false;

  function render() {
    const card = SAMPLE_CARDS[cardIndex];
    wordEl.textContent = card.word;
    meaningEl.textContent = t(card.meaningKey);
    exampleEl.textContent = card.example;
    counterEl.textContent = t('home.fcCounter', {
      current: cardIndex + 1,
      total: SAMPLE_CARDS.length,
    });
    cardBtn.classList.toggle('is-flipped', flipped);
    cardBtn.setAttribute('aria-pressed', String(flipped));
    if (frontFace) frontFace.setAttribute('aria-hidden', String(flipped));
    if (backFace) backFace.setAttribute('aria-hidden', String(!flipped));
  }

  cardBtn.addEventListener('click', () => {
    flipped = !flipped;
    render();
  });

  prevBtn.addEventListener('click', () => {
    cardIndex = (cardIndex - 1 + SAMPLE_CARDS.length) % SAMPLE_CARDS.length;
    flipped = false;
    render();
  });

  nextBtn.addEventListener('click', () => {
    cardIndex = (cardIndex + 1) % SAMPLE_CARDS.length;
    flipped = false;
    render();
  });

  render();
  return render;
}

function syncSignedInLinks(user) {
  if (!user) return;

  const swapPair = (containerId) => {
    const box = document.getElementById(containerId);
    if (!box) return;
    const links = box.querySelectorAll('a');
    if (links[0]) {
      links[0].href = '/dashboard.html';
      links[0].dataset.i18n = 'home.dashboardCta';
      links[0].textContent = t('home.dashboardCta');
    }
    if (links[1]) {
      links[1].href = '/courses.html';
      links[1].dataset.i18n = 'home.coursesCta';
      links[1].textContent = t('home.coursesCta');
    }
  };

  swapPair('hero-actions');
  swapPair('closing-cta-actions');
  swapPair('footer-account-links');

  for (const cta of document.querySelectorAll('.showcase-info a.btn')) {
    cta.href = '/dashboard.html';
    cta.dataset.i18n = 'home.dashboardCta';
    cta.textContent = t('home.dashboardCta');
  }
}

initTabs();
const refreshExercise = initExerciseDemo();
const refreshFlashcard = initFlashcardDemo();

const user = await mountHeader('home');
syncSignedInLinks(user);

window.addEventListener('fleng:language-changed', () => {
  refreshExercise();
  refreshFlashcard();
  syncSignedInLinks(user);
});
