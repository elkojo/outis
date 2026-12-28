import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDocx } from '../docx-file';
import { expect, test } from './site';

test.use({ locale: 'cs-CZ' });

test('saved once, the tool works without a connection: Word, PDF, scan and the way back', async ({ page, server, network }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('help/');
  expect(await page.evaluate(async () => (await caches.keys()).length)).toBe(0);
  await page.locator('#offline-save').click();
  await expect(page.locator('#offline-control')).toContainText('Uloženo.', { timeout: 60_000 });
  expect(network.strays()).toEqual([]);

  // The server hangs up on everybody, whatever the browser thinks of its connection.
  server.state.down = true;
  try {
    const open = async (name: string, buffer: Buffer) => {
      await page.goto('');
      await page.locator('#file').setInputFiles({ name, mimeType: name.endsWith('.jpg') ? 'image/jpeg' : '', buffer });
      if (name.endsWith('.jpg')) await page.locator('#read-pages').click({ timeout: 20_000 });
      if (name.endsWith('.docx')) await page.locator('#picture-remove-0').click({ timeout: 20_000 });
      await page.locator('#confirm').check({ timeout: 60_000 });
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('#download-document').click()]);
      return file.suggestedFilename();
    };
    expect(await open('a.docx', await buildDocx())).toMatch(/^outis-\w{4}\.docx$/);
    expect(await open('a.pdf', readFileSync('tests/fixtures/pdf/contract-chrome.pdf'))).toMatch(/^outis-\w{4}\.pdf$/);
    expect(await open('a.jpg', readFileSync('tests/fixtures/scans/cs-photo.jpg'))).toMatch(/^outis-\w{4}\.pdf$/);
    await page.goto('restore/');
    await expect(page.locator('#answer')).toBeVisible();
    await page.goto('help');
    await expect(page.locator('#offline-remove')).toBeVisible();
  } finally {
    server.state.down = false;
  }
  await page.locator('#offline-remove').click();
  await expect(page.locator('#offline-save')).toBeVisible();
  expect(await page.evaluate(async () => (await caches.keys()).length)).toBe(0);
  expect(errors).toEqual([]);
});

test('a new version loads only what changed, and takes over once the old pages are closed', async ({ page, context, server }) => {
  await page.goto('help/');
  await page.locator('#offline-save').click();
  await expect(page.locator('#offline-remove')).toBeVisible({ timeout: 25_000 });
  const old = server.state.root;
  const next = mkdtempSync(join(tmpdir(), 'outis-'));
  try {
    cpSync(old, next, { recursive: true });
    const sha = (text: string) => createHash('sha256').update(text).digest('hex');
    const before = readFileSync(join(old, 'help/index.html'), 'utf8');
    const after = before.replace('<body>', '<body data-version="new">');
    writeFileSync(join(next, 'help/index.html'), after);
    writeFileSync(join(next, 'sw.js'), readFileSync(join(old, 'sw.js'), 'utf8').replace(sha(before), sha(after)));
    server.state.root = next;
    const from = server.requests.length;
    await page.evaluate(async () => {
      const registration = (await navigator.serviceWorker.getRegistration())!;
      await registration.update();
      while (!registration.waiting) await new Promise((done) => setTimeout(done, 50));
    });
    expect(server.requests.slice(from).map((r) => r.url).filter((url) => !/\/(?:sw\.js|version\.json)$/.test(url!))).toEqual(['/outis/help/index.html']);
    // A page in use never gets files of two versions.
    await page.reload();
    await expect(page.locator('body')).not.toHaveAttribute('data-version', 'new');
    await page.close();
    await expect(async () => {
      const later = await context.newPage();
      await later.goto('help/');
      const version = await later.locator('body').getAttribute('data-version');
      await later.close();
      expect(version).toBe('new');
    }).toPass({ timeout: 10_000 });
  } finally {
    server.state.root = old;
    rmSync(next, { recursive: true });
  }
});

