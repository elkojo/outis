import { readFileSync } from 'node:fs';
import { loadFixtures } from '../fixtures';
import { expect, test } from './site';

const fixture = loadFixtures('tuning').find((f) => f.name === 'cs-land-sale')!;
test.use({ locale: 'cs-CZ' });

test('anonymize, download, restore: nothing leaves the browser', async ({ page, network }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('');
  await expect(page.locator('html')).toHaveAttribute('lang', 'cs');
  await page.locator('#input').fill(fixture.text);
  await page.locator('#run').click();
  await expect(page.locator('#counts')).toBeVisible();
  await page.locator('#confirm').check();

  const save = async (button: string) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator(button).click()]);
    return { name: file.suggestedFilename(), path: await file.path(), text: readFileSync(await file.path(), 'utf8') };
  };
  const document = await save('#download-document');
  const key = await save('#download-key');
  expect(document.name).toBe('outis-document.txt');
  expect(key.name).toMatch(/^OUTIS-KEY-DO-NOT-SHARE_[\d-]+\.md$/);
  // Without the tags, whose random numbers can contain a short value such as 817.
  const visible = document.text.replace(/\[[A-Z_]+_\d+\]/g, '[]');
  for (const { start, end } of fixture.expected) expect(visible).not.toContain(fixture.text.slice(start, end));

  const person = /\[PERSON_\d+\]/.exec(document.text)![0];
  await page.goto('restore/');
  await page.locator('#answer').fill(`Shrnutí: ${person} prodává. ${person.toLowerCase()} souhlasí, [PERSON_0000] ne.`.replace('_0000', '_999999'));
  await page.locator('#key').setInputFiles({ name: key.name, mimeType: 'text/markdown', buffer: Buffer.from(key.text) });
  await page.locator('#restore').click();
  await expect(page.locator('#restored')).toHaveText('Shrnutí: Jiřina Dvořáková prodává. Jiřina Dvořáková souhlasí, [PERSON_999999] ne.');
  await expect(page.locator('#altered li')).toHaveCount(1);
  await expect(page.locator('#unknown li')).toHaveText(['[PERSON_999999]']);

  expect(network.strays()).toEqual([]);
  expect(errors).toEqual([]);
});

test('a long text shows progress, uses more workers, loads the model once, and can be cancelled', async ({ page, network }) => {
  await page.goto('');
  await page.locator('#input').fill(fixture.text.repeat(16));
  await page.locator('#run').click();
  // The first part of the text can take a while on a busy computer.
  await expect(page.getByRole('status')).toHaveText(/^Hledám.* [1-9]\d* %$/, { timeout: 20_000 });
  expect(page.workers().length).toBeGreaterThan(1);
  await page.locator('#cancel').click();
  await expect(page.getByRole('status')).toHaveText('Zrušeno. Váš text tu zůstal.', { timeout: 500 });
  await expect(page.locator('#document')).toHaveCount(0);
  await expect(page.locator('#run')).toBeEnabled();
  expect(network.arrived('model_q4e.onnx')).toBe(1);
  expect(network.strays()).toEqual([]);
});

test('a wrong key is refused in plain words', async ({ page }) => {
  await page.goto('restore/');
  await page.locator('#answer').fill('[PERSON_4829]');
  const load = (text: string) => page.locator('#key').setInputFiles({ name: 'k.md', mimeType: 'text/markdown', buffer: Buffer.from(text) });
  await load('# Poznámky');
  await page.locator('#restore').click();
  await expect(page.getByRole('alert')).toHaveText('Tohle není klíč z Outis.');
  await load('---\noutis-key: 1\n---\n|a|b|c|d|\n|---|---|---|---|\n| [PERSON_1111] | Osoba | Jan Novák | |\n');
  await page.locator('#restore').click();
  await expect(page.getByRole('alert')).toContainText('patří k jinému dokumentu');
});
