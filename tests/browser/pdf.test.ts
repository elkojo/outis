import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { buildPdf, HIDDEN_IN_PDF, samplePdf, SIGNATURE } from '../pdf-file';
import { expect, test } from './site';

test.use({ locale: 'cs-CZ' });

let dir: string;
test.beforeAll(async () => void (dir = await mkdtemp(join(tmpdir(), 'outis-browser-'))));
test.afterAll(() => rm(dir, { recursive: true }));

const openPdf = async (page: Page, data: Uint8Array) => {
  await page.goto('');
  await page.locator('#file').setInputFiles({ name: 'smlouva.pdf', mimeType: 'application/pdf', buffer: Buffer.from(data) });
  await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
};
/** Saves the PDF and returns what other programs see in it. */
const save = async (page: Page) => {
  await page.locator('#confirm').check();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#download-document').click()]);
  const path = join(dir, `${Date.now()}.pdf`);
  await writeFile(path, readFileSync(await file.path()));
  const run = (command: string, ...args: string[]) => execFileSync(command, args, { stdio: ['ignore', 'pipe', 'ignore'] });
  return {
    name: file.suggestedFilename(),
    text: run('pdftotext', '-layout', path, '-').toString().replace(/\s+/g, ' '),
    pages: Number(/Pages:\s+(\d+)/.exec(run('pdfinfo', path).toString())![1]),
    /** Every picture stored for a page, whatever is drawn over it: its size, and how dark it is in an area of the page. */
    pictures: async (page: number, { x0, y0, x1, y1 }: typeof SIGNATURE) => {
      const own = await mkdtemp(join(dir, 'p'));
      run('pdfimages', '-f', `${page}`, '-l', `${page}`, path, join(own, 'i'));
      return Promise.all((await readdir(own)).map(async (name) => {
        const raw = await readFile(join(own, name));
        const [width, height] = /^P[56]\s+(\d+)\s+(\d+)\s+255\s/.exec(raw.toString('latin1', 0, 40))!.slice(1).map(Number) as [number, number];
        const bytes = raw.subarray(raw.length - width * height * (raw[1] === 0x36 ? 3 : 1));
        const [scale, step] = [width / 595, bytes.length / (width * height)];
        let [dark, all] = [0, 0];
        for (let y = Math.ceil((842 - y1) * scale); y < (842 - y0) * scale - 1; y++) for (let x = Math.ceil(x0 * scale); x < x1 * scale - 1; x++, all++) if (bytes[(y * width + x) * step]! < 20) dark++;
        return { width, dark: dark / all };
      }));
    },
  };
};
const sheet = (page: Page, number: number) => page.locator('.sheet').nth(number - 1);
const drawOver = async (page: Page, target: Locator, area: typeof SIGNATURE) => {
  await target.scrollIntoViewIfNeeded();
  await expect(target.locator('xpath=..').getByRole('button', { name: 'Začernit místo' })).toBeEnabled({ timeout: 10_000 });
  // Browsers scroll to different spots, and the mouse only works where the page is in view.
  await target.evaluate((sheet, share) => scrollBy(0, sheet.getBoundingClientRect().top + share * sheet.clientHeight - innerHeight / 2), (842 - (area.y0 + area.y1) / 2) / 842);
  const box = (await target.boundingBox())!;
  const at = (x: number, y: number) => [box.x + (x / 595) * box.width, box.y + ((842 - y) / 842) * box.height] as const;
  await page.mouse.move(...at(area.x0 - 5, area.y1 + 5));
  await page.mouse.down();
  await page.mouse.move(...at(area.x1 - 50, area.y0 + 20));
  await page.mouse.move(...at(area.x1 + 5, area.y0 - 5));
  await page.mouse.up();
};

