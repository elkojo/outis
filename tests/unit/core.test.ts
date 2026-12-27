import { describe, expect, test } from 'vitest';
import { findLeaks, render } from '../../src/core/document';
import { createCode, documentFileName, KeyError, keyFileName, parseKey, writeKey } from '../../src/core/key';
import { normalise } from '../../src/core/normalise';
import { restore } from '../../src/core/restore';
import { createNumbers, findTagLike } from '../../src/core/tags';
import type { KeyEntry } from '../../src/core/types';
import { LANGUAGES, TEXTS } from '../../src/i18n';

const entries: KeyEntry[] = [
  { number: 4829, category: 'PERSON', value: 'Jiřina Dvořáková', forms: ['Dvořáková', 'Dvořákovou'] },
  { number: 7310, category: 'ACCOUNT', value: '19-2000145399/0800', forms: [] },
  { number: 5120, category: 'NATIONAL_ID', value: '805305/1236', forms: [] },
  { number: 6001, category: 'SECRET', value: 'a|b;c\\d\\n', forms: ['two\nlines', ' [x] '.trim()] },
];
const options = { created: new Date(2026, 11, 25, 16, 50), documents: 1, siteUrl: 'https://example.github.io/outis/', texts: TEXTS.en.key };
const problem = (text: string) => {
  try {
    parseKey(text);
  } catch (error) {
    if (error instanceof KeyError) return [error.problem, error.line];
    throw error;
  }
  return 'accepted';
};

describe('tag numbers', () => {
  test('are unique, have four digits and avoid the document', () => {
    let i = 0;
    const next = createNumbers(['Room 1000 and 1001'], () => i++);
    expect([next(), next()]).toEqual([1002, 1003]);
  });
  test('grow longer when four digits run out', () => {
    const next = createNumbers([]);
    const numbers = Array.from({ length: 9500 }, next);
    expect(new Set(numbers).size).toBe(9500);
    expect(numbers.some((n) => n > 9999)).toBe(true);
  });
  test('tag-like text in a source is found', () => {
    expect(findTagLike('see [PERSON_4829] and [1]').map((t) => t.number)).toEqual([4829]);
  });
});

describe('normalised copy', () => {
  test('maps back to the original, also around removed and combined characters', () => {
    const original = 'pan\u00A0R\u030Ci\u0301\u00ADha\u2011Nova\u0301k\r\nx';
    const { text, toOriginal } = normalise(original);
    expect(text).toBe('pan Říha-Novák\nx');
    const at = text.indexOf('Říha');
    expect(original.slice(...toOriginal(at, at + 4))).toBe('R\u030Ci\u0301\u00ADha');
  });
});

