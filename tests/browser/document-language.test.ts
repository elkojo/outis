import { expect, test } from './site';

test.use({ locale: 'en-GB' });

test('the start page names the languages of documents, and leads to the table', async ({ page, network }) => {
  await page.goto('');
  await expect(page.locator('#reads')).toContainText('English, Czech, Slovak, German and Spanish');
  await page.locator('#reads a').click();
  await expect(page).toHaveURL(/help\/#languages$/);
  await expect(page.locator('#languages tbody tr')).toHaveCount(6);
  await expect(page.locator('#languages')).toBeInViewport();
  expect(network.strays()).toEqual([]);
});

for (const locale of ['en-GB', 'cs-CZ', 'sk-SK', 'de-DE', 'es-ES']) {
  test(`the table fits on a phone: ${locale}`, async ({ browser, server }) => {
    const context = await browser.newContext({ locale, viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    await page.goto(`${server.url}help/#languages`);
    await expect(page.locator('#languages tbody tr')).toHaveCount(6);
    // Neither the box around the table nor any cell is wider than its place.
    expect(await page.locator('.table, .table th, .table td').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))).toEqual([]);
    await context.close();
  });
}

test('the review shows the recognised language, and another one can be chosen', async ({ page, network }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('');
  await page.locator('#input').fill('Ticket\nAktenzeichen: 4711/26\nKonto-Nr. 1234567\nLampe');
  await page.locator('#run').click();
  const menu = page.locator('#document-language');
  const paper = page.locator('#document');
  await expect(menu).toHaveValue('other', { timeout: 60_000 });
  await page.locator('#view-tags').click();
  // The model finds a number. Only the German rules know that it is the number of a case.
  await expect(paper).not.toContainText('[CASE_');

  // Nothing to lose yet, so nobody is asked.
  await menu.selectOption('de');
  await expect(paper).toContainText('[CASE_');
  await expect(menu).toBeFocused();
  await expect(menu).toHaveValue('de');
  // The language of the page is another matter, and changing it loses nothing.
  await page.locator('#language').selectOption('es');
  await expect(menu).toHaveValue('de');
  await expect(paper).toContainText('[CASE_');
  await page.locator('#language').selectOption('en');

  await page.locator('#confirm').check();
  await page.locator('#word').fill('Lampe');
  await page.locator('#word').press('Enter');
  await expect(paper).not.toContainText('Lampe');
  for (const leave of [() => page.locator('#language-no').click(), () => page.keyboard.press('Escape')]) {
    await menu.selectOption('en');
    await expect(page.locator('dialog')).toContainText('will be lost');
    await leave();
    await expect(menu).toHaveValue('de');
    await expect(paper).not.toContainText('Lampe');
  }
  await menu.selectOption('en');
  await page.locator('#language-yes').click();
  await expect(menu).toHaveValue('en');
  await expect(paper).toContainText('Lampe');
  await expect(page.locator('#confirm')).not.toBeChecked();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(network.strays()).toEqual([]);
  expect(errors).toEqual([]);
});