test('a PDF: read, tagged, checked, saved, and nothing leaves the browser', async ({ page, network }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('');
  await expect(page.locator('#app')).toHaveAttribute('data-state', 'ready');
  const workers: string[] = [];
  page.on('worker', (w) => workers.push(w.url()));
  await page.locator('#file').setInputFiles({ name: 'smlouva.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await buildPdf()) });
  await expect(page.locator('#dropped')).toContainText('poznámky a odkazy, pole formuláře, přílohy');
  await expect(page.locator('#document')).toContainText('Strana 2');
  expect(network.requests.some((r) => r.url().includes('pdf.worker'))).toBe(true);

  await page.locator('#view-pages').click();
  await expect(sheet(page, 1).locator('.cover')).toHaveCount(3, { timeout: 10_000 });

  const file = await save(page);
  expect(file.name).toMatch(/^outis-\w{4}\.pdf$/);
  for (const value of Object.values(HIDDEN_IN_PDF).flat()) expect(file.text).not.toContain(value);
  expect(file.text).toMatch(/Prodávající: \[PERSON_\d+\] Rodné číslo: \[NATIONAL_ID_\d+\]/);
  // Every worker, also the one the PDF reader starts, comes from a blob and so obeys the policy of the page.
  expect(workers.length).toBeGreaterThan(0);
  expect(workers.filter((url) => !url.startsWith('blob:'))).toEqual([]);
  expect(network.strays()).toEqual([]);
  expect(errors).toEqual([]);
});

test('a signature under an area is gone from the file, not only covered', async ({ page }) => {
  await openPdf(page, await buildPdf());
  await page.locator('#blind, .blind').getByRole('button', { name: 'Stránky' }).click();
  await drawOver(page, sheet(page, 3), SIGNATURE);
  await expect(page.locator('.area')).toHaveCount(1);
  const file = await save(page);
  // The page is now one picture. The signature is not in the file any more, and the area is black in the picture itself.
  const pictures = await file.pictures(3, SIGNATURE);
  expect(pictures).toHaveLength(1);
  expect(pictures[0]!.width).toBeGreaterThan(1000);
  expect(pictures[0]!.dark).toBe(1);
  expect(file.text).toContain('Podpis prodávající strany');
});

test('an area over a name takes the name out of the text and the key', async ({ page }) => {
  await openPdf(page, await buildPdf());
  const before = await page.locator('#counts').innerText();
  await page.locator('#view-pages').click();
  await drawOver(page, sheet(page, 1), { x0: 60, y0: 736, x1: 300, y1: 752 });
  await expect(page.locator('#counts')).not.toHaveText(before);
  await page.locator('#view-names').click();
  await expect(page.locator('#document del')).toContainText(['Prodávající: Jiřina Dvořáková']);
  await page.locator('#view-tags').click();
  await expect(page.locator('#document')).not.toContainText('Prodávající:');
  const file = await save(page);
  expect(file.text).not.toMatch(/Prodávající:|Jiřina|řáková/);
  expect(file.text).toContain('Rodné číslo: [NATIONAL_ID_');
  await page.locator('#undo').click();
  await expect(page.locator('#counts')).toHaveText(before);
});

test('areas by keyboard: add, move, resize, undo as one step, delete', async ({ page }) => {
  await openPdf(page, await buildPdf());
  await page.locator('#view-pages').click();
  await expect(page.locator('#add-area-0')).toBeEnabled({ timeout: 10_000 });
  await page.locator('#add-area-0').press('Enter');
  const area = page.locator('#area-0');
  await expect(area).toBeFocused();
  const box = async () => (await area.boundingBox())!;
  const first = await box();
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');
  expect((await box()).x).toBeGreaterThan(first.x + 5);
  await expect(area).toBeFocused();
  await page.keyboard.press('Shift+ArrowDown');
  expect((await box()).height).toBeGreaterThan(first.height + 3);
  await page.locator('#undo').click();
  await page.locator('#undo').click();
  expect((await box()).x).toBeCloseTo(first.x, 0);
  await area.press('Delete');
  await expect(area).toHaveCount(0);
});

test('a scanned page needs a decision, and can be left out', async ({ page }) => {
  const opened = openPdf(page, await buildPdf({ scan: true }));
  await page.locator('#skip-pages').click();
  await opened;
  await expect(page.locator('#suggestions')).toContainText('naskenovaná stránka (Strana 4)');
  await page.locator('#confirm').check();
  await expect(page.locator('#download-document')).toBeDisabled();
  await page.locator('#view-pages').click();
  await page.locator('#page-out-3').click();
  await expect(sheet(page, 4)).toContainText('Tato stránka ve výsledku nebude.');
  await expect(page.locator('#suggestions')).not.toContainText('naskenovaná');
  expect((await save(page)).pages).toBe(3);
});

test('a real contract keeps its look, only tags replace the values', async ({ page }) => {
  await openPdf(page, samplePdf('contract-chrome'));
  await expect(page.locator('#document .cell')).toHaveCount(9);
  const file = await save(page);
  for (const value of ['Dvořák', '805305/9410', '2000145399', '99042380']) expect(file.text).not.toContain(value);
  expect(file.text).toContain('Předmět smlouvy');
});

test('files that do not work say what to do', async ({ page }) => {
  await page.goto('');
  await page.locator('#file').setInputFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('no pdf') });
  await expect(page.locator('.status')).toContainText('PDF se nepodařilo přečíst', { timeout: 15_000 });
});
