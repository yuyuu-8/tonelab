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

/** Whether the plot shows the learner's line, i.e. has pixels of the accent colour. */
export const hasUserLine = (page: Page) =>
  page.locator('canvas.contour').evaluate((canvas: HTMLCanvasElement) => {
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.fillStyle = getComputedStyle(canvas).getPropertyValue('--accent').trim();
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === r && data[i + 1] === g && data[i + 2] === b && data[i + 3] === 255) count++;
    return count > 100;
  });
