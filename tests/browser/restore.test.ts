import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { buildDocx } from '../docx-file';
import { expect, test } from './site';
import type { Page } from '@playwright/test';

test.use({ locale: 'cs-CZ' });
const key = (rows: string) => `---\noutis-key: 1\n---\n|a|b|c|d|\n|---|---|---|---|\n${rows}`;
const KEY = key('| [PERSON_4829] | Osoba | Jiřina Dvořáková | Dvořákovou |\n| [ACCOUNT_7310] | Účet | 19-2000145399/0800 | |\n');
const file = (name: string, content: string | Buffer) => ({ name, mimeType: '', buffer: Buffer.from(content as string) });
const drop = (page: Page, files: { name: string; content: string }[]) =>
  page.evaluate((list) => {
    const dataTransfer = new DataTransfer();
    for (const f of list) dataTransfer.items.add(new File([f.content], f.name));
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  }, files);
const save = async (page: Page, button: string) => {
  const [got] = await Promise.all([page.waitForEvent('download'), page.locator(button).click()]);
  return { name: got.suggestedFilename(), data: readFileSync(await got.path()) };
};

test('both files dropped at once, a form chosen, the choice is in the file', async ({ page, network }) => {
  await page.goto('restore/');
  await drop(page, [{ name: 'renamed.md', content: KEY }, { name: 'answer.md', content: '# Shrnutí\n\nDohoda s [PERSON_4829]ou. **[OSOBA_4829]** a [PERSON_1111] souhlasí.\n' }]);
  await expect(page.locator('#key-name')).toHaveText('Klíč: renamed.md');
  await expect(page.locator('#answer-name')).toHaveText('Odpověď: answer.md');
  await page.locator('#restore').click();
  // The key knows two forms of the name, so both places want a look.
  await expect(page.locator('#check li')).toHaveCount(2);
  await expect(page.locator('#altered li')).toHaveCount(1);
  await expect(page.locator('#unknown li')).toHaveText(['[PERSON_1111]']);
  await expect(page.locator('#missing li')).toHaveText(['19-2000145399/0800']);

  // By keyboard. The ending the AI wrote brings the fitting forms to the front.
  await page.locator('#check button').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.value').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#forms .forms button').first()).toHaveText(/ou$/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#forms')).toBeHidden();
  await page.locator('.value').first().click();
  await page.getByRole('button', { name: 'Jiřinou Dvořákovou', exact: true }).click();
  await expect(page.locator('#check li')).toHaveCount(1);
  await page.locator('.value').nth(1).click();
  await page.locator('#own-form').fill('Paní D.');
  await page.locator('#own-form').press('Enter');
  await expect(page.locator('#check')).toHaveCount(0);

  // Switching the language keeps the work.
  await page.locator('#language').selectOption('en');
  const result = await save(page, '#download');
  expect(result.name).toBe('outis-restored.md');
  expect(result.data.toString()).toBe('# Shrnutí\n\nDohoda s Jiřinou Dvořákovou. **Paní D.** a [PERSON_1111] souhlasí.\n');
  expect(network.strays()).toEqual([]);
});

test('files in the wrong place and wrong keys are explained', async ({ page }) => {
  await page.goto('restore/');
  await page.locator('#key').setInputFiles(file('k.md', '# Poznámky'));
  await expect(page.getByRole('alert')).toHaveText('Tohle není klíč z Outis.');
  await page.locator('#key').setInputFiles(file('k.md', key('| nonsense |\n')));
  await expect(page.getByRole('alert')).toContainText('na řádku 6');
  // The key chosen as the answer lands where it belongs.
  await page.locator('#answer-file').setInputFiles(file('k.md', KEY));
  await expect(page.locator('#key-name')).toBeVisible();
  await page.locator('#answer').fill(KEY);
  await page.locator('#restore').click();
  await expect(page.getByRole('alert')).toContainText('Tohle je váš klíč');
  await page.locator('#answer').fill('[PERSON_1111]');
  await page.locator('#restore').click();
  await expect(page.getByRole('alert')).toContainText('patří k jinému dokumentu');
  await page.locator('#answer').fill('Bez značek.');
  await page.locator('#restore').click();
  await expect(page.getByRole('alert')).toContainText('nejsou žádné značky');
  await page.locator('#answer-file').setInputFiles(file('a.odt', 'x'));
  await expect(page.getByRole('alert')).toBeVisible();
});

test('a Word file and a PDF go out and come back', async ({ page, network, browserName }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('');
  await page.locator('#file').setInputFiles(file('a.docx', await buildDocx()));
  await page.locator('#picture-keep-0').click({ timeout: 20_000 });
  await page.locator('#confirm').check();
  const document = await save(page, '#download-document');
  await expect(page.locator('#to-restore')).toHaveCount(0);
  const saved = await save(page, '#download-key');

  const names = async (data: Buffer) => (await (await JSZip.loadAsync(data)).file('word/document.xml')!.async('string')).replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
  // On this page the exact form comes back.
  await page.locator('#to-restore').click();
  await page.locator('#answer-file').setInputFiles(file('outis-document.docx', document.data));
  await page.locator('#restore').click();
  const exact = await save(page, '#download');
  expect(exact.name).toBe('outis-restored.docx');
  expect(await names(exact.data)).toContain('S paní Dvořákovou bylo');
  expect(await names(exact.data)).toContain('Prodávající: Jiřina Dvořáková, r. č. 805305/9410');
  await expect(page.locator('#left')).toHaveCount(0);
  await page.locator('#back').click();
  await expect(page.locator('#document')).toBeVisible();

  // Later, with the key alone, the basic form does.
  await page.goto('restore/');
  await page.locator('#answer-file').setInputFiles(file('d.docx', document.data));
  await page.locator('#key').setInputFiles(file(saved.name, saved.data));
  await page.locator('#restore').click();
  expect(await names((await save(page, '#download')).data)).toContain('S paní Jiřina Dvořáková bylo');

  expect(network.strays()).toEqual([]);
  expect(errors).toEqual([]);
  // Only Chrome can print a PDF that stands for the answer.
  if (browserName !== 'chromium') return;
  const printer = await page.context().newPage();
  await printer.setContent('<h1>Shrnutí</h1><p>Prodává [PERSON_4829] na účet [ACCOUNT_7310].</p>');
  const pdf = await printer.pdf();
  await printer.close();
  await page.goto('restore/');
  await page.locator('#answer-file').setInputFiles(file('a.pdf', pdf));
  await page.locator('#key').setInputFiles(file('k.md', KEY));
  await page.locator('#restore').click();
  const markdown = await save(page, '#download');
  expect(markdown.name).toBe('outis-restored.md');
  expect(markdown.data.toString()).toContain('Prodává Jiřina Dvořáková na účet 19-2000145399/0800.');
  expect(network.strays()).toEqual([]);
  expect(errors).toEqual([]);
});

test('on a narrow screen nothing sticks out', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('restore/');
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  await drop(page, [{ name: 'k.md', content: KEY }, { name: 'a.txt', content: 'Dohoda s [PERSON_4829].' }]);
  await page.locator('#restore').click();
  await page.locator('.value').click();
  expect(await wide()).toBeLessThanOrEqual(0);
});
