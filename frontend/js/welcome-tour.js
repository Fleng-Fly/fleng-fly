import { updateCurrentUser } from './api.js';
import { t } from './i18n.js';
import { el } from './layout.js';
import { accountSteps, coursesRoute, guestSteps, learningRoute } from './welcome-tour-steps.js';

const VERSION = 1;
const PREFIX = 'fleng.welcome-tour';
const HANDOFF = `${PREFIX}.handoff`;
const CONTINUATION = 'flengWelcomeTour';
const route = () => (location.pathname === '/' ? '/index.html' : location.pathname) + location.search;
const motionReduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function read(storage, key) {
  try { return JSON.parse(window[storage].getItem(key)); } catch { return null; }
}

function write(storage, key, value) {
  try {
    if (value === null) window[storage].removeItem(key);
    else window[storage].setItem(key, JSON.stringify(value));
  } catch { /* An unavailable storage area does not block the tour. */ }
}

function sameState(a, b) {
  return a?.version === b?.version && a?.status === b?.status && a?.step === b?.step;
}

function matchingMarker(key, state) {
  const handoff = read('sessionStorage', HANDOFF);
  const marker = handoff?.key === key && handoff.url === route()
    ? handoff : history.state?.[CONTINUATION];
  if (state?.version === VERSION && state.status === 'active'
    && marker?.key === key && marker.url === route() && marker.step === state.step) return marker;
  return null;
}

function pendingState(key, confirmed) {
  const pending = read('localStorage', key);
  return pending && sameState(pending.base, confirmed) && !sameState(pending.state, confirmed)
    ? pending.state : null;
}

/** Learning players can load their regular interface without starting an attempt for the tour. */
export function isWelcomeTourVisit(user) {
  const key = `${PREFIX}:${user.id}`;
  const confirmed = user.welcomeTour ?? null;
  return Boolean(matchingMarker(key, pendingState(key, confirmed) ?? confirmed));
}

function visible(node) {
  return node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible';
}

function waitForTarget(selector, signal) {
  return new Promise((resolve) => {
    const observer = new MutationObserver(find);
    const timer = setTimeout(() => finish(null), 3500);
    function finish(target) {
      observer.disconnect();
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      resolve(target);
    }
    function cancel() { finish(null); }
    function find() {
      const target = [...document.querySelectorAll(selector)].find(visible);
      if (target) finish(target);
    }
    observer.observe(document.body, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['hidden', 'class', 'style', 'disabled', 'aria-busy'],
    });
    signal.addEventListener('abort', cancel, { once: true });
    find();
  });
}

let controller;

export function mountWelcomeTour(user = null) {
  const key = `${PREFIX}:${user?.id ?? 'guest'}`;
  if (controller?.key === key) return;
  controller?.dispose();
  controller = createTour(key, user);
}

