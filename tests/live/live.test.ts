import { readFileSync } from 'node:fs';
import { expect, test, type Request } from '@playwright/test';
import { buildDocx, HIDDEN_IN_DOCX } from '../docx-file';

test('the published site: out and back, offline too, and nothing is sent', async ({ page, context, baseURL }) => {
  const requests: Request[] = [];
  const errors: string[] = [];
  context.on('request', (r) => requests.push(r));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  const save = async (button: string) => {
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator(button).click()]);
    return { name: file.suggestedFilename(), mimeType: '', buffer: readFileSync(await file.path()) };
  };

  await page.goto('');
  await page.locator('#file').setInputFiles({ name: 'a.docx', mimeType: '', buffer: await buildDocx() });
  await page.locator('#confirm').check({ timeout: 60_000 });
  const markdown = await save('#download-markdown');
  for (const value of Object.values(HIDDEN_IN_DOCX).flat()) expect(markdown.buffer.toString()).not.toContain(value);
  const key = await save('#download-key');
  expect(key.buffer.toString()).toContain(`${baseURL}restore/`);

  await page.goto('restore/');
  await page.locator('#answer-file').setInputFiles(markdown);
  await page.locator('#key').setInputFiles(key);
  await page.locator('#restore').click();
  await expect(page.locator('#restored')).toContainText('Jiřina Dvořáková');

  await page.goto('help/');
  await page.locator('#offline-save').click();
  await expect(page.locator('#offline-remove')).toBeVisible({ timeout: 60_000 });
  await context.setOffline(true);
  await page.goto('');
  await page.locator('#file').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: readFileSync('tests/fixtures/scans/cs-clean.jpg') });
  await page.locator('#read-pages').click({ timeout: 20_000 });
  await page.locator('#confirm').check({ timeout: 60_000 });
  expect((await save('#download-document')).name).toMatch(/^outis-\w{4}\.pdf$/);

  const strays = requests.filter((r) => !r.url().startsWith('blob:') && (!r.url().startsWith(baseURL!) || r.url().includes('?') || r.method() !== 'GET' || r.postDataBuffer()));
  expect(strays.map((r) => `${r.method()} ${r.url()}`)).toEqual([]);
  expect(errors).toEqual([]);
});
