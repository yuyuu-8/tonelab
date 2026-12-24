import { expect, test } from '@playwright/test';
import { fakeMic } from './fixtures';
import { hasUserLine, recordOnce } from './record';

// Fake microphone: a synthetic voice gliding 280 → 150 Hz (tone 4 shape).
test.use(fakeMic('falling'));

test('a falling voice is shown as a fall and accepted as tone 4', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: /mà/ }).click();
  const result = await recordOnce(page);
  expect(Number(await result.getAttribute('data-rise'))).toBeLessThan(-5);
  await expect(result).toContainText(/Отлично|Близко|Great|Close/);
  await page.waitForTimeout(300);
  expect(await hasUserLine(page)).toBe(true);
});

test('once the voice is calibrated, the calibration hint goes away', async ({ page }) => {
  await page.addInitScript(() => {
    const history = { 1: [260], 2: [190], 3: [165], 4: [200] };
    localStorage.setItem('tonelab.pitchHistory', JSON.stringify(history));
  });
  await page.goto('/');
  await page.getByRole('radio', { name: /mà/ }).click();
  const result = await recordOnce(page);
  await expect(result).toHaveAttribute('data-closest', '4');
  await expect(page.getByTestId('calibration')).toHaveCount(0);
});
