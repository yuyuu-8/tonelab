import { expect, test, type Page } from '@playwright/test';
import { fakeMic } from './fixtures';
import { hasUserLine } from './record';

// Fake microphone: a synthetic 高兴, tones 1 + 4.
test.use(fakeMic('word'));

async function say(page: Page, word: string) {
  await page.goto('/words');
  await page.getByRole('button', { name: /Случайное|Random/ }).waitFor();
  const [first, second] = word === '高兴' ? [0, 3] : [3, 0];
  await page.getByRole('radiogroup').nth(0).getByRole('radio').nth(first).click();
  await page.getByRole('radiogroup').nth(1).getByRole('radio').nth(second).click();
  await page.getByRole('radio', { name: word }).click();
  await page.getByTestId('record').click();
  // No second click: the recording stops by itself after the word.
  const syllables = page.getByTestId('syllable');
  await expect(syllables).toHaveCount(2);
  return syllables;
}

test('a word is recorded hands-free and both syllables are graded', async ({ page }) => {
  const syllables = await say(page, '高兴');
  await expect(syllables.nth(0)).toHaveAttribute('data-verdict', /great|close/);
  await expect(syllables.nth(1)).toHaveAttribute('data-verdict', /great|close/);

  await page.waitForTimeout(300);
  expect(await hasUserLine(page)).toBe(true);
  await page.setViewportSize({ width: 600, height: 900 });
  await page.waitForTimeout(300);
  expect(await hasUserLine(page)).toBe(true);
});

test('saying 1 + 4 for a 4 + 1 word is called wrong', async ({ page }) => {
  const syllables = await say(page, '大家');
  await expect(syllables.nth(0)).toHaveAttribute('data-verdict', 'off');
  await expect(syllables.nth(1)).toHaveAttribute('data-verdict', 'off');
});

test('the native recording is served', async ({ page, request }) => {
  await page.goto('/words');
  const response = await request.get('/audio/words/9ad8-5174.mp3');
  expect(response.headers()['content-type']).toContain('audio');
});
