// Reading workspace in a real browser: article header, text size, progress and contents,
// the comprehension test, local results, and phone layouts. Progress stays in localStorage.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const TEXT_ID = 'b1-01';
// The passage, its questions and the next text, read from the module the page itself loads.
let reading;
let nextId;

async function register(page) {
  await page.goto('/register');
  await page.getByLabel('Display name').fill('Reading E2E');
  await page.getByLabel('Email', { exact: true }).fill(`reading-${randomUUID()}@example.com`);
  await page.getByLabel('Password').fill('e2e-correct-horse-battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  ({ reading, nextId } = await page.evaluate(async (id) => {
    const { READINGS } = await import('/js/reading-content.js');
    const index = READINGS.findIndex((item) => item.id === id);
    return { reading: READINGS[index], nextId: READINGS[index + 1].id };
  }, TEXT_ID));
}

async function openReading(page) {
  await page.goto(`/reading?text=${reading.id}`);
  await expect(page.locator('#reading-title')).toHaveText(reading.title);
}

const quiz = (page) => page.locator('#reading-test');
const question = (page, index) => quiz(page).locator('.reading-question').nth(index);
const storageKeys = (page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('fleng.reading.v2:')));

test('the article header groups the way back, level, title, translation and facts', async ({ page }) => {
  await register(page);
  await openReading(page);
  const header = page.locator('.reading-header');
  await expect(header.getByRole('link', { name: '← Back to Reading' })).toHaveAttribute('href', '/reading');
  await expect(header.locator('.reading-level')).toHaveText(reading.level);
  await expect(header.locator('.reading-subtitle')).toHaveText(reading.titleUk);
  await expect(header.locator('.reading-meta')).toContainText('min read');
  await expect(header.locator('.reading-meta')).toContainText(/\d+ words/);
  await expect(header.locator('.reading-meta')).toContainText(`${reading.questions.length} questions`);
  // Wide screens: text column and side panel side by side; the body type is 18–19 px.
  const body = page.locator('.reading-body');
  const aside = page.locator('.reading-aside');
  expect((await aside.boundingBox()).x).toBeGreaterThan((await body.boundingBox()).x + 500);
  const size = await body.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  expect(size).toBeGreaterThanOrEqual(18);
  expect(size).toBeLessThanOrEqual(19.5);
});

test('text size changes the passage and survives a reload', async ({ page }) => {
  await register(page);
  await openReading(page);
  const body = page.locator('.reading-body');
  const before = await body.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  await page.getByRole('button', { name: /Increase text size/ }).click();
  await expect(page.getByRole('button', { name: /Reset text size/ })).toHaveText('112%');
  const after = await body.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  expect(after).toBeGreaterThan(before);
  await page.reload();
  await expect(page.getByRole('button', { name: /Reset text size/ })).toHaveText('112%');
  await page.getByRole('button', { name: /Reset text size/ }).click();
  await expect(page.getByRole('button', { name: /Reset text size/ })).toHaveText('100%');
});

test('reading progress and contents follow the scroll position', async ({ page }) => {
  await register(page);
  await openReading(page);
  const percent = page.locator('.reading-percent');
  const contents = page.getByRole('navigation', { name: 'In this text' });
  await expect(contents.getByRole('link')).toHaveCount(reading.paragraphs.length);
  await expect(contents.locator('[aria-current="location"]')).toHaveText(/^When a toaster broke/);
  const start = parseInt(await percent.textContent(), 10);
  await contents.getByRole('link').nth(8).click();
  await expect(page).toHaveURL(/#reading-p-9$/);
  await expect(page.locator('.reading-position')).toHaveText(`Paragraph 9 of ${reading.paragraphs.length}`);
  await expect.poll(async () => parseInt(await percent.textContent(), 10)).toBeGreaterThan(start);
  await page.locator('.reading-body p').last().scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 400));
  await expect(percent).toHaveText('100%');
});

