import { expect, test } from '@playwright/test';

test('navigation and language switch', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel(/Язык интерфейса|Interface language/).selectOption('en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tone practice');
  await page.getByRole('link', { name: 'Reading' }).click();
  await expect(page).toHaveURL(/\/reading$/);
});
