import { describe, expect, test } from 'vitest';
import { analyse, anonymize } from '../../src/anonymize';
import type { Category } from '../../src/core/categories';
import { findLeaks } from '../../src/core/document';
import { formatTag } from '../../src/core/tags';

const entry = (category: Category, number: number, value: string) => ({ number, category, value, forms: [] as string[] });

describe('the last check and our own tags', () => {
  const entries = [entry('PERSON', 1111, 'ID'), entry('CUSTOMER_ID', 4821, '48211'), entry('CASE', 3333, 'Case')];
  const found = (text: string) => findLeaks(text, entries).map((l) => l.text);

  test('a hidden "ID" is not found inside [CUSTOMER_ID_4821]', () => {
    expect(found(`Zákazník ${formatTag('CUSTOMER_ID', 4821)}, spis ${formatTag('CASE', 3333)}.`)).toEqual([]);
  });
  test('it is still found everywhere else, also right next to a tag and in a tag that is not ours', () => {
    expect(found('ID zákazníka: [CUSTOMER_ID_4821]')).toEqual(['ID']);
    expect(found('[CUSTOMER_ID_4821]ID')).toEqual(['ID']);
    expect(found('[CUSTOMER_ID_9999]')).toEqual(['ID']);
  });
  test('two words around a tag are not one value', () => {
    expect(findLeaks('Jan [CASE_3333] Novák', [entry('PERSON', 2222, 'Jan Novák'), entries[2]!])).toEqual([]);
  });
  test('positions still point into the text', () => {
    const text = '[CUSTOMER_ID_4821] a ID';
    const [leak] = findLeaks(text, entries);
    expect(text.slice(leak!.start, leak!.end)).toBe('ID');
  });
});

test('a label is not a name', async () => {
  const text = 'Podepsal Jan Novák ID 48211. Pan ID zákazníka: 77123, Tax ID.';
  const { entries } = await anonymize(text, { model: async (t) => [{ start: t.indexOf('Tax ID') + 4, end: t.indexOf('Tax ID') + 6, label: 'PERSON' }] });
  expect(entries.flatMap((e) => [e.value, ...e.forms]).filter((v) => /\bID\b/i.test(v))).toEqual([]);
});

test('a first name that stands alone for a known person is hidden everywhere', async () => {
  const text = 'Prodávající Mark Novák. Mark souhlasí. Dnes přišel i Mark.';
  const { session } = await anonymize(text, { model: async () => [{ start: 12, end: 22, label: 'PERSON' }, { start: 24, end: 28, label: 'PERSON' }] });
  expect(session.anonymized).not.toContain('Mark');
});

test('hiding a word inside a place that covers more does not break the review', async () => {
  const text = 'Volal JAN Jan dnes.';
  const { review } = await analyse(text, { model: async () => [{ start: 6, end: 13, label: 'ORG' }] });
  review.hide(6, 9, 'PERSON');
  expect(review.outcome().session.anonymized).toMatch(/^Volal \[\w+_\d+\] dnes\.$/);
});

test('whatever is detected and clicked, the review passes its own check', async () => {
  // Fixed seed: the same documents in every run. Words are chosen to collide with tags, forms and each other.
  let seed = 20261225;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const words = ['ID', 'Id', 'id', 'Case', 'Person', 'TAX', 'Jan', 'JAN', 'Novák', 'Novákem', 'NOVÁK', 'Ida', 'Idy', 'Nováková', 'Petr', 'P.', 'J.', 'Alfa', 'ALFA', 'Alfa s.r.o.', 'Order', 'User', 'AB12', '4821', '48 211', 'účet', 'pan', 'paní', 'smlouva', 'the', 'Mark', 'mark', 'Will', "Mark's", 'Brno', 'v', 'a', 'číslo:', '-', '.', '\n', ',', 'ID:', 'ID-', 'Ústavní soud', '1. 5. 2025'];
  const labels = ['PERSON', 'PERSON', 'ORG', 'SECRET', 'USERNAME', 'ADDRESS', 'ID_NUMBER', 'FINANCIAL', 'DATE_OF_BIRTH'];
  for (let run = 0; run < 1500; run++) {
    const text = Array.from({ length: 6 + Math.floor(random() * 30) }, () => pick(words)).join(' ');
    const tokens = [...text.matchAll(/\S+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
    const spans = tokens.flatMap((token, i) => (random() < 0.2 ? [{ start: token.start, end: (random() < 0.5 && tokens[i + 1] ? tokens[i + 1]! : token).end, label: pick(labels) }] : []));
    const { review } = await analyse(text, { model: async () => spans, hardBreaks: random() < 0.5 });
    const steps = [`${JSON.stringify(text)} ${spans.map((s) => `${text.slice(s.start, s.end)}:${s.label}`)}`];
    const clean = () => expect(review.outcome().leaks.map((l) => l.text), steps.join(' > ')).toEqual([]);
    clean();
    for (let i = 0; i < 4 && review.places.length; i++) {
      const [place, other, token] = [pick(review.places), pick(review.places), pick(tokens)];
      const actions: Record<string, () => unknown> = {
        place: () => review.setPlace(place.id, !place.hidden),
        subject: () => review.setSubject(place.entity, !place.hidden),
        split: () => review.split(place.id),
        merge: () => review.merge(place.entity, other.entity),
        recategorize: () => review.recategorize(place.entity, pick(['PERSON', 'COMPANY', 'CUSTOM'] as const)),
        hide: () => review.hide(token.start, token.end, pick(['PERSON', 'CUSTOM', 'COMPANY'] as const)),
        word: () => review.hideWord(pick(words), pick(['PERSON', 'CUSTOM'] as const)),
      };
      const name = pick(Object.keys(actions));
      steps.push(`${name} ${review.textOf(place)} / ${text.slice(token.start, token.end)}`);
      actions[name]!();
      clean();
    }
  }
});
