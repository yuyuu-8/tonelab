import { expect, test } from '@playwright/test';
import { fakeMic } from './fixtures';
import { recordOnce } from './record';

// Fake microphone: a synthetic voice gliding 280 → 150 Hz (tone 4 shape).
test.use(fakeMic('falling'));

test('a falling voice is shown as a fall and accepted as tone 4', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: /mà/ }).click();
  const result = await recordOnce(page);
  expect(Number(await result.getAttribute('data-rise'))).toBeLessThan(-5);
  await expect(result).toContainText(/Отлично|Близко|Great|Close/);
});
