import { readFileSync } from 'node:fs';
import { expect, test } from './site';

test.use({ locale: 'cs-CZ' });
const PAGES = ['', 'restore/', 'help/', 'support/', 'trust/', 'check/'];

test('every page says that the code is open, and names the version it was built from', async ({ page, network }) => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator('footer')).toContainText('open source');
    await expect(page.locator('#version')).toHaveText(new RegExp(`^Verze ${version.replaceAll('.', '\\.')} \\([0-9a-f]{7}\\)$`));
    await expect(page.locator('#version')).toHaveAttribute('href', /^https:\/\/github\.com\/elkojo\/outis\/tree\/[0-9a-f]{40}$/);
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} at ${width}`).toBe(true);
    }
  }
  await page.goto('');
  await page.locator('#to-trust').click();
  await expect(page.locator('h1')).toHaveText('Proč Outisu věřit');
  await page.locator('#sent a').click();
  await expect(page).toHaveURL(/help\/#verify$/);
  expect(network.strays()).toEqual([]);
});

test('the start page leads through working offline, and says when there is no connection', async ({ page, context, network }) => {
  await page.goto('');
  await expect(page.locator('#offline-now')).toBeEmpty();
  await page.locator('#offline-save').click();
  await expect(page.locator('#offline-control')).toContainText('Uloženo.', { timeout: 60_000 });
  await context.setOffline(true);
  await expect(page.locator('#offline-now')).toHaveText('Teď jste offline.');
  await context.setOffline(false);
  await expect(page.locator('#offline-now')).toBeEmpty();
  expect(network.strays()).toEqual([]);
});

test('the app can be installed: manifest, icons, and a button only when the browser offers it', async ({ page, network }) => {
  await page.goto('');
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json());
  expect(manifest).toMatchObject({ name: 'Outis', start_url: './', scope: './', display: 'standalone' });
  for (const { src, sizes } of manifest.icons) {
    const size = await page.evaluate(async (url) => {
      const { width, height } = await createImageBitmap(await (await fetch(url)).blob());
      return `${width}x${height}`;
    }, src);
    expect(size).toBe(sizes);
  }
  await expect(page.locator('#install')).toHaveCount(0);
  // What Chrome does when it offers the installation. The user says no.
  await page.evaluate(() => dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => ({ outcome: 'dismissed' }) })));
  await page.locator('#install').click();
  await expect(page.locator('#install')).toHaveCount(0);
  await expect(page.locator('#offline-save')).toBeVisible();
  expect(network.strays()).toEqual([]);
});

for (const [language, name] of [['en', 'Margaret Whitfield'], ['cs', 'Radmila Vohnoutová'], ['sk', 'Peter Kováč'], ['de', 'Annegret Holzapfel'], ['es', 'Joaquín Peñalver Soto']] as const) {
  test(`the sample in ${language} opens for review and can be left without a warning`, async ({ page, network }) => {
    await page.goto('');
    await page.locator('#language').selectOption(language);
    await page.locator('#sample').click();
    await expect(page.locator('#document')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#document .tag').filter({ hasText: name }).first()).toBeVisible();
    // Links in the footer must not take an open document away.
    const [other] = await Promise.all([page.waitForEvent('popup'), page.locator('#to-trust').click()]);
    await other.close();
    let warned = false;
    page.on('dialog', (dialog) => ((warned = true), void dialog.accept()));
    await page.goto('help/');
    expect(warned).toBe(false);
    expect(network.strays()).toEqual([]);
  });
}
