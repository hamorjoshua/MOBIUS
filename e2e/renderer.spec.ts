import assert from 'node:assert/strict';
import {after, before, test, type TestContext} from 'node:test';
import {chromium, devices, type Browser, type Page} from 'playwright';
import {preview, type PreviewServer} from 'vite';

let server: PreviewServer;
let browser: Browser;

before(async () => {
  server = await preview({preview: {host: '127.0.0.1', port: 0}});
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function openGame(t: TestContext, webgl = true) {
  const page = await browser.newPage({...devices['iPhone SE'], viewport: {width: 375, height: 667}});
  const errors: Error[] = [];
  page.on('pageerror', error => errors.push(error));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  if (!webgl) await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, type, ...args) {
      return type === 'webgl2' ? null : getContext.call(this, type, ...args);
    } as typeof getContext;
  });
  await page.goto(server.resolvedUrls!.local[0]);
  await page.locator(webgl ? '.board-3d canvas' : '.fold-sheet').waitFor();
  return page;
}

function cell(page: Page, name: string) {
  return page.locator('.cell[aria-label^="' + name + ' "]');
}

async function drag(page: Page, from: string, to: string, fraction: number) {
  const point = async (name: string) => {
    const rect = (await cell(page, name).boundingBox())!;
    return {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2};
  };
  const a = await point(from), b = await point(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + (b.x - a.x) * fraction, a.y + (b.y - a.y) * fraction, {steps: 4});
}

async function release(page: Page) {
  await page.mouse.up();
  await page.locator('.surface:not([aria-busy="true"])').waitFor();
}

test('short and cancelled drags return, one reverse drag wins and survives offline reload', async t => {
  const page = await openGame(t);
  await drag(page, 'C1', 'C2', 0.35);
  await release(page);
  assert.equal(await page.locator('.cell').count(), 9);
  await drag(page, 'C1', 'C2', 0.7);
  assert.equal(await page.locator('.board-3d .contact-mark').textContent(), '+1 goal');
  await page.keyboard.press('Escape');
  await release(page);
  assert.equal(await page.locator('.cell').count(), 9);
  assert.equal(await page.locator('.board-3d .contact-mark').count(), 0);
  await drag(page, 'C2', 'C1', 0.7);
  await release(page);
  assert.match(await page.locator('.message').innerText(), /Victory/);
  assert.equal(await cell(page, 'C1').getAttribute('aria-label'), 'C1 anchor, 2 paper layers, +1 goal');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.reload();
  await page.locator('.board-3d canvas').waitFor();
  assert.match(await page.locator('.message').innerText(), /Victory/);
});

test('blocked folds and pinches explain the obstruction without committing', async t => {
  const page = await openGame(t);
  await page.locator('[data-do="pick"]').click();
  await page.locator('[data-do="play-Two rings-31"]').click();
  await drag(page, 'D2', 'D3', 1);
  await release(page);
  assert.match(await page.locator('.message').innerText(), /Two rings/);
  assert.equal(await page.locator('.cell.goal').count(), 2);
  assert.equal(await page.locator('.cell').count(), 16);
  await page.locator('[data-do="pick"]').click();
  await page.locator('[data-do="play-walls"]').click();
  await page.locator('[data-do="pinch"]').click();
  await cell(page, 'A1').press('Enter');
  assert.match(await page.locator('.message').innerText(), /wall/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['mobius.run']).state.moves), 0);
});

test('keyboard play with reduced motion preserves collision labels', async t => {
  const page = await openGame(t);
  await page.emulateMedia({reducedMotion: 'reduce'});
  await cell(page, 'C1').press('Enter');
  await cell(page, 'C2').press('Enter');
  await page.locator('.message strong').waitFor();
  assert.match(await page.locator('.message').innerText(), /Victory/);
  assert.equal(await page.locator('.board-3d .contact-mark').textContent(), '+1 goal');
});

test('tapping twice turns the selected plate clockwise and spends one pinch', async t => {
  const page = await openGame(t);
  await page.locator('[data-do="pick"]').click();
  await page.locator('[data-do="play-opening"]').click();
  await page.locator('[data-do="pinch"]').click();
  const tile = (await cell(page, 'B2').boundingBox())!;
  const tap = () => page.touchscreen.tap(tile.x + tile.width / 2, tile.y + tile.height / 2);
  await tap();
  assert.equal(await page.locator('.cell.selected').count(), 4);
  await tap();
  await page.locator('.surface:not([aria-busy="true"])').waitFor();
  assert.equal(await cell(page, 'B3').getAttribute('aria-label'), 'B3 anchor');
  assert.equal(await cell(page, 'C3').getAttribute('aria-label'), 'C3 empty');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['mobius.run']).state.charges), 3);
});

test('losing the context during a flip keeps the committed move on the 2D board', async t => {
  const page = await openGame(t);
  await drag(page, 'C1', 'C2', 0.65);
  await page.mouse.up();
  await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await page.locator('.fold-sheet').waitFor();
  assert.equal(await page.locator('.cell').count(), 6);
  assert.match(await page.locator('.message').innerText(), /Victory/);
});

test('without WebGL the original controls still work', async t => {
  const page = await openGame(t, false);
  await cell(page, 'C1').click();
  await page.locator('[data-do="commit"]').click();
  assert.match(await page.locator('.message').innerText(), /Victory/);
});
