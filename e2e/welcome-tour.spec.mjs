import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const password = 'welcome-tour-e2e-password';

async function register(page) {
  const email = `tour-${randomUUID()}@example.com`;
  await page.goto('/register');
  await page.getByLabel('Display name').fill('Tour Learner');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/dashboard$/);
  return email;
}

function savedTour(page) {
  return page.evaluate(async () => (await (await import('/js/api.js')).getCurrentUser()).welcomeTour);
}

test('first sign-in, skip, account persistence across browsers and restart', async ({ page, browser }) => {
  const email = await register(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Welcome to Fleng English!');
  await dialog.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => savedTour(page)).toEqual({ version: 1, step: 0, status: 'skipped' });

  const other = await browser.newPage();
  try {
    await other.goto('/login');
    await other.getByLabel('Email', { exact: true }).fill(email);
    await other.getByLabel('Password', { exact: true }).fill(password);
    await other.getByRole('button', { name: 'Log in', exact: true }).click();
    await other.waitForURL('**/dashboard');
    await expect(other.locator('#hero-cta')).toBeVisible();
    await other.goto('/settings');
    const restart = other.getByRole('button', { name: 'Restart Tutorial' });
    await expect(restart).toBeVisible();
    await expect(other.getByRole('dialog')).toHaveCount(0);
    await restart.click();
    await expect(other.getByRole('dialog')).toHaveAccessibleName('Dashboard');
    await other.keyboard.press('Escape');
    await expect(other.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => savedTour(other)).toMatchObject({ step: 0, status: 'skipped' });
  } finally {
    await other.close();
  }
});

test('the welcome dialog blocks background clicks only while it is open', async ({ page }) => {
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Welcome to Fleng English!' });
  const registerLink = page.locator('.hero a[href="/register"]');
  await expect(dialog).toBeVisible();
  const box = await registerLink.boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  await page.mouse.click(point.x, point.y);
  await expect(page).toHaveURL(/\/$/);
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.locator('.welcome-tour')).toHaveCount(0);
  await registerLink.click();
  await expect(page).toHaveURL(/\/register$/);
});

test('visits real steps, supports back and reload, and completes on mobile', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const learningWrites = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/api\/v1\/(lessons|vocabulary|placement)/.test(request.url())) {
      learningWrites.push(request.url());
    }
  });
  await register(page);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Start Tour' }).click();
  const next = dialog.getByRole('button', { name: 'Next', exact: true });
  await expect(dialog).toHaveAccessibleName('Dashboard');
  await expect(dialog.getByRole('button', { name: 'Back' })).toBeDisabled();
  await next.click();
  await expect(dialog).toHaveAccessibleName('Daily Goals');
  await next.click();
  await expect(page).toHaveURL(/courses$/);
  await expect(dialog).toHaveAccessibleName('Courses and Tests');
  await page.reload();
  await expect(dialog).toHaveAccessibleName('Courses and Tests');
  await dialog.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/dashboard$/);
  await expect(dialog).toHaveAccessibleName('Daily Goals');

  for (const title of ['Courses and Tests', 'Course Lessons', 'Lesson Theory', 'Lesson Practice',
    'Course Words', 'Tests', 'My Words', 'Taking a Test', 'Reading', 'Placement Test', 'Fleng AI',
    'Progress and Achievements', 'Leaderboard', 'Profile', 'Settings', 'Replay the tour']) {
    await next.click();
    await expect(dialog).toHaveAccessibleName(title);
    await expect(dialog.getByRole('progressbar')).toBeVisible();
    if (title === 'Taking a Test') {
      expect(await page.evaluate(() => Object.keys(sessionStorage)
        .filter((key) => key.startsWith('fleng.level-test.')))).toEqual([]);
      await page.reload();
      await expect(dialog).toHaveAccessibleName(title);
    }
    const box = await dialog.locator('.welcome-tour-panel').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(700);
  }
  await dialog.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(dialog).toHaveAccessibleName("You're ready to learn!");
  await expect.poll(() => savedTour(page)).toMatchObject({ version: 1, status: 'completed' });
  await dialog.getByRole('button', { name: 'Explore Courses' }).click();
  await expect(page).toHaveURL(/courses$/);
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  const tutorial = page.getByRole('button', { name: 'Tutorial', exact: true });
  await expect(tutorial.locator('+ a')).toHaveText('Settings');
  for (let replay = 0; replay < 2; replay += 1) {
    await tutorial.click();
    await expect(dialog).toHaveAccessibleName('Dashboard');
    await expect(dialog.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    await dialog.getByRole('button', { name: 'Skip Tour' }).click();
    await expect(tutorial).toBeEnabled();
  }
  expect(errors).toEqual([]);
  expect(learningWrites).toEqual([]);
});

test('Ukrainian Tutorial in the mobile drawer closes navigation and replays after a skip', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await register(page);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.locator('button[data-lang="uk"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  const menu = page.locator('#nav-open');
  await menu.click();
  const tutorial = page.getByRole('button', { name: 'Навчальний тур', exact: true });
  await expect(tutorial.locator('+ a')).toHaveText('Налаштування');
  await tutorial.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(dialog).toHaveAccessibleName('Головна');
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await menu.click();
  await expect(tutorial).toBeEnabled();
});

test('guest tour follows Ukrainian locale and remembers dismissal on reload', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fleng.lang', 'uk'));
  await page.goto('/');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Вітаємо у Fleng English!');
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Почати тур' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.locator('.welcome-tour-close')).toBeFocused();
  await dialog.getByRole('button', { name: 'Почати тур' }).click();
  await expect(dialog).toHaveAccessibleName('Почніть з акаунта');
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  await dialog.getByRole('button', { name: 'Далі', exact: true }).click();
  await expect(dialog).toHaveAccessibleName('Перші кроки');
  await dialog.getByRole('button', { name: 'Пропустити тур' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await expect(page.locator('.hero a[href="/register"]')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fleng.welcome-tour:guest'))))
    .toEqual({ version: 1, step: 1, status: 'skipped' });
});

test('skips an unavailable step and shows the first-visit prompt once', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Welcome to Fleng English!');
  await page.reload();
  await expect(page.locator('.hero-actions')).toBeVisible();

  await register(page);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Start Tour' }).click();
  await expect(dialog).toHaveAccessibleName('Dashboard');
  await page.addStyleTag({ content: '#daily-goals { display: none !important }' });
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog).toHaveAccessibleName('Courses and Tests', { timeout: 12_000 });
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3');
});
