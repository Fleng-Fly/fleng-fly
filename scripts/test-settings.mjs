import './require-vm-modules.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import english from '../frontend/js/i18n/en.js';
import ukrainian from '../frontend/js/i18n/uk.js';

class Element {
  constructor() {
    this.children = []; this.dataset = {}; this.events = {}; this.attrs = {}; this.options = [];
    this.value = ''; this.disabled = false; this.hidden = false; this.textContent = ''; this.focused = false;
    const classes = new Set();
    this.classList = { toggle: (v, on) => (on ? classes.add(v) : classes.delete(v)), contains: (v) => classes.has(v) };
  }
  addEventListener(name, fn) { this.events[name] = fn; }
  setAttribute(name, value) { this.attrs[name] = value; }
  removeAttribute(name) { delete this.attrs[name]; }
  focus() { this.focused = true; }
  checkValidity() { return /^\S+@\S+\.\S+$/.test(this.value); }
  scrollIntoView() {}
  add(option) { this.options.push(option); }
  reset() {}
}

const profile = { displayName: 'Ada', email: 'ada@example.com', preferredLanguage: 'English' };

/** Runs the real settings.js against a fake DOM and recorded API calls. */
async function settingsPage({ api = {}, google = false, search = '' } = {}) {
  const nodes = new Map();
  const node = (id) => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
  const calls = [];
  const assigned = [];
  const location = { search, hash: '', pathname: '/settings.html', assign: (url) => assigned.push(url), replace: () => {} };
  const record = (name, impl) => async (...args) => { calls.push([name, ...args]); return impl ? impl(...args) : undefined; };
  const values = {
    './api.js': {
      requestEmailChange: record('requestEmailChange'), confirmEmailChange: record('confirmEmailChange'),
      changePassword: record('changePassword'), getAuthProviders: async () => ({ google }),
      getIdentities: async () => ({ googleLinked: false }), logout: record('logout'),
      setAccessToken: (token) => calls.push(['setAccessToken', token]),
      startGoogleLink: record('startGoogleLink', async () => ({ url: 'https://accounts.example/consent' })),
      updateCurrentUser: record('updateCurrentUser', async (patch) => ({ ...profile, ...patch })),
      ...api,
    },
    './errors.js': { describeApiError: (error) => error.message },
    './i18n.js': { getLang: () => 'en', languageFromAccount: (v) => (v === 'Ukrainian' ? 'uk' : 'en'), setLang: record('setLang'), t: (key) => english[key] ?? key },
    './session.js': { requireSession: async () => ({ ...profile }) },
    './workspace.js': { mountWorkspace: () => {}, setWorkspaceUser: () => {} },
  };
  const context = vm.createContext({
    document: { getElementById: node, querySelectorAll: () => [] },
    window: { location, matchMedia: () => ({ matches: true }), alert: () => {} },
    location, URLSearchParams, history: { replaceState: () => {} }, Option: class { constructor(text, value) { this.value = value; } },
  });
  const module = new vm.SourceTextModule(await readFile('frontend/js/settings.js', 'utf8'), { context });
  await module.link((specifier) => new vm.SyntheticModule(Object.keys(values[specifier]), function () {
    for (const [key, value] of Object.entries(values[specifier])) this.setExport(key, value);
  }, { context }));
  await module.evaluate();
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  const submit = (id) => node(id).events.submit({ preventDefault() {} });
  return { node, calls, assigned, submit };
}

const named = (calls, name) => JSON.parse(JSON.stringify(calls.filter(([call]) => call === name))); // plain objects: the page runs in another vm realm
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

test('save changes validates, sends one request, updates the profile and ignores a second submit', async () => {
  const gate = deferred();
  const app = await settingsPage({ api: { updateCurrentUser: async (patch) => { app.calls.push(['updateCurrentUser', patch]); await gate.promise; return { ...profile, ...patch }; } } });
  app.node('profile-name').value = '   ';
  await app.submit('profile-form');
  assert.equal(app.node('profile-feedback').textContent, english['settings.needNameEmail']);
  assert.equal(named(app.calls, 'updateCurrentUser').length, 0);

  app.node('profile-name').value = ' Grace ';
  const first = app.submit('profile-form');
  await app.submit('profile-form'); // second submit while the first is pending
  assert.equal(app.node('save-profile').disabled, true);
  assert.equal(app.node('save-profile').attrs['aria-busy'], 'true');
  gate.resolve();
  await first;
  assert.deepEqual(named(app.calls, 'updateCurrentUser'), [['updateCurrentUser', { displayName: 'Grace' }]]);
  assert.equal(app.node('settings-name').textContent, 'Grace');
  assert.equal(app.node('profile-feedback').textContent, english['settings.saved']);
  assert.equal(app.node('save-profile').disabled, false);
  assert.equal(app.node('save-profile').attrs['aria-busy'], undefined);
});

