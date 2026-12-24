import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function check(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const)
  test(`every page passes the accessibility rules, ${colorScheme}`, async ({ browser }) => {
    const page = await (await browser.newContext({ colorScheme })).newPage();
    await page.addInitScript(() => localStorage.setItem('tonelab.lang', 'en'));
    for (const path of ['/', '/words', '/reading']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await check(page);
    }
    await page.getByRole('button', { name: 'Use a sample' }).click();
    await page.getByTestId('annotated').getByRole('button', { name: '毅然' }).click();
    await page.getByRole('button', { name: 'Add to review' }).click();
    await expect(page.getByRole('button', { name: 'In review. Remove' })).toBeVisible();
    await check(page);
    await page.getByRole('link', { name: /^Review/ }).click();
    await page.getByRole('button', { name: 'Show the answer' }).click();
    await expect(page.getByRole('button', { name: 'Turn on sync' })).toBeVisible();
    await check(page);
  });
