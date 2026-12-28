import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import JSZip from 'jszip';
import { buildDocx, HIDDEN_IN_DOCX, HIDDEN_IN_PROPERTIES } from '../docx-file';
import { loadFixtures } from '../fixtures';
import { expect, test } from './site';

const VALUES = [...Object.values(HIDDEN_IN_DOCX).flat(), ...HIDDEN_IN_PROPERTIES];
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
test.use({ locale: 'cs-CZ' });

const openWord = async (page: Page, options = {}) => {
  await page.goto('');
  await page.locator('#file').setInputFiles({ name: 'smlouva.docx', mimeType: DOCX, buffer: Buffer.from(await buildDocx(options)) });
  await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
};
const openText = async (page: Page, text: string) => {
  await page.goto('');
  await page.locator('#input').fill(text);
  await page.locator('#run').click();
  await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
};
const save = async (page: Page, button: string) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(button).click()]);
  return { name: file.suggestedFilename(), data: readFileSync(await file.path()) };
};
const place = (page: Page, text: string) => page.locator('#document .place').filter({ hasText: text });

test('a Word file: review, download, key, and nothing leaves the browser', async ({ page, network }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await openWord(page, { embedded: true });
  expect(network.requests.some((r) => /docx/.test(r.url()))).toBe(true);
  expect(network.requests.filter((r) => /pdf/.test(r.url()))).toEqual([]);

  await expect(page.locator('#download-document')).toBeDisabled();
  await page.locator('#confirm').check();
  await expect(page.locator('#download-markdown')).toBeEnabled();
  // The embedded sheet needs a decision of its own.
  await expect(page.locator('#download-document')).toBeDisabled();
  await page.locator('#include-unreadable').check();
  // So does the picture of a signature.
  await expect(page.locator('#download-document')).toBeDisabled();
  await page.locator('#picture-remove-0').click();
  await page.locator('#confirm').check();

  const word = await save(page, '#download-document');
  expect(word.name).toMatch(/^outis-\w{4}\.docx$/);
  const zip = await JSZip.loadAsync(word.data);
  for (const name of Object.keys(zip.files).filter((n) => /\.(xml|rels)$/.test(n))) {
    const content = await zip.file(name)!.async('string');
    for (const value of VALUES) expect(content.includes(value) || content.replace(/<[^>]+>/g, '').includes(value), `${value} in ${name}`).toBe(false);
  }

  await expect(page.locator('#download')).toContainText('Zbytek zkontrolovaný není');

  const markdown = (await save(page, '#download-markdown')).data.toString();
  for (const value of VALUES) expect(markdown).not.toContain(value);
  expect(markdown).toMatch(/\[PERSON_\d+\]/);
  expect(markdown).not.toContain('\\[');

  const key = await save(page, '#download-key');
  expect(key.name).toMatch(/^OUTIS-KEY-DO-NOT-SHARE_/);
  expect(key.data.toString()).toContain('Jiřina Dvořáková');
  await expect(page.locator('#prompt')).toContainText('[PERSON_4829]');
  expect(network.strays()).toEqual([]);
  expect(errors).toEqual([]);
});

test('a click on any marked place only asks, and offers the opposite of what it is', async ({ page }) => {
  await openWord(page);
  const marks = page.locator('#document .place');
  const hidden = await page.locator('#document .tag').count();
  for (let i = 0; i < (await marks.count()); i++) {
    const isHidden = /tag/.test((await marks.nth(i).getAttribute('class'))!);
    await marks.nth(i).click();
    await expect(page.locator('#toggle')).toHaveText(isHidden ? 'Nechat viditelné' : 'Skrýt');
    await page.keyboard.press('Escape');
    await expect(page.locator('.bubble')).toBeHidden();
  }
  await expect(page.locator('#document .tag')).toHaveCount(hidden);
  await expect(page.locator('#undo')).toBeDisabled();
});

test('a value is shown, all its places can follow, undo takes it back', async ({ page }) => {
  await openWord(page);
  const hidden = await page.locator('#document .tag').count();
  await place(page, 'Jiřina Dvořáková').first().click();
  await page.locator('#toggle').click();
  await expect(page.locator('#document .tag')).toHaveCount(hidden - 1);
  await page.locator('#leave-all').click();
  await expect(place(page, 'Dvořákovou')).toHaveClass(/shown/);
  await page.locator('#undo').click();
  await page.locator('#undo').click();
  await expect(page.locator('#document .tag')).toHaveCount(hidden);
  await expect(page.locator('#undo')).toBeDisabled();
});

test('the keyboard does the same', async ({ page }) => {
  await openWord(page);
  const first = place(page, 'Petr Šťastný').first();
  await first.focus();
  await page.keyboard.press('Enter');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Enter');
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Space');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('.bubble')).toBeHidden();
  await expect(first).toBeFocused();
});

test('selected text is hidden everywhere', async ({ page }) => {
  await openText(page, 'Přístroj Kvarkomet stojí v hale. Obsluha přístroj Kvarkomet vypne večer.');
  await page.locator('#document .block').first().evaluate((block) => {
    const nodes = [...block.querySelectorAll('span')].map((s) => s.firstChild!);
    const node = nodes.find((n) => n.textContent!.includes('Kvarkomet'))!;
    const at = node.textContent!.indexOf('Kvarkomet');
    getSelection()!.setBaseAndExtent(node, at, node, at + 9);
  });
  await page.locator('.bubble #category').selectOption('CUSTOM');
  await page.locator('#hide-selection').click();
  await expect(place(page, 'Kvarkomet')).toHaveCount(2);
  await page.locator('#view-tags').click();
  await expect(page.locator('#document')).not.toContainText('Kvarkomet');
  expect(new Set((await page.locator('#document').innerText()).match(/\[\w+_\d+\]/g)).size).toBe(1);
});