test('changing the email needs the current password before any request is sent', async () => {
  const app = await settingsPage();
  app.node('profile-name').value = 'Ada';
  app.node('profile-email').value = 'new@example.com';
  await app.submit('profile-form');
  assert.equal(app.node('profile-feedback').textContent, english['settings.needPwForEmail']);
  assert.equal(app.node('profile-feedback').classList.contains('is-error'), true);
  assert.equal(app.calls.filter(([name]) => name !== 'setLang').length, 0);
  app.node('email-current-password').value = 'secret-password';
  await app.submit('profile-form');
  assert.deepEqual(named(app.calls, 'requestEmailChange'), [['requestEmailChange', { email: 'new@example.com', currentPassword: 'secret-password' }]]);
  assert.equal(app.node('profile-feedback').textContent, english['settings.emailPending']);
});

test('a failed save shows the error and re-enables the button', async () => {
  const app = await settingsPage({ api: { updateCurrentUser: async () => { throw new Error('Server said no'); } } });
  app.node('profile-name').value = 'Grace';
  await app.submit('profile-form');
  assert.equal(app.node('profile-feedback').textContent, 'Server said no');
  assert.equal(app.node('save-profile').disabled, false);
});

test('connect Google requires the password, sends it once and stays locked while redirecting', async () => {
  const app = await settingsPage({ google: true });
  assert.equal(app.node('google-card').hidden, false);
  await app.submit('google-link-form');
  assert.equal(app.node('google-feedback').textContent, english['settings.googleNeedPassword']);
  assert.equal(app.node('google-link-password').focused, true);
  assert.equal(named(app.calls, 'startGoogleLink').length, 0);

  app.node('google-link-password').value = 'my-password';
  const first = app.submit('google-link-form');
  await app.submit('google-link-form');
  await first;
  assert.deepEqual(named(app.calls, 'startGoogleLink'), [['startGoogleLink', 'my-password']]);
  assert.deepEqual([...app.assigned], ['https://accounts.example/consent']);
  assert.equal(app.node('google-link-password').value, '');
  assert.equal(app.node('google-link-button').disabled, true);
});

test('connect Google reports a wrong password and allows another attempt', async () => {
  const app = await settingsPage({ google: true, api: { startGoogleLink: async () => { throw new Error('Password is incorrect'); } } });
  app.node('google-link-password').value = 'wrong';
  await app.submit('google-link-form');
  assert.equal(app.node('google-feedback').textContent, 'Password is incorrect');
  assert.equal(app.node('google-link-button').disabled, false);
  assert.deepEqual([...app.assigned], []);
});

test('logout clears the client token and redirects; a failure keeps the page usable', async () => {
  const app = await settingsPage();
  await app.node('settings-logout').events.click();
  assert.deepEqual(named(app.calls, 'logout').length, 1);
  assert.deepEqual(named(app.calls, 'setAccessToken'), [['setAccessToken', null]]);
  assert.deepEqual([...app.assigned], ['/login.html']);

  const failing = await settingsPage({ api: { logout: async () => { throw new Error('Network'); } } });
  await failing.node('settings-logout').events.click();
  assert.equal(failing.node('logout-feedback').textContent, 'Network');
  assert.equal(failing.node('settings-logout').disabled, false);
  assert.deepEqual([...failing.assigned], []);
});

test('changing the language saves only the language and applies it', async () => {
  const app = await settingsPage();
  app.node('language-select').value = 'Ukrainian';
  await app.node('language-select').events.change();
  assert.deepEqual(named(app.calls, 'updateCurrentUser'), [['updateCurrentUser', { preferredLanguage: 'Ukrainian' }]]);
  assert.deepEqual(named(app.calls, 'setLang'), [['setLang', 'uk']]);
});

test('Reading is not in the shared sidebar, and its pages stay reachable by URL', async () => {
  const workspace = await readFile('frontend/js/workspace.js', 'utf8');
  assert.doesNotMatch(workspace, /reading\.html/);
  assert.doesNotMatch(workspace, /icon-reading/);
  assert.equal('ws.reading' in english, false);
  assert.equal('ws.reading' in ukrainian, false);
  for (const link of ['/courses.html', '/progress.html', '/leaderboard.html', '/settings.html']) assert.ok(workspace.includes(`href="${link}"`), link);
  await readFile('frontend/reading.html', 'utf8');
  await readFile('frontend/reading-article.html', 'utf8');
});

test('settings fields keep the dark theme under browser autofill (Chromium and Firefox)', async () => {
  const css = await readFile('frontend/css/fleng-theme.css', 'utf8');
  for (const selector of ['.settings-control:-webkit-autofill', '.settings-control:-moz-autofill', '.settings-control:autofill']) {
    assert.ok(css.includes(selector), selector);
  }
  assert.match(css, /-webkit-autofill[^{]*\{[^}]*-webkit-text-fill-color/);
  assert.match(css, /-webkit-autofill:focus[^{]*\{[^}]*0 0 0 3px/);
});