describe('key', () => {
  test.each(LANGUAGES)('in %s: warning first, readable again', (language) => {
    const file = writeKey(entries, { ...options, texts: TEXTS[language].key });
    expect(parseKey(file)).toEqual(entries);
    expect(file.indexOf('# ')).toBeLessThan(file.indexOf('4829'));
    expect(file).toContain('https://example.github.io/outis/restore/');
    expect(file).not.toContain('\u2014');
  });
  test('name says what it is', () => {
    expect(keyFileName('K7QM')).toBe('OUTIS-KEY-DO-NOT-SHARE_K7QM.md');
    expect(keyFileName('K7QM', ' Lease / Brno ')).toBe('OUTIS-KEY-DO-NOT-SHARE_Lease-Brno_K7QM.md');
    expect(documentFileName('K7QM', '', 'docx')).toBe('outis-K7QM.docx');
    expect(documentFileName('K7QM', '../nájem 5', 'pdf')).toBe('outis-nájem-5-K7QM.pdf');
    expect(createCode()).toMatch(/^[BCDFGHJKMNPQRTVWXZ2346789]{4}$/);
  });
  test('survives a text editor: Windows line endings, byte order mark, spaces, lost outer bars', () => {
    const file = writeKey(entries, options);
    expect(parseKey('\uFEFF' + file.replaceAll('\n', '\r\n'))).toEqual(entries);
    expect(parseKey(file.replace(/^\| (\[PERSON.*) \|$/m, '$1'))).toEqual(entries);
    expect(parseKey(file.replace(/ \| /g, '    |  ') + '\n\n')).toEqual(entries);
    expect(parseKey(file.replaceAll('_', '\\_'))).toEqual(entries);
  });
  test('a hand edit counts', () => {
    const file = writeKey(entries, options).replace('| Jiřina Dvořáková |', '| Jiřina Nová |');
    expect(parseKey(file)[0]!.value).toBe('Jiřina Nová');
  });
  test('refuses other files, newer versions and damaged rows, and names the line', () => {
    const file = writeKey(entries, options);
    const line = file.split('\n').findIndex((l) => l.includes('7310')) + 1;
    expect(problem('# Notes')).toEqual(['not-a-key', null]);
    expect(problem(file.replace('outis-key: 1', 'outis-key: 2'))).toEqual(['newer-version', null]);
    expect(problem(file.replace('[ACCOUNT_7310]', '[ACCOUNT_73'))).toEqual(['damaged-row', line]);
    expect(problem(file.replace('[ACCOUNT_7310]', '[ACCOUNT_4829]'))).toEqual(['duplicate-number', line]);
    expect(problem(file.replace('| 19-2000145399/0800 |', '|  |'))).toEqual(['damaged-row', line]);
  });
});

describe('restore (spec section 7)', () => {
  const run = (answer: string) => {
    const { text, segments } = restore(answer, entries);
    const values = segments.filter((s) => s.kind === 'value');
    return { text, altered: values.some((v) => v.altered), check: values.some((v) => v.check), unknown: segments.filter((s) => s.kind === 'unknown').map((s) => s.text) };
  };
  const name = 'Jiřina Dvořáková';
  test.each([
    ['[PERSON_4829]', name, false],
    ['**[PERSON_4829]**', `**${name}**`, false],
    ['\\[PERSON_4829\\]', name, false],
    ['\\[PERSON\\_4829\\]', name, false],
    ['[person_4829]', name, true],
    ['PERSON_4829', name, true],
    ['[PERSON_4829', name, true],
    ['[OSOBA_4829]', name, true],
    ['[PERSON 4829]', name, true],
    ['[4829]', name, true],
    ['[NATIONALID_5120]', '805305/1236', true],
  ])('%s', (tag, value, altered) => {
    expect(run(`Seen ${tag}, today.`)).toEqual({ text: `Seen ${value}, today.`, altered, check: value.includes(name), unknown: [] });
  });
  test('an attached ending is removed and marked, other attached text stays', () => {
    expect(run('dal [PERSON_4829]ovi klíč')).toMatchObject({ text: `dal ${name} klíč`, check: true });
    expect(run('s [PERSON_4829]-ovou')).toMatchObject({ text: `s ${name}`, check: true });
    expect(run("[PERSON_4829]'s flat")).toMatchObject({ text: `${name}'s flat`, altered: false });
    expect(run('[PERSON_4829]and more')).toMatchObject({ text: `${name}and more`, check: true });
  });
  test('an unknown number is left and marked', () => {
    expect(run('[PERSON_1111] met [PERSON_4829]')).toMatchObject({ text: `[PERSON_1111] met ${name}`, unknown: ['[PERSON_1111]'] });
    expect(run('[OSOBA_1111]').unknown).toEqual(['[OSOBA_1111]']);
  });
  test('ordinary text is left alone', () => {
    for (const plain of ['4829', 'in 4829 cases', '[2024]', '[Smith 2024]', 'ISO_9001', '[note]']) {
      expect(run(plain)).toEqual({ text: plain, altered: false, check: false, unknown: [] });
    }
  });
  test('missing tags are listed, a foreign key is recognised', () => {
    const partly = restore('[PERSON_4829]', entries);
    expect(partly.missing.map((e) => e.number)).toEqual([7310, 5120, 6001]);
    expect(partly.wrongKey).toBe(false);
    expect(restore('[PERSON_1111] and [EMAIL_2222]', entries).wrongKey).toBe(true);
    expect(restore('no tags at all', entries).wrongKey).toBe(false);
  });
});

describe('document', () => {
  const original = 'Paní Dvořáková prodává. S paní Dvořákovou jednal úřad.';
  const occurrences = ['Dvořáková', 'Dvořákovou'].map((form) => {
    const start = original.indexOf(form + (form.endsWith('u') ? '' : ' '));
    return { start, end: start + form.length, entity: 0, uncertain: false };
  });
  const entity = { ...entries[0]!, valueUncertain: false };
  const session = render(original, occurrences, [4829], [entity]);

  test('an unedited document comes back exactly, an edited one keeps the forms it can', () => {
    expect(session.anonymized).toBe('Paní [PERSON_4829] prodává. S paní [PERSON_4829] jednal úřad.');
    expect(restore(session.anonymized, entries, session).text).toBe(original);
    expect(restore(`Shrnutí: ${session.anonymized} Konec.`, entries, session).text).toContain('S paní Dvořákovou jednal');
    expect(restore('Viz [PERSON_4829].', entries, session).text).toBe('Viz Jiřina Dvořáková.');
  });
  test('the last check finds values in capitals and with other spacing', () => {
    expect(findLeaks(session.anonymized, entries)).toEqual([]);
    expect(findLeaks('DVOŘÁKOVOU', entries)).toHaveLength(1);
    expect(findLeaks('účet 19 - 2000145399 / 0800', entries)).toHaveLength(1);
    expect(findLeaks('805305\u00A0/\u00A01236', entries)).toHaveLength(1);
  });
});
