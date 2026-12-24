import { expect, test, type Page } from '@playwright/test';

const TEXT = '他住在上海，喜欢看小说。\n政府很蹊跷。';

async function open(page: Page, text = TEXT) {
  await page.addInitScript(() => localStorage.setItem('tonelab.lang', 'en'));
  await page.goto('/reading');
  await page.getByRole('textbox').fill(text);
  await page.getByRole('button', { name: 'Analyze' }).click();
}

const word = (page: Page, text: string) =>
  page.getByTestId('annotated').getByRole('button', { name: text, exact: true });

test('marks words by level and translates on click', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('annotated')).toHaveText(TEXT, { useInnerText: true });
  await expect(word(page, '喜欢')).toHaveAttribute('data-level', '1');
  await expect(word(page, '喜欢')).not.toHaveClass(/above/);
  await expect(word(page, '政府')).toHaveClass(/above/);
  await expect(word(page, '上海')).toHaveAttribute('data-level', 'n');

  await word(page, '小说').click();
  const card = page.getByRole('complementary');
  await expect(card).toContainText('xiǎo shuō');
  await expect(card).toContainText('novel');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();

  await page.getByRole('radio', { name: 'HSK 5' }).click();
  await expect(word(page, '政府')).not.toHaveClass(/above/);
});

test('says so when there is no server for simplification', async ({ page }) => {
  await open(page);
  await expect(page.getByText('Simplification is unavailable')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Simplify/ })).toHaveCount(0);
});

test('simplifies the text and keeps the original at hand', async ({ page }) => {
  await page.route('**/api/features', (route) => route.fulfill({ json: { simplify: true } }));
  let calls = 0;
  await page.route('**/api/simplify', (route) => {
    calls++;
    expect(route.request().postDataJSON()).toEqual({ text: TEXT, level: 4 });
    if (calls === 1) return route.fulfill({ status: 429, json: { error: 'rate_limited' } });
    return route.fulfill({ json: { text: '他很好。' } });
  });
  await open(page);
  const button = page.getByRole('button', { name: 'Simplify to HSK 4' });
  await button.click();
  await expect(page.getByText('limit is used up')).toBeVisible();
  await button.click();
  await expect(page.getByTestId('annotated')).toHaveText('他很好。');
  await expect(page.getByText('Rewritten by a language model')).toBeVisible();
  await page.getByRole('button', { name: 'Show the original' }).click();
  await expect(page.getByTestId('annotated')).toContainText('政府');
});

test('fits a phone, and no line starts with a comma', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, '他们都很喜欢，'.repeat(12));
  await expect(page.getByTestId('annotated')).toBeVisible();
  const layout = await page.evaluate(() => {
    const box = document.querySelector('[data-testid=annotated]')!;
    const groups = Array.from(box.querySelectorAll('.token-group')).filter((g) =>
      g.textContent!.endsWith('，'),
    );
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      commas: groups.length,
      broken: groups.filter((g) => g.getClientRects().length > 1).length,
    };
  });
  expect(layout).toEqual({ overflow: false, commas: 12, broken: 0 });
});
