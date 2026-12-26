/**
 * Records docs/images/demo.gif: a word is said and graded, a text is read, a card is reviewed.
 * Needs the built site and the voice fixtures, which the e2e run creates:
 *   pnpm --filter @tonelab/web e2e && pnpm --filter @tonelab/web demo
 */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import gifenc from 'gifenc';
import { PNG } from 'pngjs';
import { preview } from 'vite';

const { applyPalette, GIFEncoder, quantize } = gifenc;
const file = (path) => new URL(`../${path}`, import.meta.url).pathname;
const SIZE = { width: 800, height: 930 };
/** Frames closer together than this are dropped, ms. */
const MIN_STEP = 80;

const server = await preview({ root: file('.'), preview: { port: 4198 }, logLevel: 'error' });
const browser = await chromium.launch({
  args: [
    '--disable-audio-output',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    // A synthetic 高兴 plays the learner.
    `--use-file-for-fake-audio-capture=${file('e2e/fixtures/word.wav')}%noloop`,
  ],
});
const context = await browser.newContext({
  viewport: SIZE,
  locale: 'ru-RU',
  colorScheme: 'light',
  serviceWorkers: 'block',
});
// Headless Chrome draws no pointer.
await context.addInitScript(() => {
  const draw = () => {
    const pointer = document.createElement('div');
    pointer.style.cssText =
      'position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px;border-radius:50%;z-index:99;' +
      'background:rgba(30,30,40,.35);border:2px solid #fff;box-shadow:0 0 3px #0008;pointer-events:none;' +
      'transition:scale .12s;translate:400px 700px';
    document.body.append(pointer);
    addEventListener(
      'mousemove',
      (e) => (pointer.style.translate = `${e.clientX}px ${e.clientY}px`),
    );
    addEventListener('mousedown', () => (pointer.style.scale = '.6'));
    addEventListener('mouseup', () => (pointer.style.scale = '1'));
  };
  if (document.body) draw();
  else addEventListener('DOMContentLoaded', draw);
});
// No API runs here; the page looks as it does on the site.
await context.route('**/api/features', (route) =>
  route.fulfill({ json: { simplify: true, sync: true } }),
);
const page = await context.newPage();
const pause = (ms) => page.waitForTimeout(ms);
async function click(target) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  await pause(250);
  await page.mouse.down();
  await pause(120);
  await page.mouse.up();
}

await page.goto('http://localhost:4198/words');
await page.getByRole('radiogroup').nth(1).getByRole('radio').nth(3).click();
await page.getByRole('radio', { name: '高兴' }).waitFor();
await page.waitForLoadState('networkidle');

const frames = [];
const cdp = await context.newCDPSession(page);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  frames.push({ data, at: metadata.timestamp * 1000 });
  void cdp.send('Page.screencastFrameAck', { sessionId });
});
await cdp.send('Page.startScreencast', { format: 'png' });

await pause(500);
await click(page.getByTestId('record'));
await page.getByTestId('syllable').nth(1).waitFor();
await pause(2200);

await click(page.getByRole('link', { name: 'Чтение' }));
await click(page.getByRole('button', { name: 'Взять пример' }));
await pause(900);
await click(page.getByTestId('annotated').getByRole('button', { name: '毅然' }));
await pause(1400);
await click(page.getByRole('button', { name: 'Добавить в повторение' }));
await pause(700);

await click(page.getByRole('link', { name: /^Повторение/ }));
await pause(900);
await click(page.getByRole('button', { name: 'Показать ответ' }));
await pause(1400);
await click(page.getByRole('button', { name: /^Хорошо/ }));
await pause(1200);
const end = Date.now();
await cdp.send('Page.stopScreencast');
await browser.close();
await server.close();

// The last frame before a still moment is the one that stays on the screen, so it always counts.
let last = -Infinity;
const kept = frames.filter(({ at }, i) => {
  if (at - last < MIN_STEP && (frames[i + 1]?.at ?? end) - at < MIN_STEP) return false;
  last = at;
  return true;
});
const gif = GIFEncoder();
kept.forEach(({ data, at }, i) => {
  const { data: pixels, width, height } = PNG.sync.read(Buffer.from(data, 'base64'));
  const palette = quantize(pixels, 64);
  const delay = Math.round((kept[i + 1]?.at ?? end) - at);
  gif.writeFrame(applyPalette(pixels, palette), width, height, { palette, delay });
});
gif.finish();
writeFileSync(file('../../docs/images/demo.gif'), gif.bytes());
console.log(
  `${kept.length} frames, ${((end - kept[0].at) / 1000).toFixed(1)} s, ` +
    `${(gif.bytes().length / 1e6).toFixed(1)} MB`,
);
