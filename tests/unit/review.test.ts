import { describe, expect, test } from 'vitest';
import { analyse } from '../../src/anonymize';
import { blindSpots, suggest } from '../../src/check/suggest';

const open = async (text: string) => (await analyse(text, { model: async () => [] })).review;
const shape = (text: string) => text.replace(/\[([A-Z_]+)_\d+\]/g, '[$1]');
const TEXT = 'Paní Jiřina Dvořáková, IČO 99042380, prodává. S paní Dvořákovou jednal Vrzal dne 5. 3. 2025. Vrzalovi patří IČO 99042380.';

describe('decisions of the user', () => {
  test('one place, a whole value, a category, and undo', async () => {
    const review = await open(TEXT);
    const start = shape(review.outcome().session.anonymized);
    const [first, second] = review.places.filter((p) => review.subject(p.entity).value === 'Jiřina Dvořáková');
    review.setPlace(first!.id, false);
    expect(review.outcome().session.anonymized).toContain('Paní Jiřina Dvořáková');
    expect(review.outcome().leaks).toEqual([]);
    review.setSubject(second!.entity, false);
    expect(review.outcome().session.anonymized).toContain('S paní Dvořákovou');
    review.setCategory('COMPANY_ID', false);
    review.setCategory('DATE', true);
    expect(review.outcome().session.anonymized).toMatch(/99042380.*\[DATE_\d+\].*99042380/);
    while (review.canUndo) review.undo();
    expect(shape(review.outcome().session.anonymized)).toBe(start);
  });

  test('a selection is hidden everywhere, in all its forms, under one tag', async () => {
    const review = await open(TEXT);
    const at = TEXT.indexOf('Vrzal');
    expect(review.hide(at - 1, at + 5, 'PERSON')).toBe(2);
    const { session, entries, leaks } = review.outcome();
    expect(session.anonymized).not.toContain('Vrzal');
    expect(entries.find((e) => e.value === 'Vrzal')!.forms).toEqual(['Vrzalovi']);
    expect(leaks).toEqual([]);
  });

  test('a typed word joins a person who is already there', async () => {
    const review = await open('Jednal Jan Novák. Přišel i JAN NOVÁK.');
    const before = review.outcome().entries.length;
    review.hideWord('Novák', 'PERSON');
    expect(review.outcome().entries).toHaveLength(before);
    expect(review.hideWord('nic takového', 'CUSTOM')).toBe(0);
  });

  test('a selection that touches a tag swallows it whole', async () => {
    const review = await open('Smlouva IČO 99042380 platí.');
    review.hide(8, 14, 'CUSTOM');
    expect(shape(review.outcome().session.anonymized)).toBe('Smlouva [CUSTOM] platí.');
  });

  test('merge and split keep the other tags', async () => {
    const review = await open('Jan Novák a Eva Malá. Potom Jan Novák odešel.');
    const [jan, eva, again] = review.places as [never, never, never] as unknown as { id: number; entity: number }[];
    review.merge(jan!.entity, eva!.entity);
    expect(new Set(review.places.map((p) => review.tagOf(p))).size).toBe(1);
    review.undo();
    review.split(again!.id);
    expect(new Set(review.places.map((p) => review.tagOf(p))).size).toBe(3);
  });

  test('the base form can be corrected', async () => {
    const review = await open(TEXT);
    const { subject } = review.subjects()[0]!;
    review.rename(subject.id, '  Jiřina   Nová ');
    expect(review.outcome().entries[0]!.value).toBe('Jiřina Nová');
  });
});

describe('suggested human check', () => {
  const reasons = async (text: string) => suggest(await open(text)).map((s) => `${s.reason}: ${s.text}`);
  test.each([
    ['Smlouvu četl i Zbořil.', 'capital: Zbořil'],
    ['Bydlí bytem u rodičů v Adamově, okres Blansko.', 'keyword: u rodičů v Adamově'],
    ['Kód zásilky je abc2def.', 'code: abc2def'],
    ['Přiložený list 2025/048 platí.', 'number: 2025/048'],
    ['Podepsáno za firmu, p. N.', 'initials: p. N.'],
    ['Thanks,\nTrevor Lindqvist', 'name: Trevor Lindqvist'],
  ])('%s', async (text, expected) => {
    const review = await open(text);
    for (const { subject } of review.subjects()) review.setSubject(subject.id, true);
    const list = suggest(review).map((s) => `${s.reason}: ${s.text}`);
    if (!review.places.length) expect(list).toContain(expected);
    else expect([...list, ...review.places.map((p) => review.textOf(p))].join()).toContain(expected.split(': ')[1]);
  });

  test('ordinary text gives no suggestion', async () => {
    expect(await reasons('Smlouva podle § 2079 zákona č. 89/2012 Sb. Cena je 1 250 000 Kč. Kupující zaplatí v pondělí 5. 1. 2026.')).toEqual([]);
    expect(await reasons('This Agreement starts on Monday. The Client pays £4,500 to the Company, see Section 12345.')).toEqual([]);
  });

  test('what the user left visible is not brought up again, a repeated word is listed once', async () => {
    const review = await open(TEXT);
    const { subject } = review.subjects().find((s) => s.subject.category === 'COMPANY_ID')!;
    review.setSubject(subject.id, false);
    expect(suggest(review).map((s) => s.text)).not.toContain('99042380');
    const twice = suggest(await open('Volal Zbořil. Pak zase volal Zbořil.'));
    expect(twice.map((s) => [s.text, s.places.length])).toEqual([['Zbořil', 2]]);
  });

  test('the lines about blind spots depend on the file', () => {
    expect(blindSpots('Krátký text.', { pictures: 0 })).toEqual(['descriptions', 'combinations']);
    expect(blindSpots('Pacient má diagnózu. '.repeat(400), { pictures: 2 })).toEqual(['pictures', 'descriptions', 'combinations', 'ending', 'sensitive']);
  });
});
