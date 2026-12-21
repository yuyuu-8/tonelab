import { expect, type Page } from '@playwright/test';

/** Records ~1.6 s from the (fake) microphone and returns the result line. */
export async function recordOnce(page: Page) {
  const button = page.getByTestId('record');
  await button.click();
  await expect(button).toHaveAttribute('data-status', 'recording');
  await page.waitForTimeout(1600);
  await button.click();
  await expect(button).toHaveAttribute('data-status', 'idle');
  const result = page.getByTestId('result');
  await expect(result).toBeVisible();
  return result;
}
