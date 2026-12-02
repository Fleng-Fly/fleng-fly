import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';

// Learning-flow scenarios can continue through the first-visit prompt.
export const test = base.extend({
  page: async ({ page }, use) => {
    const welcome = page.getByRole('dialog', { name: 'Welcome to Fleng English!' });
    await page.addLocatorHandler(welcome, () => welcome.getByRole('button', { name: 'Skip', exact: true }).click());
    await use(page);
  },
});
