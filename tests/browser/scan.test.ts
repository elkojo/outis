import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { buildPdf } from '../pdf-file';
import { printed, scan, scanPdf } from '../scan-file';
import { expect, test } from './site';

test.use({ locale: 'cs-CZ' });

const pick = async (page: Page, ...files: { name: string; mimeType: string; data: Uint8Array }[]) => {
  await page.goto('');
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'ready');
  await page.locator('#file').setInputFiles(files.map(({ name, mimeType, data }) => ({ name, mimeType, buffer: Buffer.from(data) })));
};
const pdf = (data: Uint8Array) => ({ name: 'sken.pdf', mimeType: 'application/pdf', data });
const ofReader = (url: string) => url.includes('/assets/ocr/') || url.includes('prepare.worker');
const savePdf = async (page: Page) => {
  await page.locator('#confirm').check();
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 40_000 }), page.locator('#download-document').click()]);
  return await file.path();
};
const textOf = (path: string) => execFileSync('pdftotext', ['-layout', path, '-']).toString().replace(/\s+/g, ' ');

test('a scan: asked, read, reviewed on its picture, saved, and nothing leaves the browser', async ({ page, network, browserName }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  const workers: string[] = [];
  page.on('worker', (w) => workers.push(w.url()));
  await pick(page, pdf(await scanPdf({ picture: scan('cs', 'skewed') }, { picture: scan('cs', 'clean'), lying: 90 })));

  // The language of the interface is only a proposal, and nothing is loaded before the answer.
  await expect(page.locator('#question')).toContainText('strana 1-2');
  await expect(page.locator('#scan-language')).toHaveValue('cs');
  await expect(page.locator('#skip-pages')).toHaveCount(0);
  expect(network.requests.filter((r) => ofReader(r.url()))).toEqual([]);
  await page.locator('#read-pages').click();
  await expect(page.locator('#scanned')).toContainText('strana 1-2', { timeout: 40_000 });
  expect(network.requests.filter((r) => ofReader(r.url())).length).toBeGreaterThan(3);
  await expect(page.locator('#view-pages')).toHaveAttribute('aria-pressed', 'true');

  // What was read is underlined, what is hidden is covered, and a click on a word changes that.
  const sheet = page.locator('.sheet').first();
  await expect(sheet.locator('.read').first()).toBeAttached({ timeout: 10_000 });
  const lines = await sheet.locator('.read').count();
  expect(lines).toBeGreaterThan(8);
  const covers = await sheet.locator('.cover').count();
  expect(covers).toBeGreaterThan(8);
  const cover = (await sheet.locator('.cover').first().boundingBox())!;
  await page.mouse.click(cover.x + cover.width / 2, cover.y + cover.height / 2);
  await expect(sheet.locator('.cover')).not.toHaveCount(covers);
  await page.mouse.click(cover.x + cover.width / 2, cover.y + cover.height / 2);
  await expect(sheet.locator('.cover')).toHaveCount(covers);
  // A word nobody found: the first one of the first line.
  const line = (await sheet.locator('.read').first().boundingBox())!;
  await page.mouse.click(line.x + 6, line.y + line.height / 2);
  await expect(sheet.locator('.cover')).toHaveCount(covers + 1);
  await page.locator('#undo').click();
  await expect(sheet.locator('.cover')).toHaveCount(covers);

  // A suggestion leads to its place on the picture.
  await page.locator('#uncertain-context, #suggestion-0').first().click();
  await expect(page.locator('.sheet .here').first()).toBeInViewport({ timeout: 10_000 });

  const path = await savePdf(page);
  const text = textOf(path);
  const read = await page.locator('#document').textContent();
  const values = printed('cs').values.filter((v) => /\p{L}{4}|\d{4}/u.test(v) && read!.includes(v));
  expect(values.length).toBeGreaterThan(20);
  expect(values.filter((v) => text.includes(v)).length).toBeLessThanOrEqual(1);
  expect(text).toMatch(/\[PERSON_\d+\]/);
  // Two readers, started twice: for reading and for the last check. The page promises that this is loaded once.
  // The WebKit of the tests has no disk cache, like a private window, so it says nothing about that.
  if (browserName !== 'webkit') for (const file of ['ces.traineddata', 'eng.traineddata', '-lstm.wasm.js']) expect(network.arrived(file), file).toBe(1);

  expect(workers.filter((url) => !url.startsWith('blob:'))).toEqual([]);
  expect(network.strays()).toEqual([]);
  expect(errors).toEqual([]);
});

