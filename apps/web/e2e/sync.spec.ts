import { expect, test, type Browser, type Page } from '@playwright/test';

async function device(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('tonelab.lang', 'en'));
  return page;
}
async function addWord(page: Page, sentence: string, word: string) {
  await page.goto('/reading');
  await page.getByRole('textbox').fill(sentence);
  await page.getByRole('button', { name: 'Analyze' }).click();
  await page.getByTestId('annotated').getByRole('button', { name: word }).click();
  await page.getByRole('button', { name: 'Add to review' }).click();
  await expect(page.getByRole('button', { name: 'In review. Remove' })).toBeVisible();
}
const synced = (page: Page) => expect(page.getByTestId('sync-status')).toContainText('Sync is on');
const syncNow = async (page: Page) => {
  await page.getByRole('button', { name: 'Sync now' }).click();
  await synced(page);
};
const all = (page: Page, count: number) =>
  expect(page.getByText(`All words: ${count}`)).toBeVisible();

test('two devices merge their decks and keep answers given offline', async ({ browser }) => {
  const computer = await device(browser);
  await addWord(computer, '他毅然辞职。', '毅然');
  await computer.getByRole('link', { name: /^Review/ }).click();
  await computer.getByRole('button', { name: 'Turn on sync' }).click();
  const recovery = await computer.getByTestId('recovery-code').innerText();
  await computer.getByRole('button', { name: 'I saved the code' }).click();
  await synced(computer);
  await computer.getByRole('button', { name: 'Connect a device' }).click();
  await expect(computer.getByRole('img', { name: /QR/ })).toBeVisible();
  const code = (await computer.getByTestId('link-code').innerText()).replace('-', '');

  // The phone has a word of its own and opens the link from the QR code.
  const phone = await device(browser);
  await addWord(phone, '这很蹊跷。', '蹊跷');
  await phone.goto(`/review#connect=${code}`);
  await phone.getByRole('button', { name: 'Connect', exact: true }).click();
  expect(phone.url()).not.toContain(code);
  await synced(phone);
  await all(phone, 2);
  await computer.getByRole('button', { name: 'Back' }).click();
  await syncNow(computer);
  await all(computer, 2);

  // An answer without a network reaches the other device later.
  await phone.context().setOffline(true);
  await phone.getByRole('button', { name: 'Show the answer' }).click();
  await phone.getByRole('button', { name: /^Easy/ }).click();
  await expect(phone.getByTestId('left')).toHaveText('1 card left today');
  await expect(phone.getByTestId('sync-status')).toContainText('Cannot reach the server');
  await phone.context().setOffline(false);
  await synced(phone);
  await syncNow(computer);
  await expect(computer.getByTestId('left')).toHaveText('1 card left today');

  // A deleted word does not come back.
  await computer.getByText('All words: 2').click();
  await computer.getByRole('button', { name: 'Delete 蹊跷' }).click();
  await syncNow(computer);
  await syncNow(phone);
  await all(phone, 1);

  // All devices lost: the recovery code brings the deck back.
  const replacement = await device(browser);
  await replacement.goto('/review');
  await replacement.getByRole('button', { name: 'Enter a code' }).click();
  await replacement.getByRole('textbox').fill('WRONG');
  await replacement.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(replacement.getByText('The code did not work')).toBeVisible();
  await replacement.getByRole('textbox').fill(recovery);
  await replacement.getByRole('button', { name: 'Connect', exact: true }).click();
  await all(replacement, 1);

  // Deleting the server copy leaves the cards in the browsers.
  await replacement.getByText('More actions').click();
  await replacement.getByRole('button', { name: 'Delete server data' }).click();
  await replacement.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(replacement.getByRole('button', { name: 'Turn on sync' })).toBeVisible();
  await all(replacement, 1);
  await phone.getByRole('button', { name: 'Sync now' }).click();
  await expect(phone.getByText('This device was disconnected')).toBeVisible();
  await all(phone, 1);
});