test('suggestions can be hidden or left, and a typed word is hidden', async ({ page }) => {
  await openText(page, 'Schůzka v Brně. Další schůzka v Ostravě. Pak zase v Brně. Klíče má účetní.');
  const items = page.locator('.suggestions > li');
  const item = (text: string) => items.filter({ has: page.locator('b', { hasText: text }) });
  await expect(items).toHaveCount(2);
  await expect(page.locator('#open-items')).toContainText('neprohlédli: 2');
  await expect(item('Brně')).toContainText('2krát');
  await item('Brně').getByRole('button', { name: 'Skrýt' }).click();
  await expect(place(page, 'Brně')).toHaveCount(2);
  await item('Ostravě').getByRole('button', { name: 'Může zůstat' }).click();
  await expect(items).toHaveCount(0);
  await expect(page.locator('#suggestions')).toContainText('proto si dokument jednou přečtěte');
  await page.locator('#word').pressSequentially('účetní');
  await page.keyboard.press('Enter');
  await expect(place(page, 'účetní')).toHaveClass(/tag/);
  await expect(page.locator('#word')).toHaveValue('');
});

test('a hidden "ID" does not block the download because of tags such as [CUSTOMER_ID_4821]', async ({ page }) => {
  await openText(page, 'ID zákazníka: 48211. Zákaznické číslo: 99812. IČO: 99042380. Volal pan ID.');
  await page.locator('#word').fill('ID');
  await page.locator('#hide-word').click();
  await expect(page.locator('#document .tag').filter({ hasText: 'ID' })).toHaveCount(2);
  await page.locator('#confirm').check();
  const markdown = (await save(page, '#download-markdown')).data.toString();
  expect(markdown).toMatch(/_ID_\d+\]/);
  expect(markdown.replace(/\[[A-Z_]+_\d+\]/g, '')).not.toContain('ID');
});

test('uncertain places are decided one after another', async ({ page }) => {
  await openText(page, loadFixtures('tuning').find((f) => f.name === 'cs-letter-two-novaks')!.text);
  await expect(page.locator('#uncertain-count')).toContainText('1 z');
  // The same decision in the text itself.
  const yellow = await page.locator('#document .uncertain').count();
  await page.locator('#document .uncertain').first().click();
  await expect(page.locator('#toggle')).toHaveText('Nechat viditelné');
  await page.locator('#keep').click();
  await expect(page.locator('#document .uncertain')).toHaveCount(yellow - 1);
  await expect(page.locator('#keep')).toHaveCount(0);
  for (let left = 50; left && (await page.locator('#keep-hidden').isVisible()); left--) await page.locator('#keep-hidden').click();
  await expect(page.locator('#uncertain')).toHaveClass(/finished/);
  await expect(page.locator('#document .uncertain')).toHaveCount(0);
});

test('a category can be shown and hidden as a whole, and the language can change without losing work', async ({ page }) => {
  await openWord(page);
  await page.locator('#overview summary').click();
  await page.locator('#category-AMOUNT').check();
  await expect(place(page, '1 250 000 Kč')).toHaveClass(/tag/);
  await page.locator('#language').selectOption('sk');
  await expect(page.locator('#start-over')).toHaveText('Začať znova');
  await expect(place(page, '1 250 000 Kč')).toHaveClass(/tag/);
  await expect(page.locator('#category-AMOUNT')).toBeChecked();
});

test('a change after saving asks for a new document and key', async ({ page }) => {
  await openText(page, 'Prodávající Jiřina Dvořáková souhlasí.');
  await page.locator('#confirm').check();
  await save(page, '#download-document');
  await save(page, '#download-key');
  await place(page, 'Jiřina Dvořáková').click();
  await page.locator('#toggle').click();
  await expect(page.locator('#confirm')).not.toBeChecked();
  await expect(page.locator('#download')).toContainText('Stáhněte dokument i klíč znovu');
  await expect(page.locator('#download-key')).toHaveCount(0);
});

test('leaving without the key is stopped, with the key it is not', async ({ page }) => {
  await openText(page, 'Prodávající Jiřina Dvořáková souhlasí.');
  const stopped = () => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await stopped()).toBe(true);
  await page.locator('#confirm').check();
  await save(page, '#download-document');
  expect(await stopped()).toBe(true);
  await save(page, '#download-key');
  expect(await stopped()).toBe(false);
});

test('a file that cannot be opened says what to do, and the page still works', async ({ page }) => {
  await page.goto('');
  await page.locator('#file').setInputFiles({ name: 'stara.doc', mimeType: 'application/msword', buffer: Buffer.from('x') });
  await expect(page.locator('.start .status')).toContainText('uložte ho jako .docx');
  await page.locator('#input').fill('Jiřina Dvořáková');
  await page.locator('#run').click();
  await expect(page.locator('#document')).toBeVisible();
});

test('a phone shows no sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWord(page);
  await page.locator('#view-tags').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