/** A photo as a phone stores it: held sideways, with the place and the name of the owner inside. */
function phonePhoto(jpg: Uint8Array): Uint8Array {
  const owner = Buffer.from('Karel Svoboda, 49.1951 N 16.6068 E\0', 'latin1');
  const entry = (tag: number, type: number, count: number, value: number) => {
    const out = Buffer.alloc(12);
    out.writeUInt16BE(tag, 0);
    out.writeUInt16BE(type, 2);
    out.writeUInt32BE(count, 4);
    if (type === 3) out.writeUInt16BE(value, 8);
    else out.writeUInt32BE(value, 8);
    return out;
  };
  // Two entries: turn clockwise by 90 degrees, and the owner.
  const tiff = Buffer.concat([Buffer.from('MM\0*\0\0\0\x08\0\x02', 'latin1'), entry(0x0112, 3, 1, 6), entry(0x013b, 2, owner.length, 8 + 2 + 24 + 4), Buffer.alloc(4), owner]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpg.subarray(0, 2), head, body, jpg.subarray(2)]);
}

test('photos of pages become one document in the order of their names, without what the camera stored', async ({ page }) => {
  test.setTimeout(90_000);
  const photo = phonePhoto(scan('sk', 'photo'));
  expect(Buffer.from(photo).includes('Karel Svoboda')).toBe(true);
  await pick(page, { name: 'IMG_10.jpg', mimeType: 'image/jpeg', data: scan('en', 'pale') }, { name: 'IMG_9.jpg', mimeType: 'image/jpeg', data: photo });
  await page.locator('#scan-language').selectOption('sk');
  await page.locator('#read-pages').click();
  await expect(page.locator('#scanned')).toContainText('strana 1-2', { timeout: 40_000 });
  const text = (await page.locator('#document').textContent())!;
  const [slovak, english] = [printed('sk').text, printed('en').text].map((t) => text.indexOf(t.slice(0, 5)));
  expect(slovak).toBeGreaterThanOrEqual(0);
  expect(english).toBeGreaterThan(slovak!);

  const path = await savePdf(page);
  expect(readFileSync(path).includes('Karel Svoboda')).toBe(false);
  expect(execFileSync('pdfinfo', [path]).toString()).toMatch(/Pages:\s+2/);
});

test('pages that are pictures can be skipped, and then stand in the list of what was not read', async ({ page, network }) => {
  await pick(page, pdf(await buildPdf({ scan: true })));
  await expect(page.locator('#question')).toContainText('strana 4');
  await page.locator('#skip-pages').click();
  await expect(page.locator('#suggestions')).toContainText('naskenovaná stránka (Strana 4)', { timeout: 20_000 });
  await expect(page.locator('#scanned')).toHaveCount(0);
  expect(network.requests.filter((r) => ofReader(r.url()))).toEqual([]);
});

test('cancelling works while the question is open and while the pages are read', async ({ page }) => {
  const file = pdf(await scanPdf({ picture: scan('en', 'clean') }));
  await pick(page, file);
  await page.locator('#read-pages').waitFor();
  await page.locator('#cancel').click();
  await expect(page.locator('#question')).toBeHidden();
  await expect(page.locator('.status')).toContainText('Zrušeno');
  await page.locator('#file').setInputFiles({ name: file.name, mimeType: file.mimeType, buffer: Buffer.from(file.data) });
  await page.locator('#read-pages').click();
  await expect(page.locator('.status')).toContainText('čtení');
  await page.locator('#cancel').click();
  await expect(page.locator('.status')).toContainText('Zrušeno');
  await expect(page.locator('#choose')).toBeEnabled();
});

test('files that do not fit are explained', async ({ page }) => {
  await pick(page, { name: 'IMG_1.jpg', mimeType: 'image/jpeg', data: new Uint8Array([1, 2, 3]) });
  await expect(page.locator('.status')).toContainText('Obrázek se nepodařilo otevřít');
  await page.locator('#file').setInputFiles([{ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') }, { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('b') }]);
  await expect(page.locator('.status')).toContainText('Otevírejte jen jeden dokument');
});
