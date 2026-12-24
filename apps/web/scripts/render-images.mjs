/**
 * Renders the PNG icons, the link preview and the README screenshots.
 * Needs the built site and the voice fixtures, which the e2e run creates:
 *   pnpm --filter @tonelab/web e2e && pnpm --filter @tonelab/web images
 */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const file = (path) => new URL(`../${path}`, import.meta.url).pathname;
const svg = readFileSync(file('public/icon.svg'), 'utf8');
const inner = svg.replace(/<\/?svg[^>]*>/g, '').replace(/<rect[^>]*>/, '');
const BACKGROUND = '#14161a';

const server = await preview({ root: file('.'), preview: { port: 4199 }, logLevel: 'error' });
const browser = await chromium.launch();

async function icon(path, size, { full }) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // Systems cut a full-bleed icon to their own shape, so the drawing keeps to the safe middle.
  const art = full
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${BACKGROUND}"/><g transform="translate(51 51) scale(.8)">${inner}</g></svg>`
    : svg;
  await page.setContent(
    `<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${art}`,
  );
  await page.screenshot({ path: file(path), omitBackground: !full });
  await page.close();
}
await icon('public/icon-192.png', 192, { full: false });
await icon('public/icon-512.png', 512, { full: false });
await icon('public/icon-maskable-512.png', 512, { full: true });
await icon('public/apple-touch-icon.png', 180, { full: true });

const look = {
  viewport: { width: 860, height: 640 },
  deviceScaleFactor: 2,
  locale: 'ru-RU',
  colorScheme: 'light',
};

// A synthetic 高兴 from the e2e fixtures plays the learner.
const speaker = await chromium.launch({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${file('e2e/fixtures/word.wav')}`,
  ],
});
const words = await (await speaker.newContext(look)).newPage();
await words.goto('http://localhost:4199/words');
await words.getByRole('radio', { name: '高兴' }).click();
await words.getByTestId('record').click();
await words.getByTestId('syllable').nth(1).waitFor();
await words.waitForTimeout(300);
await words.screenshot({ path: file('../../docs/images/tones.png'), fullPage: true });
await speaker.close();

const page = await (await browser.newContext(look)).newPage();
await page.goto('http://localhost:4199/reading');
await page.getByRole('button', { name: 'Взять пример' }).click();
const word = page.getByTestId('annotated').getByRole('button', { name: '毅然' });
await word.click();
await page.getByRole('button', { name: 'Добавить в повторение' }).click();
await page.getByRole('button', { name: /Убрать/ }).waitFor();
await page.screenshot({ path: file('../../docs/images/reading.png') });
await page.getByRole('link', { name: /^Повторение/ }).click();
await page.getByRole('button', { name: 'Показать ответ' }).click();
await page.getByRole('button', { name: /^Хорошо/ }).waitFor();
await page.screenshot({ path: file('../../docs/images/review.png') });

const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await card.setContent(`<style>
  * { margin: 0; box-sizing: border-box }
  body { width: 1200px; height: 630px; padding: 80px; background: ${BACKGROUND}; color: #e9eaee;
         font-family: system-ui, 'PingFang SC', sans-serif; display: grid; align-content: center }
  svg { width: 200px; height: 200px; margin-bottom: 32px }
  h1 { font-size: 96px } p { font-size: 40px; color: #9aa1ae; margin-top: 16px }
</style>${svg}<h1>Tonelab 声调</h1><p>Mandarin tones, reading at your HSK level, spaced repetition</p>`);
await card.screenshot({ path: file('public/og.png') });

await browser.close();
await server.close();
