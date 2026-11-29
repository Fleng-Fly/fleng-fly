// Clean page URLs on Netlify: checks netlify.toml against the frontend page inventory
// and simulates Netlify's documented rule order. Not a live Netlify check.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const frontend = new URL('frontend/', root);
const pages = readdirSync(frontend)
  .filter((name) => name.endsWith('.html') && name !== 'index.html')
  .map((name) => name.slice(0, -'.html'.length))
  .sort();

// Minimal reader for the flat `[[redirects]]` tables this file uses.
function readRedirects(toml) {
  const rules = [];
  let current = null;
  for (const raw of toml.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    if (line.startsWith('[')) {
      current = line === '[[redirects]]' ? {} : null;
      if (current) rules.push(current);
      continue;
    }
    const match = /^(\w+)\s*=\s*(.+)$/.exec(line);
    if (current && match) current[match[1]] = JSON.parse(match[2]);
  }
  return rules;
}

const rules = readRedirects(readFileSync(new URL('netlify.toml', root), 'utf8'));

function fileExists(path) {
  if (path === '/' || path.endsWith('/')) return existsSync(new URL(`.${path}index.html`, frontend));
  return existsSync(new URL(`.${path}`, frontend));
}

function matches(rule, path) {
  if (rule.from.endsWith('/*')) return path.startsWith(rule.from.slice(0, -1));
  return rule.from === path;
}

// Netlify: rules are evaluated once, top to bottom; a rule without `force` is skipped when a
// file exists at the path (shadowing); query strings pass through redirects and rewrites.
function resolve(url) {
  const [path, query] = url.split('?');
  const suffix = query ? `?${query}` : '';
  for (const rule of rules) {
    if (!matches(rule, path) || (!rule.force && fileExists(path))) continue;
    if (rule.status === 301) return { status: 301, location: rule.to + suffix };
    if (rule.to.startsWith('https://')) return { status: 200, proxy: rule.to };
    return fileExists(rule.to) ? { status: 200, file: rule.to } : { status: 404 };
  }
  return fileExists(path) ? { status: 200, file: path === '/' ? '/index.html' : path } : { status: 404 };
}

test('the API proxy stays the first rule and unchanged', () => {
  assert.deepEqual(rules[0], {
    from: '/api/*', to: 'https://fleng-fly.onrender.com/api/:splat', status: 200, force: true,
  });
  assert.equal(rules.filter((rule) => rule.from.startsWith('/api')).length, 1);
  assert.deepEqual(resolve('/api/v1/health'), { status: 200, proxy: rules[0].to });
  assert.deepEqual(resolve('/api/v1/dashboard.html').proxy, rules[0].to);
});

test('every page has a forced 301 legacy redirect and a 200 clean rewrite', () => {
  assert.ok(pages.length >= 16);
  for (const page of pages) {
    const legacy = rules.filter((rule) => rule.from === `/${page}.html`);
    const clean = rules.filter((rule) => rule.from === `/${page}`);
    assert.deepEqual(legacy, [{ from: `/${page}.html`, to: `/${page}`, status: 301, force: true }], page);
    assert.deepEqual(clean, [{ from: `/${page}`, to: `/${page}.html`, status: 200 }], page);
  }
  assert.deepEqual(rules.filter((rule) => rule.from === '/index.html'),
    [{ from: '/index.html', to: '/', status: 301, force: true }]);
});

test('no rule points at a missing page or a page without a rule', () => {
  const pageRules = rules.slice(1);
  assert.equal(pageRules.length, pages.length * 2 + 1);
  for (const rule of pageRules) {
    const target = rule.status === 301 ? (rule.to === '/' ? '/' : `${rule.to}.html`) : rule.to;
    assert.ok(fileExists(target), `${rule.from} -> ${rule.to}`);
  }
});

test('clean URLs serve their page and legacy URLs redirect once without looping', () => {
  for (const page of pages) {
    assert.deepEqual(resolve(`/${page}`), { status: 200, file: `/${page}.html` }, page);
    const legacy = resolve(`/${page}.html`);
    assert.deepEqual(legacy, { status: 301, location: `/${page}` }, page);
    assert.equal(resolve(legacy.location).status, 200, page);
  }
  assert.deepEqual(resolve('/index.html'), { status: 301, location: '/' });
  assert.deepEqual(resolve('/'), { status: 200, file: '/index.html' });
});

test('query strings survive legacy redirects', () => {
  assert.equal(resolve('/lesson.html?slug=greetings&view=results').location, '/lesson?slug=greetings&view=results');
  assert.equal(resolve('/course.html?slug=fleng-a0').location, '/course?slug=fleng-a0');
});

test('assets are served as files and unknown paths stay 404', () => {
  for (const asset of ['/js/api.js', '/css/app.css', '/manifest.webmanifest', '/sw.js']) {
    assert.deepEqual(resolve(asset), { status: 200, file: asset }, asset);
  }
  for (const missing of ['/missing', '/missing.html', '/index', '/js/api']) {
    assert.equal(resolve(missing).status, 404, missing);
  }
});

test('frontend pages link to clean URLs only', () => {
  const files = [
    ...readdirSync(frontend).filter((name) => name.endsWith('.html')),
    ...readdirSync(new URL('js/', frontend), { recursive: true })
      .filter((name) => name.endsWith('.js')).map((name) => `js/${name}`),
  ];
  const legacy = new RegExp(`/(index|${pages.join('|')})\\.html\\b`);
  for (const file of files) {
    assert.doesNotMatch(readFileSync(new URL(file, frontend), 'utf8'), legacy, file);
  }
});
