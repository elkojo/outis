import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Page } from '@playwright/test';
import jsQR from 'jsqr';
import { ADDRESSES } from '../../src/support';
import { expect, test } from './site';

test.use({ locale: 'cs-CZ' });
const KEY = '---\noutis-key: 1\n---\n|a|b|c|d|\n|---|---|---|---|\n| [PERSON_4829] | Osoba | Jiřina Dvořáková | |\n';

/** What a phone would read from the screen. */
const scan = async (page: Page, ticket: string) => {
  const image = await loadImage(await page.locator(`${ticket} .code`).screenshot());
  const context = createCanvas(image.width, image.height).getContext('2d');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  return jsQR(new Uint8ClampedArray(data), image.width, image.height)?.data;
};

test('every ticket shows, links, copies and encodes the same address', async ({ page, context, browserName, network }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('');
  await page.locator('#to-support').click();
  await expect(page.locator('.ticket')).toHaveCount(Object.keys(ADDRESSES).length);
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [coin, { address, link }] of Object.entries(ADDRESSES)) {
      await expect(page.locator(`#${coin} .address`)).toHaveText(address);
      await expect(page.locator(`#${coin} a`)).toHaveAttribute('href', link);
      expect(await scan(page, `#${coin}`)).toBe(link);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  if (browserName === 'chromium') {
    await page.locator('#copy-zcash').click();
    await expect(page.locator('#zcash [role=status]')).toHaveText('Zkopírováno');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ADDRESSES.zcash.address);
  }
  await page.locator('#language').selectOption('sk');
  await expect(page.locator('h1')).toHaveText('Podporte Outis');
  expect(network.strays()).toEqual([]);
});

test('support is mentioned after restoring, not before', async ({ page }) => {
  await page.goto('restore/');
  await page.locator('#key').setInputFiles({ name: 'k.md', mimeType: '', buffer: Buffer.from(KEY) });
  await page.locator('#answer').fill('Dopis pro [PERSON_4829].');
  await page.locator('#restore').click();
  await expect(page.locator('#restored')).toContainText('Jiřina Dvořáková');
  await expect(page.locator('#helped')).toHaveCount(0);
  await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  const [support] = await Promise.all([page.waitForEvent('popup'), page.locator('#helped a').click()]);
  await expect(support.locator('h1')).toHaveText('Podpořte Outis');
  // The restored text is still there.
  await expect(page.locator('#restored')).toContainText('Jiřina Dvořáková');
});
