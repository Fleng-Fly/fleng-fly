// Placement Test inside Courses, against the real backend (no mocked API responses).
import { randomUUID } from 'node:crypto';
import { expect, test } from './fixtures.mjs';

async function register(page) {
  await page.goto('/register');
  await page.getByLabel('Display name').fill(`E2E ${randomUUID().slice(0, 8)}`);
  await page.getByLabel('Email', { exact: true }).fill(`e2e-${randomUUID()}@example.com`);
  await page.getByLabel('Password').fill('e2e-correct-horse-battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('confirmed Placement result survives reload and supports review and retake on mobile', async ({ page }) => {
  test.setTimeout(90_000);
  await register(page);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/placement-test');
  await page.getByRole('button', { name: 'Start placement test' }).click();
  const result = page.locator('#placement-result');
  await expect(result).toBeHidden();
  for (let answered = 1; answered <= 36; answered++) {
    // Selecting a radio advances immediately and replaces the checked input.
    await page.locator('#placement-question input').first().click();
    if (answered < 36) await expect(page.locator('#placement-saved')).toContainText(`${answered} of 36`);
  }
  await expect(result).toBeVisible();
  await expect(result.getByRole('meter', { name: 'First-try accuracy' })).toBeVisible();
  await expect(result.locator('.completion-row')).toHaveCount(36);
  await expect(result.getByText('XP earned')).toHaveCount(0);
  const recordedUrl = page.url();
  await page.reload();
  await result.getByRole('button', { name: 'Review Mistakes' }).click();
  await expect(result.locator('.completion-row details[open]').first()).toBeVisible();
  const fitsViewport = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(fitsViewport).toBe(true);
  await result.getByRole('button', { name: 'Retry Mistakes' }).click();
  await expect(page.locator('#placement-player')).toBeVisible();
  await expect(page).not.toHaveURL(recordedUrl);
  await expect(page.locator('#placement-count')).not.toContainText('of 36');
});

test('skipped Placement questions survive reload and the last skip completes the diagnostic', async ({ page }) => {
  test.setTimeout(90_000);
  await register(page);
  await page.goto('/placement-test');
  await page.getByRole('button', { name: 'Start placement test' }).click();
  for (let index = 1; index <= 36; index++) {
    await expect(page.locator('#placement-count')).toContainText(`Question ${index} of 36`);
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    if (index === 18) {
      await expect(page.locator('#placement-count')).toContainText('Question 19 of 36');
      await page.reload();
    }
  }
  const result = page.locator('#placement-result');
  await expect(result.locator('[data-metric="skipped"] dd')).toHaveText('36');
  await expect(result.locator('[data-metric="correct"] dd')).toHaveText('0');
  await expect(result.locator('[data-metric="incorrect"] dd')).toHaveText('0');
  await expect(result.getByRole('button', { name: 'Retry Mistakes' })).toHaveCount(0);
});

test('Placement Test is reached from Courses, not from the sidebar', async ({ page }) => {
  await register(page);
  const sidebar = page.locator('#dashboard-sidebar');
  await expect(sidebar.getByRole('link', { name: 'Level test' })).toHaveCount(0);
  await expect(sidebar.locator('a[href="/placement-test"]')).toHaveCount(0);
  await page.goto('/courses');
  await page.getByRole('link', { name: 'Find your level' }).click();
  await expect(page).toHaveURL(/\/placement-test$/);
  // Breadcrumb, Courses stays highlighted in the sidebar.
  await expect(page.locator('.pt-breadcrumb')).toContainText('Courses');
  await expect(page.locator('.pt-breadcrumb [aria-current="page"]')).toHaveText('Placement Test');
  await expect(sidebar.locator('a[aria-current="page"]')).toHaveText('Courses');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Discover your English level');
  await expect(page.locator('.pt-facts li')).toHaveText(['36 questions', '20–30 minutes', 'A1–B2']);
  await expect(page.locator('#placement-levels li')).toHaveCount(4);
  await expect(page.locator('#placement-levels .pt-current')).toHaveCount(0);
  await expect(page.locator('#placement-history-status')).toContainText('No attempts yet');
});

test('start, resume an unfinished attempt and see it in the history', async ({ page }) => {
  await register(page);
  await page.goto('/placement-test');
  const start = page.getByRole('button', { name: 'Start placement test' });
  await expect(start).toBeEnabled();
  await start.click();
  await expect(page.locator('#placement-player')).toBeVisible();
  await expect(page.locator('#placement-intro')).toBeHidden();
  await page.locator('#placement-question input').first().check();
  await expect(page.locator('#placement-saved')).toContainText('1 of 36');
  const url = page.url();
  expect(url).toMatch(/attempt=/);
  // Resume by URL: the next question is restored without starting another attempt.
  await page.goto(url);
  await expect(page.locator('#placement-count')).toContainText('Question 2');
  await page.goto('/placement-test');
  await expect(page.locator('.pt-attempt')).toHaveCount(1);
  await expect(page.locator('.pt-attempt')).toContainText('Resume · 1/36');
  await page.locator('.pt-attempt .pt-link').click();
  await expect(page.locator('#placement-count')).toContainText('Question 2');
});

test('the page is available in Ukrainian and fits a phone screen', async ({ page }) => {
  await register(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/placement-test');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Discover your English level');
  await page.locator('.lang-switch').getByRole('button', { name: /УК|UK/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Дізнайтеся свій рівень англійської');
  await expect(page.getByRole('button', { name: 'Розпочати тест рівня' })).toBeVisible();
  await expect(page.locator('#placement-levels li').first()).toContainText('Початківець');
  const size = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
  expect(size.content).toBeLessThanOrEqual(size.viewport + 1);
});
