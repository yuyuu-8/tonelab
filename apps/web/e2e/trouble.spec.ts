import { expect, test } from '@playwright/test';

test.use({ locale: 'en-US' });

test('a recording that cannot be played says so', async ({ page }) => {
  await page.route('**/audio/**', (route) => route.fulfill({ status: 404 }));
  await page.goto('/words');
  await page.getByRole('button', { name: 'Listen' }).click();
  await expect(page.getByRole('alert')).toContainText('Could not play it');
});

test('explains what the microphone is waiting for, and that it is refused', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((_, reject) =>
        setTimeout(() => reject(new DOMException('no', 'NotAllowedError')), 2500),
      );
  });
  await page.goto('/words');
  await page.getByTestId('record').click();
  await expect(page.getByText('waiting for permission')).toBeVisible();
  await expect(page.getByText('Microphone access is blocked')).toBeVisible();
});

test('notices a microphone that gives no sound at all', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.resolve(new AudioContext().createMediaStreamDestination().stream);
  });
  await page.goto('/');
  await page.getByTestId('record').click();
  await expect(page.getByTestId('record')).toHaveAttribute('data-status', 'recording');
  await page.waitForTimeout(500);
  await page.getByTestId('record').click();
  await expect(page.getByText('not a sound comes from it')).toBeVisible();
});

test('gives up when the audio engine hangs', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.resolve(new AudioContext().createMediaStreamDestination().stream);
    AudioWorklet.prototype.addModule = () => new Promise(() => {});
  });
  await page.goto('/words');
  await page.getByTestId('record').click();
  await expect(page.getByText('Could not start the microphone')).toBeVisible({ timeout: 8000 });
});
