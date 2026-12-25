import { describe, expect, test } from 'vitest';
import { analyse, anonymize } from '../../src/anonymize';
import type { Category } from '../../src/core/categories';
import { suggest, type Suggestion } from '../../src/check/suggest';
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

test('a hidden "ID" next to a company number gives no empty suggestion', async () => {
  const { review } = await analyse('Harlow (Czech) Ltd (company number 01234567)\n\nTax ID and user ID\n', { model: async () => [] });
  review.hideWord('ID', 'CUSTOM');
  expect(review.outcome().session.anonymized).toMatch(/\[COMPANY_ID_\d+\]/);
  expect(suggest(review).filter((s) => s.reason === 'copy' || !s.text.trim())).toEqual([]);
});

test('whatever is detected and clicked, the review passes its own check and every suggestion can be decided', async () => {
  // Fixed seed: the same documents in every run. For a wider search: SEED=7 RUNS=3000 npx vitest run own-check Words are chosen to collide with tags, forms and each other.
  let seed = Number(process.env.SEED ?? 20261225);
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const words = ['ID', 'Id', 'id', 'Case', 'Person', 'TAX', 'Jan', 'JAN', 'Novák', 'Novákem', 'NOVÁK', 'Ida', 'Idy', 'Nováková', 'Petr', 'P.', 'J.', 'Alfa', 'ALFA', 'Alfa s.r.o.', 'Order', 'User', 'AB12', '4821', '48 211', 'účet', 'pan', 'paní', 'smlouva', 'the', 'Mark', 'mark', 'Will', "Mark's", 'Brno', 'v', 'a', 'číslo:', '-', '.', '\n', ',', 'ID:', 'ID-', 'Ústavní soud', '1. 5. 2025', 'Harlow (Czech) Ltd', '(company number 01234567)', 'TT 914 KL', 'j_novak', 'jan@firma.example', 'AB-1234/5', 'r. č.', 'Horní Lhotka', 'Svobo\u200Bdová', '+420\u200B777', 'J. N.'];
  const labels = ['PERSON', 'PERSON', 'ORG', 'SECRET', 'USERNAME', 'ADDRESS', 'ID_NUMBER', 'FINANCIAL', 'DATE_OF_BIRTH'];
  for (let run = 0; run < Number(process.env.RUNS ?? 500); run++) {
    const text = Array.from({ length: 6 + Math.floor(random() * 30) }, () => pick(words)).join(' ');
    const tokens = [...text.matchAll(/\S+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
    const spans = tokens.flatMap((token, i) => (random() < 0.2 ? [{ start: token.start, end: (random() < 0.5 && tokens[i + 1] ? tokens[i + 1]! : token).end, label: pick(labels) }] : []));
    // The model sees the text without invisible characters, so there the same words stand at other positions.
    const plain = (at: number) => at - (text.slice(0, at).match(/\u200B/g)?.length ?? 0);
    const { review } = await analyse(text, { model: async () => spans.map((s) => ({ ...s, start: plain(s.start), end: plain(s.end) })), hardBreaks: random() < 0.5 });
    const steps = [`${JSON.stringify(text)} ${spans.map((s) => `${text.slice(s.start, s.end)}:${s.label}`)}`];
    /** Presses a button of a suggestion. It must show real text and be gone afterwards. */
    const decide = (suggestion: Suggestion, button: 'hide' | 'stay') => {
      const [first] = suggestion.places;
      steps.push(`${button} suggestion ${JSON.stringify(suggestion.text)} (${suggestion.reason})`);
      const trail = steps.join(' > ');
      expect(suggestion.text.trim(), trail).not.toBe('');
      for (const place of suggestion.places) expect(review.textOf(place).replace(/\u200B/g, ''), trail).toBe(suggestion.text);
      if (button === 'hide') expect(review.hide(first!.start, first!.end, suggestion.category), trail).toBeGreaterThan(0);
      else review.leaveVisible(suggestion.places, suggestion.category);
      expect(suggest(review).filter((s) => s.text === suggestion.text && s.places.some((p) => p.start === first!.start)), trail).toEqual([]);
    };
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
      expect(() => review.outcome(), steps.join(' > ')).not.toThrow();
    }
    // The user may leave a part of a longer hidden value visible. What blocks the download then stands in the list.
    for (let i = 0; review.outcome().leaks.length && i < 30; i++) {
      const copy = suggest(review).find((s) => s.reason === 'copy');
      steps.push(`decide ${copy?.text}`);
      expect(copy, steps.join(' > ')).toBeDefined();
      decide(copy!, pick(['hide', 'stay'] as const));
    }
    clean();
    // Each suggestion shows real text, and either button makes it go away.
    for (const button of ['hide', 'stay'] as const) {
      const list = suggest(review);
      if (!list.length) break;
      decide(pick(list), button);
    }
  }
}, 60_000);
