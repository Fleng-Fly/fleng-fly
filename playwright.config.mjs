// Root entry for `npx playwright test`; the real config is e2e/playwright.config.mjs.
import { fileURLToPath } from 'node:url';
import base from './e2e/playwright.config.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
export default {
  ...base,
  testDir: `${root}e2e`,
  outputDir: `${root}test-results`,
  webServer: { ...base.webServer, cwd: root },
};