test('the test: map, selection, checking, results, local storage and retry', async ({ page }) => {
  await register(page);
  await openReading(page);
  await page.locator('.reading-test-link').click();
  await expect(page).toHaveURL(/#reading-test$/);
  const submit = quiz(page).getByRole('button', { name: 'Check answers' });
  await expect(submit).toBeDisabled();
  const map = page.getByRole('list', { name: 'Questions' }).getByRole('link');
  await expect(map).toHaveCount(reading.questions.length);
  await expect(map.first()).toHaveAttribute('aria-label', 'Question 1: not answered');
  await expect(page.locator('.reading-test-link')).toHaveText('Start the test');

  // Answer 1 wrong and the rest right: 9/10 passes.
  for (const [index, item] of reading.questions.entries()) {
    const choice = index === 0 ? (item.answer + 1) % item.options.length : item.answer;
    await question(page, index).locator('.reading-option').nth(choice).click();
    // The panel's call to action follows the answers live, without a reload.
    if (index === 0) await expect(page.locator('.reading-test-link')).toHaveText('Continue reading test');
  }
  await expect(question(page, 0).locator('.reading-option').nth((reading.questions[0].answer + 1) % reading.questions[0].options.length).locator('input')).toBeChecked();
  await expect(map.first()).toHaveAttribute('aria-label', 'Question 1: answered');
  await expect(quiz(page).locator('.reading-quiz-progress')).toHaveText(`Answered: ${reading.questions.length}/${reading.questions.length}`);
  await submit.click();

  const result = quiz(page).locator('.reading-result');
  await expect(result).toBeFocused();
  await expect(result).toHaveClass(/is-passed/);
  await expect(result).toContainText('Score: 9/10');
  await expect(quiz(page).getByRole('heading', { name: 'Test results' })).toBeVisible();
  const first = question(page, 0);
  await expect(first).toHaveAttribute('data-status', 'incorrect');
  await expect(first.locator('.reading-option.is-incorrect')).toHaveCount(1);
  await expect(first.locator('.reading-option.is-correct')).toHaveText(new RegExp(reading.questions[0].options[reading.questions[0].answer]));
  await expect(first.locator('.reading-feedback')).toContainText('Incorrect');
  await expect(first.locator('.reading-evidence')).toContainText(reading.questions[0].evidence);
  await expect(question(page, 1)).toHaveAttribute('data-status', 'correct');
  await expect(map.first()).toHaveAttribute('aria-label', 'Question 1: incorrect');
  // Checked answers are read-only until the learner chooses to try again.
  await expect(first.locator('input[type="radio"]').first()).toBeDisabled();
  await expect(quiz(page).getByRole('link', { name: 'Next text →' })).toHaveAttribute('href', `/reading?text=${nextId}`);

  // Results are kept in this browser for the account (same key and format as before).
  const [key] = await storageKeys(page);
  const saved = JSON.parse(await page.evaluate((name) => localStorage.getItem(name), key));
  expect(saved[reading.id]).toMatchObject({ finished: true, best: 9 });
  await page.reload();
  await expect(quiz(page).locator('.reading-result')).toContainText('Score: 9/10');

  await quiz(page).getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.reading-back')).toBeFocused();
  await expect(quiz(page).getByRole('heading', { name: 'Reading comprehension test' })).toBeVisible();
  await expect(quiz(page).locator('input:checked')).toHaveCount(0);
  await expect(page.locator('.reading-aside-status')).toHaveText('Answered: 0/10 · Best: 9/10');
});

test('progress saved by the previous Reading page is restored unchanged', async ({ page }) => {
  await register(page);
  await openReading(page);
  // A first answer creates this learner's storage entry; then write a stored draft directly,
  // in the format the earlier page used, as an existing learner would have it.
  await question(page, 0).locator('.reading-option').first().click();
  const [key] = await storageKeys(page);
  const answers = reading.questions.map((item, index) => (index < 3 ? item.answer : null));
  await page.evaluate(([name, id, values]) => {
    localStorage.setItem(name, JSON.stringify({ [id]: { answers: values, finished: false, best: 6 } }));
  }, [key, reading.id, answers]);
  await page.reload();
  await expect(quiz(page).locator('input:checked')).toHaveCount(3);
  await expect(page.locator('.reading-test-link')).toHaveText('Continue reading test');
  await expect(page.locator('.reading-aside-status')).toHaveText('Answered: 3/10 · Best: 6/10');
  await page.goto('/reading');
  const card = page.locator('.catalog-card', { hasText: reading.title });
  await expect(card).toContainText('Best: 6/10');
  await expect(card.getByRole('link', { name: 'Continue reading test' })).toHaveAttribute('href', `/reading?text=${reading.id}`);
});

for (const viewport of [{ width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 360, height: 800 }]) {
  test(`${viewport.width}px: one column, compact panel, no horizontal scroll`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await register(page);
    await openReading(page);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBe(0);
    await expect(page.getByRole('navigation', { name: 'In this text' })).toBeHidden();
    await expect(page.locator('.reading-test-link')).toBeVisible();
    await expect(page.getByRole('button', { name: /Increase text size/ })).toBeVisible();
    const body = await page.locator('.reading-body').boundingBox();
    const aside = await page.locator('.reading-aside').boundingBox();
    expect(aside.y + aside.height).toBeLessThanOrEqual(body.y);
    expect(Math.abs(aside.x - body.x)).toBeLessThan(2);
    // Options are finger-sized and the checked test still fits the screen width.
    const option = await question(page, 0).locator('.reading-option').first().boundingBox();
    expect(option.height).toBeGreaterThanOrEqual(44);
    for (const [index, item] of reading.questions.entries()) {
      await question(page, index).locator('.reading-option').nth(item.answer).click();
    }
    await quiz(page).getByRole('button', { name: 'Check answers' }).click();
    await expect(quiz(page).locator('.reading-result')).toContainText('Score: 10/10');
    expect(await overflow()).toBe(0);
  });
}

test('Ukrainian interface: translated labels with the English passage kept in English', async ({ page }) => {
  await register(page);
  await page.locator('.lang-switch button[data-lang="uk"]').first().click();
  await expect(page.locator('.lang-switch button[data-lang="uk"]').first()).toHaveAttribute('aria-pressed', 'true');
  await openReading(page);
  await expect(page.locator('.reading-meta')).toContainText(`Запитань: ${reading.questions.length}`);
  await expect(page.getByRole('navigation', { name: 'У цьому тексті' })).toBeVisible();
  await expect(page.locator('.reading-body')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.reading-subtitle')).toHaveAttribute('lang', 'uk');
});
