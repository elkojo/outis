import { expect, test, vi } from 'vitest';
import { analyse } from '../../src/anonymize';
import { suggest } from '../../src/check/suggest';
import { TEXTS, LANGUAGES } from '../../src/i18n';

const text = 'Ticket\nAktenzeichen: 4711/26\nKonto-Nr. 1234567\n';

test('another language brings its own rules, and the model is not asked again', async () => {
  const model = vi.fn(async () => []);
  const guessed = await analyse(text, { model });
  expect(guessed.language).toBe('other');
  const german = await guessed.again('de');
  expect(german.language).toBe('de');
  const shown = (a: typeof german) => a.review.outcome().session.anonymized;
  expect(shown(german)).not.toMatch(/4711|1234567/);
  expect(shown(guessed)).toContain('4711');
  // And back again, from a review that was itself chosen.
  expect((await german.again('other')).review.places).toHaveLength(guessed.review.places.length);
  expect(model).toHaveBeenCalledTimes(1);
});

test('the chosen language also counts for words hidden by hand and for suggestions', async () => {
  const czech = await analyse('Dvořák, Dvořákovi.', { model: async () => [], language: 'cs' });
  czech.review.hide(0, 6, 'PERSON');
  expect(czech.review.outcome().session.anonymized).not.toContain('Dvořák');
  const other = await czech.again('other');
  other.review.hide(0, 6, 'PERSON');
  expect(other.review.outcome().session.anonymized).toContain('Dvořákovi');
  // Spanish number plates are suspicious only in a Spanish text.
  const plate = await analyse('1234 BCD', { model: async () => [], language: 'en' });
  const spanish = await analyse('1234 BCD', { model: async () => [], language: 'es' });
  const reasons = (a: typeof plate) => [...suggest(a.review, { language: a.language }).map((s) => s.text), ...a.review.places.map((p) => a.review.textOf(p))];
  expect(reasons(spanish)).toContain('1234 BCD');
  expect(reasons(plate)).not.toContain('1234 BCD');
});

test.each(LANGUAGES)('the table of languages in %s has a row for each language and one for the others', (language) => {
  const { columns, rows } = TEXTS[language].help.languages;
  expect(rows).toHaveLength(LANGUAGES.length + 1);
  for (const row of rows) expect(row).toHaveLength(columns.length);
});
