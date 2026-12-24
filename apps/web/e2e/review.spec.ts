import { expect, test, type Page } from '@playwright/test';

const card = (page: Page) => page.getByTestId('card');
const grade = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}`) });

test('a word goes from a text to review and comes back days later', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-24T20:00:00') });
  await page.addInitScript(() => localStorage.setItem('tonelab.lang', 'en'));
  await page.goto('/review');
  await expect(page.getByText('No cards yet')).toBeVisible();

  await page.getByRole('link', { name: 'Go to reading' }).click();
  await page.getByRole('textbox').fill('你好！他毅然辞职。再见。');
  await page.getByRole('button', { name: 'Analyze' }).click();
  for (const word of ['毅然', '辞职']) {
    await page.getByTestId('annotated').getByRole('button', { name: word }).click();
    await page.getByRole('button', { name: 'Add to review' }).click();
    await expect(page.getByRole('button', { name: 'In review. Remove' })).toBeVisible();
    await page.clock.runFor(1000);
  }

  await page.getByRole('link', { name: /^Review/ }).click();
  await expect(page.getByTestId('left')).toHaveText('2 cards left today');
  await expect(card(page)).toContainText('他毅然辞职。');
  await expect(card(page)).not.toContainText('yì rán');
  await page.keyboard.press('Space');
  await expect(card(page)).toContainText('yì rán');
  await expect(grade(page, 'Good')).toContainText('10 min');
  await grade(page, 'Easy').click();

  // The second word: a slip is taken back, then the word is finished.
  await expect(page.getByTestId('left')).toHaveText('1 card left today');
  await page.keyboard.press('Space');
  await page.keyboard.press('4');
  await expect(page.getByTestId('done')).toContainText('That is all for today');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card(page).locator('.review-word')).toHaveText('辞职');
  await page.keyboard.press('Enter');
  await page.keyboard.press('4');
  await expect(page.getByTestId('done')).toContainText('Next review');

  // Progress survives a reload, and the site itself says when a word is due.
  await page.reload();
  await expect(page.getByTestId('done')).toBeVisible();
  await page.clock.setSystemTime(new Date('2027-01-10T08:00:00'));
  await page.reload();
  await expect(page.getByRole('link', { name: /^Review/ })).toContainText('2');
  await expect(card(page)).toBeVisible();

  await page.getByText('All words: 2').click();
  await page.getByRole('button', { name: 'Delete 毅然' }).click();
  await expect(page.getByText('All words: 1')).toBeVisible();
});

test('translations follow the interface language, in saved cards too', async ({ page }) => {
  await page.goto('/reading');
  const language = page.getByLabel(/Язык интерфейса|Interface language/);
  await language.selectOption('en');
  await page.getByRole('textbox').fill('他毅然辞职。');
  await page.getByRole('button', { name: 'Analyze' }).click();
  await page.getByTestId('annotated').getByRole('button', { name: '毅然' }).click();
  await expect(page.getByRole('complementary')).toContainText('resolutely');
  await page.getByRole('button', { name: 'Add to review' }).click();
  await language.selectOption('ru');
  await expect(page.getByRole('complementary')).toContainText('решительно');

  await page.getByRole('link', { name: /^Повторение/ }).click();
  await page.getByText('Все слова: 1').click();
  await expect(page.locator('.deck')).toContainText('решительно');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(card(page)).toContainText('решительно, твёрдо');
});