test('a saved copy says whether it is the latest version, and updates when asked', async ({ page, context, server, network }) => {
  test.setTimeout(90_000);
  await page.goto('');
  await expect(page.locator('#offline-version')).toBeHidden();
  await page.locator('#offline-save').click();
  const age = page.locator('#offline-version');
  await expect(age).toContainText('je nejnovější.', { timeout: 60_000 });
  const old = server.state.root;
  const next = mkdtempSync(join(tmpdir(), 'outis-'));
  try {
    cpSync(old, next, { recursive: true });
    const sha = (text: string) => createHash('sha256').update(text).digest('hex');
    let list = readFileSync(join(old, 'sw.js'), 'utf8');
    for (const name of ['index.html', 'help/index.html']) {
      const before = readFileSync(join(old, name), 'utf8');
      const after = before.replace(/(name="outis-version" content=")[^" ]+/, '$19.9.9');
      expect(after).not.toBe(before);
      writeFileSync(join(next, name), after);
      list = list.replace(sha(before), sha(after));
    }
    writeFileSync(join(next, 'sw.js'), list);
    writeFileSync(join(next, 'version.json'), readFileSync(join(old, 'version.json'), 'utf8').replace(/"version":"[^"]+"/, '"version":"9.9.9"'));

    server.state.down = true;
    await page.reload();
    await expect(age).toContainText('jde zjistit jen s připojením');
    server.state.down = false;
    server.state.root = next;

    // Another page may hold an open document, and a typed text would be lost. Then the new version waits.
    const other = await context.newPage();
    await other.goto('trust/');
    await page.reload();
    await expect(age).toContainText('novější verze: 9.9.9');
    await page.locator('#offline-update').click();
    await expect(age).toContainText('Zavřete všechny stránky', { timeout: 30_000 });
    await other.close();
    await page.reload();
    await page.locator('#input').fill('Rozepsaný text');
    await page.locator('#offline-update').click();
    await expect(age).toContainText('Zavřete všechny stránky', { timeout: 30_000 });
    await expect(page.locator('#input')).toHaveValue('Rozepsaný text');

    await page.reload();
    await page.locator('#input').fill('');
    await page.locator('#offline-update').click();
    await expect(age).toContainText('Verze 9.9.9', { timeout: 30_000 });
    await expect(age).toContainText('je nejnovější.');
    await expect(page.locator('#version')).toContainText('9.9.9');
    expect(network.strays()).toEqual([]);
  } finally {
    server.state.down = false;
    server.state.root = old;
    rmSync(next, { recursive: true });
  }
});

test('a failed saving says so and leaves the page usable', async ({ page, server }) => {
  await page.goto('help/');
  await expect(page.locator('#offline-save')).toBeVisible();
  server.state.down = true;
  try {
    await page.locator('#offline-save').click();
    await expect(page.locator('#offline-control')).toContainText('Uložení se nepovedlo', { timeout: 20_000 });
    await expect(page.locator('#offline-save')).toBeEnabled();
  } finally {
    server.state.down = false;
  }
});

test('the chosen language stays from page to page', async ({ page }) => {
  await page.goto('');
  await page.locator('#language').selectOption('sk');
  await page.locator('#to-help').click();
  await expect(page.locator('h1')).toHaveText('Ako Outis funguje');
  await expect(page).toHaveTitle('Ako Outis funguje | Outis');
});

test('the whole way by keyboard, on a phone-sized page', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const narrow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // Safari reaches buttons and links with Alt and Tab, unless the user changed that.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const reach = async (id: string) => {
    for (let i = 0; i < 80; i++) {
      if ((await page.evaluate(() => document.activeElement?.id)) === id) return;
      await page.keyboard.press(tab);
    }
    throw new Error(`${id} not reached`);
  };
  await page.goto('help/');
  await narrow();
  await page.goto('');
  await reach('input');
  await page.keyboard.type('Prodávající Jiřina Dvořáková souhlasí.');
  await reach('run');
  await page.keyboard.press('Enter');
  await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
  await narrow();
  await reach('confirm');
  await page.keyboard.press('Space');
  await reach('download-document');
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(file.suggestedFilename()).toMatch(/^outis-\w{4}\.txt$/);
  await reach('download-key');
  await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  await reach('to-restore');
  await page.keyboard.press('Enter');
  await reach('answer');
  await page.keyboard.type('Bez značek');
  await reach('restore');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
});
