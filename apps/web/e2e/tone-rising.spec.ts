import { expect, test } from '@playwright/test';
import { fakeMic } from './fixtures';
import { recordOnce } from './record';

// Fake microphone: a synthetic voice gliding 160 → 260 Hz (tone 2 shape).
test.use(fakeMic('rising'));

test('a rising voice is shown as a rise and fits tone 2 better than tone 4', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: /má/ }).click();
  const result = await recordOnce(page);
  expect(Number(await result.getAttribute('data-rise'))).toBeGreaterThan(5);
  await expect(result).toHaveAttribute('data-closest', '2');
  await expect(page.getByTestId('calibration')).toBeVisible();
  const asTone2 = Number(await result.getAttribute('data-distance'));

  // Same recording, scored against tone 4.
  await page.getByRole('radio', { name: /mà/ }).click();
  const asTone4 = Number(await page.getByTestId('result').getAttribute('data-distance'));
  expect(asTone4).toBeGreaterThan(asTone2);
});

test('stopping while the microphone is still starting does not leave it recording', async ({
  page,
}) => {
  // Slow the permission step down so the second click is guaranteed to land during "starting".
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (constraints) =>
      new Promise((resolve) => setTimeout(resolve, 800)).then(() => original(constraints));
  });
  await page.goto('/');
  const button = page.getByTestId('record');
  await button.click();
  await expect(button).toHaveAttribute('data-status', 'starting');
  await button.click();
  await page.waitForTimeout(1500);
  // A one-shot read on purpose: a retrying assertion would wait for the 4 s auto-stop and hide the bug.
  expect(await button.getAttribute('data-status')).toBe('idle');
});
