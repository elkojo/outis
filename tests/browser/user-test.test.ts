/** The problems of the user test of 2026-12-27, walked through as they were reported. */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import JSZip from 'jszip';
import { buildDocx } from '../docx-file';
import { buildPdf } from '../pdf-file';
import { expect, test } from './site';

test.use({ locale: 'en-GB' });
const file = (name: string, content: string | Buffer) => ({ name, mimeType: '', buffer: Buffer.from(content as string) });
const openText = async (page: Page, text: string) => {
  await page.goto('');
  await page.locator('#input').fill(text);
  await page.locator('#run').click();
  await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
};
const openWord = async (page: Page) => {
  await page.goto('');
  await page.locator('#file').setInputFiles(file('a.docx', await buildDocx()));
  await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
};
const save = async (page: Page, button: string) => {
  const [got] = await Promise.all([page.waitForEvent('download'), page.locator(button).click()]);
  return { name: got.suggestedFilename(), data: readFileSync(await got.path()) };
};
const LETTER = 'Please pay Marlow & Finch by Friday. Dear Daniel Okafor, Daniel is welcome. Best wishes, Oliver Finch';

test('1: a picture is shown, needs a decision, and is gone from the file', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await openWord(page);
  await expect(page.locator('#pictures img')).toBeVisible();
  expect(await page.locator('#pictures img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await page.locator('#confirm').check();
  await expect(page.locator('#download-document')).toBeDisabled();
  await expect(page.locator('#open-pictures')).toContainText('1 left');
  // The text for AI has no pictures, so it does not wait for them.
  await expect(page.locator('#download-markdown')).toBeEnabled();

  await page.locator('#picture-keep-0').click();
  await page.locator('#confirm').check();
  expect(Object.keys((await JSZip.loadAsync((await save(page, '#download-document')).data)).files)).toContain('word/media/image1.png');
  await expect(page.locator('#download')).toContainText('The pictures that stay in the file were not checked');

  await page.locator('#picture-remove-0').click();
  await expect(page.locator('#download')).toContainText('Download the document and the key again');
  await page.locator('#confirm').check();
  expect(Object.keys((await JSZip.loadAsync((await save(page, '#download-document')).data)).files)).not.toContain('word/media/image1.png');
  await expect(page.locator('#download')).toContainText('Checked and saved. No hidden value found in the file.');
  // Another language keeps the decision and the preview.
  await page.locator('#language').selectOption('sk');
  await expect(page.locator('#picture-remove-0')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#pictures img')).toBeVisible();
  expect(errors).toEqual([]);
});

test('2: names that may come back in another form are marked', async ({ page }) => {
  await openText(page, LETTER);
  await expect(page.locator('#document .tag').first()).toHaveText('Marlow & Finch');
  await page.locator('#confirm').check();
  const [document, key] = [await save(page, '#download-document'), await save(page, '#download-key')];
  await page.goto('restore/');
  await page.locator('#answer-file').setInputFiles(file(document.name, document.data));
  await page.locator('#key').setInputFiles(file(key.name, key.data));
  await page.locator('#restore').click();
  await expect(page.locator('#restored')).toContainText('Please pay Marlow & Finch by Friday.');
  await expect(page.locator('#panel')).not.toContainText('All tags came back unchanged');
  await expect(page.locator('#check li')).toHaveCount(1);
  await page.locator('#restored .uncertain').nth(1).click();
  await page.locator('#forms').getByRole('button', { name: 'Daniel', exact: true }).click();
  await expect(page.locator('#restored')).toContainText('Dear Daniel Okafor, Daniel is welcome.');
});

test('3: starting over without the key offers to save it', async ({ page }) => {
  await openText(page, LETTER);
  await page.locator('#start-over').click();
  await expect(page.locator('dialog')).toContainText('discard this review');
  await page.locator('#start-over-no').click();
  await page.locator('#confirm').check();
  await save(page, '#download-document');
  await page.locator('#start-over').click();
  await expect(page.locator('dialog')).toContainText('You have not saved the key');
  await expect(page.locator('#start-over-yes')).toHaveText('Start over without the key');
  expect((await save(page, '#start-over-key')).data.toString()).toContain('Oliver Finch');
  await expect(page.locator('dialog')).toContainText('discard this review');
  await page.locator('#start-over-yes').click();
  await expect(page.locator('#input')).toBeVisible();
});

test('4: the key is recognised, and so is a document with tags', async ({ page }) => {
  await page.goto('');
  await page.locator('#file').setInputFiles(file('renamed.md', '---\noutis-key: 1\n---\n|a|b|c|d|\n|---|---|---|---|\n| [PERSON_4829] | Person | Oliver Finch | |\n'));
  await expect(page.locator('.start .status')).toContainText('This is your secret key', { timeout: 20_000 });
  await expect(page.locator('#document')).toHaveCount(0);
  await page.locator('#key-to-restore').click();
  await expect(page.locator('#answer')).toBeVisible();
  await openText(page, 'Dear [PERSON_4829], [PERSON_4830] and [PERSON_4831] and [PERSON_4832] say hello.');
  await expect(page.locator('#tag-like')).toContainText('Is it an answer from the AI?');
  await expect(page.locator('#tag-like')).not.toContainText('4832');
  await expect(page.locator('#tag-like a')).toHaveAttribute('href', 'restore/');
});

test('document and key share a code, and a hidden name never gets into a file name', async ({ page }) => {
  await openText(page, LETTER);
  await page.locator('#label').pressSequentially('spring okafor');
  await expect(page.locator('#label-note')).toContainText('will not be used');
  await page.locator('#confirm').check();
  expect((await save(page, '#download-document')).name).toMatch(/^outis-\w{4}\.txt$/);
  await page.locator('#label').fill('spring letter');
  const [document, key] = [await save(page, '#download-document'), await save(page, '#download-key')];
  const [, code] = /^outis-spring-letter-(\w{4})\.txt$/.exec(document.name)!;
  expect(key.name).toBe(`OUTIS-KEY-DO-NOT-SHARE_spring-letter_${code}.md`);
  expect(key.data.toString()).toContain(`code: ${code}`);
});

test('many suggestions of one kind are one question, and one step back', async ({ page }) => {
  await openText(page, Array.from({ length: 300 }, (_, i) => `Row ${String.fromCharCode(97 + (i % 26))} has ${10007 + i * 211} pieces.`).join('\n'));
  const kind = page.locator('#kind-number');
  await expect(kind).toContainText('Long number: ');
  const hidden = await page.locator('#counts').innerText();
  const started = Date.now();
  await page.locator('#kind-hide-number').click();
  await expect(kind).toHaveCount(0);
  expect(Date.now() - started).toBeLessThan(5000);
  await expect(page.locator('#counts')).toHaveText('300 places hidden');
  await page.locator('#undo').click();
  await expect(page.locator('#counts')).toHaveText(hidden);
  await page.locator('#kind-open-number').click();
  await expect(page.locator('#suggestion-stay-0')).toBeVisible();
  await expect(page.locator('#more')).toBeVisible();
});

test('what stays open is said in full: uncertain places hidden, suggestions visible, amounts visible', async ({ page }) => {
  await openText(page, 'Contact @lucyharg about £41,750 in Brno. The office in Ostrava knows.');
  await expect(page.locator('#open-items')).toContainText('Uncertain places: 1. They stay hidden.');
  await expect(page.locator('#stays-visible')).toContainText('Amount');
  await page.locator('#change-visible').click();
  await page.locator('#category-AMOUNT').check();
  await expect(page.locator('#document .tag').filter({ hasText: '£41,750' })).toHaveCount(1);
  await expect(page.locator('#stays-visible')).toBeHidden();
  // Undecided places do not block, they are hidden.
  await page.locator('#confirm').check();
  await expect(page.locator('#download-document')).toBeEnabled();
});

test('a black box starts where the user looks, and shows every word that goes with it', async ({ page }) => {
  await page.goto('');
  await page.locator('#file').setInputFiles(file('a.pdf', Buffer.from(await buildPdf())));
  await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
  await page.locator('#view-pages').click();
  await expect(page.locator('#add-area-0')).toBeEnabled({ timeout: 10_000 });
  await page.locator('#add-area-0').click();
  await expect(page.locator('#area-0')).toBeInViewport();
  const area = page.locator('#area-0');
  for (let step = 0; step < 60 && !(await page.locator('.lost').count()); step++) await area.press('ArrowUp');
  expect(await page.locator('.lost').count()).toBeGreaterThan(0);
});

test('a lost connection is explained without technical words', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'the WebKit of the tests cannot refuse a single file of the site');
  await page.route(/assets\/docx[^/]*\.js$/, (route) => route.abort());
  await page.goto('');
  await page.locator('#file').setInputFiles(file('a.docx', await buildDocx()));
  await expect(page.locator('.start .status')).toContainText('Check your connection and reload the page');
});

test('the checks have room on a laptop, the download stays in reach', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openWord(page);
  await page.evaluate(() => scrollTo(0, 400));
  const [panel, download] = await Promise.all(['#panel', '#download'].map(async (s) => (await page.locator(s).boundingBox())!));
  await expect(page.locator('#download-document')).toBeInViewport();
  expect(download!.height / panel!.height).toBeLessThan(0.36);
});
