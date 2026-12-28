import { PDFDocument, rgb } from '@cantoo/pdf-lib';
import { samplePdf } from '../pdf-file';
import { expect, test } from './site';

test.use({ locale: 'cs-CZ' });
const file = (name: string, bytes: Uint8Array) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
/** The invented contract with a black bar across its first page, the way people do it in a drawing program. */
async function badlyCovered() {
  const doc = await PDFDocument.load(samplePdf('contract-chrome'));
  const { width, height } = doc.getPage(0).getSize();
  doc.getPage(0).drawRectangle({ x: 0, y: height * 0.55, width, height: height * 0.25, color: rgb(0, 0, 0) });
  return doc.save();
}

test('a covered text is found, and nothing leaves the browser', async ({ page, network }) => {
  await page.goto('');
  await page.locator('#to-check').click();
  await expect(page.locator('h1')).toHaveText('Zkontrolovat začerněné PDF');
  await page.locator('#file').setInputFiles(file('zacerneno.pdf', await badlyCovered()));
  await expect(page.locator('#found')).toBeVisible({ timeout: 20_000 });
  expect(await page.locator('#covered li').count()).toBeGreaterThan(2);
  // The language can be switched without another check.
  await page.locator('#language').selectOption('de');
  await expect(page.locator('#found h2')).toHaveText('Diese Datei enthält noch verborgenen Text');
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.locator('#file').setInputFiles(file('cisty.pdf', samplePdf('contract-chrome')));
  await expect(page.locator('#clean')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#covered')).toHaveCount(0);
  expect(network.strays()).toEqual([]);
});

test('other files and damaged ones are refused with a reason', async ({ page }) => {
  await page.goto('check/');
  await page.locator('#file').setInputFiles({ name: 'dopis.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await expect(page.locator('.status')).toHaveText('Tady jde zkontrolovat jen soubor PDF.');
  await page.locator('#file').setInputFiles(file('rozbity.pdf', new TextEncoder().encode('nic')));
  await expect(page.locator('.status')).toContainText('PDF se nepodařilo přečíst');
  await expect(page.locator('#choose')).toBeEnabled();
});

test('the "never hide" list works on the open document only', async ({ page }) => {
  const open = async () => {
    await page.goto('');
    await page.locator('#input').fill('Prodávající Alfa Stavby s.r.o. a Jan Vrzal. Kupující platí, kupující přebírá.');
    await page.locator('#run').click();
    await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#document .tag')).toHaveCount(2);
  };
  await open();
  await page.locator('#never').fill('Alfa Stavby');
  await page.locator('#never').press('Enter');
  await expect(page.locator('#document .tag')).toHaveCount(1);
  await expect(page.locator('.never li')).toContainText('Alfa Stavby');
  await page.locator('#never-undo-0').click();
  await expect(page.locator('#document .tag')).toHaveCount(2);
  await page.locator('#never').fill('Beta');
  await page.locator('#never-hide').click();
  await expect(page.locator('#panel')).toContainText('„Beta“ není nikde skryté.');
  await page.locator('#never').fill('Alfa Stavby');
  await page.locator('#never-hide').click();
  page.on('dialog', (dialog) => void dialog.accept());
  await open();
  await expect(page.locator('.never li')).toHaveCount(0);
});