function createTour(key, user) {
  const steps = user ? accountSteps : guestSteps;
  const events = new AbortController();
  const { signal } = events;
  const destinations = new Map();
  let confirmed = user?.welcomeTour ?? null;
  const pending = user && pendingState(key, confirmed);
  let state = user ? pending ?? confirmed : read('localStorage', key);
  let writes = Promise.resolve();
  let dialog, panel, spotlight, arrow, target, previousFocus, frame, transition;
  let view, index, resizeObserver;
  let direction = 1;
  let hasPosition = false;

  function sync(record) {
    const snapshot = { state: record, base: confirmed };
    write('localStorage', key, snapshot);
    writes = writes.then(async () => {
      if (state !== record) return;
      write('localStorage', key, { state: record, base: confirmed });
      try {
        await updateCurrentUser({ welcomeTour: record }, {
          keepalive: true, signal: AbortSignal.timeout(2200),
        });
        confirmed = record;
        if (state === record && sameState(read('localStorage', key)?.state, record)) {
          write('localStorage', key, null);
        }
      } catch { /* Retry the unsynced state when the account is restored. */ }
    });
  }

  function save(status, step = 0) {
    if (sameState(state, { version: VERSION, status, step })) return;
    state = { version: VERSION, status, step };
    if (user) sync(state);
    else write('localStorage', key, state);
  }

  if (pending) sync(pending);
  else if (user) write('localStorage', key, null);

  function historyMarker(marker) {
    history.replaceState({ ...history.state, [CONTINUATION]: marker }, '');
  }

  function dismiss(status = 'skipped') {
    if (view !== 'complete') save(status, state?.step ?? 0);
    historyMarker(null);
    close();
  }

  function close({ restoreFocus = true } = {}) {
    transition?.abort();
    if (!dialog) return;
    resizeObserver.disconnect();
    cancelAnimationFrame(frame);
    dialog.remove();
    dialog = null;
    view = null;
    frame = null;
    target = null;
    hasPosition = false;
    if (restoreFocus) {
      const restore = previousFocus?.isConnected && previousFocus !== document.body
        ? previousFocus : document.querySelector('main h1');
      if (restore) {
        if (!restore.matches('a, button, input, select, textarea, [tabindex]')) restore.tabIndex = -1;
        restore.focus({ preventScroll: true });
      }
    }
  }

  function open() {
    if (dialog) return;
    previousFocus = document.activeElement;
    dialog = el('dialog', 'welcome-tour');
    dialog.setAttribute('aria-labelledby', 'welcome-tour-title');
    dialog.setAttribute('aria-describedby', 'welcome-tour-description');
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      dismiss();
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const buttons = [...panel.querySelectorAll('button:enabled')];
      const first = buttons[0];
      const last = buttons.at(-1);
      const atBoundary = event.shiftKey
        ? document.activeElement === first || document.activeElement.id === 'welcome-tour-title'
        : document.activeElement === last;
      if (!atBoundary) return;
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    });
    spotlight = el('div', 'welcome-tour-spotlight');
    arrow = el('div', 'welcome-tour-arrow');
    spotlight.setAttribute('aria-hidden', 'true');
    arrow.setAttribute('aria-hidden', 'true');
    panel = el('div', 'welcome-tour-panel');
    dialog.append(spotlight, arrow, panel);
    document.body.append(dialog);
    dialog.showModal();
    resizeObserver = new ResizeObserver(schedulePosition);
    resizeObserver.observe(panel);
  }

  function control(label, action, primary = false) {
    const button = el('button', `welcome-tour-button${primary ? ' is-primary' : ''}`, t(label));
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
  }

  function render(nextView, { focus = true } = {}) {
    open();
    view = nextView;
    dialog.dataset.view = view;
    spotlight.hidden = arrow.hidden = view !== 'step';
    const copyKey = view === 'step' ? steps[index].key : view;
    const title = el('h2', '', t(`tour.${copyKey}.title`));
    title.id = 'welcome-tour-title';
    title.tabIndex = -1;
    const description = el('p', 'welcome-tour-description', t(`tour.${copyKey}.text`));
    description.id = 'welcome-tour-description';
    const exit = control('common.close', () => dismiss());
    exit.className = 'welcome-tour-close';
    exit.setAttribute('aria-label', t('common.close'));
    exit.textContent = '×';
    const actions = el('div', 'welcome-tour-actions');
    const next = (delta) => () => move(index + delta, delta);
    const content = [exit];

    if (view === 'step') {
      const count = el('p', 'welcome-tour-count', t('tour.counter', { step: index + 1, total: steps.length }));
      const meter = el('div', 'welcome-tour-meter');
      meter.setAttribute('role', 'progressbar');
      meter.setAttribute('aria-label', t('tour.progressLabel'));
      meter.setAttribute('aria-valuemin', '0');
      meter.setAttribute('aria-valuemax', String(steps.length));
      meter.setAttribute('aria-valuenow', String(index + 1));
      const fill = el('span');
      const previous = Number(panel.querySelector('[aria-valuenow]')?.getAttribute('aria-valuenow') ?? 0);
      fill.style.width = `${previous / steps.length * 100}%`;
      meter.append(fill);
      content.push(count, meter);
      requestAnimationFrame(() => { fill.style.width = `${(index + 1) / steps.length * 100}%`; });
      const back = control('tour.back', next(-1));
      back.disabled = index === 0;
      actions.append(control('tour.skipTour', () => dismiss()), back,
        control(index === steps.length - 1 ? 'tour.finish' : 'tour.next', next(1), true));
    } else if (view === 'welcome') {
      content.push(el('span', 'welcome-tour-emblem', '✦'));
      content.at(-1).setAttribute('aria-hidden', 'true');
      actions.append(control('tour.skip', () => dismiss()), control('tour.start', () => move(0, 1), true));
    } else if (view === 'complete') {
      content.push(celebration());
      const destination = (url) => () => {
        dismiss();
        navigate(url);
      };
      actions.append(control('tour.finish', () => dismiss()),
        control('tour.explore', destination(user ? coursesRoute : '/index.html#public-courses')),
        control('tour.learn', destination(user ? learningRoute : '/register.html'), true));
    } else {
      actions.append(control('tour.skipTour', () => dismiss()));
    }

    panel.replaceChildren(...content, title, description, actions);
    if (focus) title.focus({ preventScroll: true });
    if (!motionReduced()) {
      panel.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    }
    schedulePosition();
  }

  function celebration() {
    const field = el('div', 'welcome-tour-celebration');
    field.setAttribute('aria-hidden', 'true');
    field.append(el('span', 'welcome-tour-emblem', '✦'));
    for (let i = 0; i < 18; i += 1) {
      const angle = i * Math.PI * 2 / 18;
      const piece = el('i', '', i % 3 === 0 ? '✦' : '▪');
      piece.style.setProperty('--x', `${Math.cos(angle) * (64 + i % 4 * 12)}px`);
      piece.style.setProperty('--y', `${Math.sin(angle) * (48 + i % 4 * 7)}px`);
      piece.style.setProperty('--hue', String(195 + i * 9));
      piece.style.animationDelay = `${i % 5 * 35}ms`;
      field.append(piece);
    }
    return field;
  }

  function schedulePosition() {
    if (dialog && frame == null) frame = requestAnimationFrame(position);
  }

  function position() {
    frame = null;
    if (!dialog || (view !== 'step' && !(view === 'loading' && target))) return;
    if (!target?.isConnected || !visible(target)) {
      if (view === 'step') move(index + direction, direction);
      return;
    }
    const rect = target.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const left = clamp(rect.left - 5, 4, width - 5);
    const top = clamp(rect.top - 5, 4, height - 5);
    const right = clamp(rect.right + 5, left + 1, width - 4);
    const bottom = clamp(rect.bottom + 5, top + 1, height - 4);
    const middle = (left + right) / 2;
    const gap = 18;
    const panelHeight = panel.offsetHeight;
    const panelWidth = panel.offsetWidth;
    const above = bottom + gap + panelHeight > height - 12 && top > height - bottom;
    const x = clamp(middle - panelWidth / 2, 12, width - panelWidth - 12);
    const y = clamp(above ? top - gap - panelHeight : bottom + gap, 12, height - panelHeight - 12);

    if (view === 'step') {
      spotlight.style.transform = `translate(${left}px, ${top}px)`;
      spotlight.style.width = `${right - left}px`;
      spotlight.style.height = `${bottom - top}px`;
      spotlight.classList.toggle('is-positioned', hasPosition);
      hasPosition = true;
      panel.style.setProperty('--tour-position', `translate(${x}px, ${y}px)`);
      const arrowX = clamp(middle, x + 16, x + panelWidth - 16);
      const arrowY = above ? y + panelHeight : y;
      arrow.style.transform = `translate(${arrowX}px, ${arrowY}px) rotate(${above ? 180 : 0}deg)`;
      arrow.hidden = above ? arrowY > top : arrowY < bottom;
    }
  }

  async function navigate(url) {
    await writes;
    location.assign(url);
  }

  async function resolveRoute(step, abortSignal) {
    if (typeof step.route === 'string') return step.route;
    if (destinations.has(step.route)) return destinations.get(step.route);
    const url = await step.route(AbortSignal.any([abortSignal, AbortSignal.timeout(3500)]))
      .catch(() => null);
    if (url && !abortSignal.aborted) destinations.set(step.route, url);
    return url;
  }

  async function move(stepIndex, delta, alreadyHere = false) {
    transition?.abort();
    transition = new AbortController();
    const moving = transition.signal;
    direction = delta;
    if (view !== 'step') render('loading');

    for (let candidate = stepIndex; candidate >= 0 && candidate < steps.length; candidate += delta) {
      const step = steps[candidate];
      const url = alreadyHere ? route() : await resolveRoute(step, moving);
      alreadyHere = false;
      if (moving.aborted) return;
      if (!url) continue;
      if (url !== route()) {
        save('active', candidate);
        render('loading');
        await writes;
        if (moving.aborted) return;
        write('sessionStorage', HANDOFF, { key, url, step: candidate, delta });
        location.assign(url);
        return;
      }
      const found = await waitForTarget(step.target, moving);
      if (moving.aborted) return;
      if (!found) continue;
      if (target) resizeObserver.unobserve(target);
      target = found;
      resizeObserver.observe(target);
      index = candidate;
      save('active', index);
      historyMarker({ key, step: index, delta, url });
      const margins = target.getBoundingClientRect();
      if (margins.top < 96 || margins.bottom > window.innerHeight - 180) {
        target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: motionReduced() ? 'instant' : 'smooth' });
      }
      render('step');
      position();
      return;
    }
    if (delta < 0 && view === 'step') return;
    if (delta < 0) {
      move(0, 1);
      return;
    }
    save('completed', steps.length - 1);
    historyMarker(null);
    render('complete');
  }

  function restore() {
    const marker = matchingMarker(key, state);
    const handoff = read('sessionStorage', HANDOFF);
    if (handoff?.key === key) write('sessionStorage', HANDOFF, null);
    if (marker) {
      historyMarker(marker);
      move(marker.step, marker.delta, true);
    } else if (!state) {
      save('offered');
      render('welcome');
    }
  }

  window.addEventListener('resize', schedulePosition, { signal });
  window.addEventListener('scroll', schedulePosition, { capture: true, passive: true, signal });
  window.addEventListener('fleng:language-changed', () => { if (view) render(view); }, { signal });
  window.addEventListener('pagehide', () => close({ restoreFocus: false }), { signal });
  function restart() {
    if (view) return;
    historyMarker(null);
    move(0, 1);
  }
  for (const button of document.querySelectorAll('[data-tour-restart]')) {
    button.addEventListener('click', restart, { signal });
    button.disabled = false;
  }
  restore();
  return {
    key,
    dispose() {
      events.abort();
      close({ restoreFocus: false });
    },
  };
}
