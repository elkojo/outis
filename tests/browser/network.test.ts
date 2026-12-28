import { readdirSync } from 'node:fs';
import { buildDocx } from '../docx-file';
import { expect, SITE, test } from './site';

const workerScript = () => `${SITE}assets/${readdirSync('dist/assets').find((f) => f.startsWith('model.worker'))}`;

/** Starts a worker from a blob, as the app does, that first tries to reach another server. */
const leakFromWorker = () =>
  new Promise<string>((resolve) => {
    const code = `fetch('https://leak.example/worker').then(() => postMessage('sent'), () => postMessage('blocked'))`;
    const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
    worker.onmessage = (event) => resolve(event.data);
    worker.onerror = () => resolve('no worker');
  });

test('loading the page and the model contacts only the own site', async ({ page, network }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('');
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'ready');
  expect(network.requests.some((r) => r.url().endsWith('model_q4e.onnx'))).toBe(true);
  expect(network.strays()).toEqual([]);
  expect(errors).toEqual([]);
});

test('a text or Word file loads neither the PDF engine nor the reader for scans', async ({ page, network }) => {
  const files = [{ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('Prodávající: Jiřina Dvořáková') }, { name: 'a.docx', mimeType: '', buffer: await buildDocx() }];
  for (const file of files) {
    await page.goto('');
    await page.locator('#file').setInputFiles(file);
    await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
  }
  expect(network.requests.map((r) => r.url()).filter((url) => /assets\/(?:ocr|pdf)|pdf\.worker|prepare\.worker|tesseract|traineddata/.test(url))).toEqual([]);
});

for (const path of ['restore/', 'help/', 'support/', 'trust/', 'check/']) {
  test(`${path} opens and contacts only the own site`, async ({ page, network }) => {
    expect((await page.goto(path))?.status()).toBe(200);
    expect(network.strays()).toEqual([]);
  });
}

test('the security policy blocks other addresses, from the page and from a worker', async ({ page, network }) => {
  await page.goto('help/');
  const attempt = (url: string) => page.evaluate((u) => fetch(u).then(() => 'sent', () => 'blocked'), url);
  expect(await attempt('https://leak.example/page')).toBe('blocked');
  expect(await attempt('http://localhost:4173/another-project/')).toBe('blocked');
  expect(await page.evaluate(leakFromWorker)).toBe('blocked');
  expect(network.requests.filter((r) => r.url().includes('leak.example'))).toEqual([]);
});

test('the app starts its worker from a blob, so the policy applies to it', async ({ page }) => {
  await page.goto('');
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'ready');
  expect(page.workers().map((w) => w.url().split(':')[0])).toEqual(['blob']);
  expect(await page.workers()[0]!.evaluate(() => fetch('https://leak.example/app').then(() => 'sent', () => 'blocked'))).toBe('blocked');
  expect(workerScript()).toContain('model.worker');
});

test.describe('the network test itself', () => {
  // With the policy switched off, stray requests leave the page. The log must notice each kind.
  test.use({ bypassCSP: true });
  test('notices stray requests', async ({ page, context, network, browserName }) => {
    await context.route('https://leak.example/**', (route) => route.fulfill({ body: 'ok' }));
    await page.goto('help/');
    await page.evaluate(async () => {
      await fetch('https://leak.example/page');
      await fetch('icon.svg?name=Novak').catch(() => {});
      await fetch(location.href, { method: 'POST', body: 'Novak' });
    });
    await page.evaluate(leakFromWorker);
    const strays = network.strays().join('\n');
    // The test tool does not see what workers ask for in WebKit. There the server is the only witness for them.
    const worker = browserName === 'webkit' ? [] : ['leak.example/worker'];
    for (const part of ['leak.example/page', '?name=Novak', 'POST', ...worker]) expect(strays).toContain(part);
  });
});
