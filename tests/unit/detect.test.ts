import { readFileSync, writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { anonymize } from '../../src/anonymize';
import { parseKey, writeKey } from '../../src/core/key';
import { normalise } from '../../src/core/normalise';
import { restore } from '../../src/core/restore';
import { birthNumber, companyNumber, iban, localAccount, luhn } from '../../src/detect/checks';
import { splitText } from '../../src/detect/chunks';
import type { DetectWithModel } from '../../src/detect/model';
import { TEXTS } from '../../src/i18n';
import { loadFixtures, loadModelFromDisk } from '../fixtures';
import { measure, pointsToMisses, summary } from '../measure';

const noModel: DetectWithModel = async () => [];
/** Rules only, so that each rule has to work without the model. */
const rules = async (text: string) => {
  const { review, session } = await anonymize(text, { model: noModel });
  const hidden = review.places.filter((p) => p.hidden);
  return { found: hidden.map((p) => `${review.subject(p.entity).category}${p.uncertain ? '?' : ''} ${review.textOf(p)}`), text: session.anonymized };
};

test('checksums', () => {
  expect(['805305/9410', '7506199833', '010809/9134'].map(birthNumber)).toEqual([true, true, true]);
  expect(['805305/1236', '809905/9410', '123'].map(birthNumber)).toEqual([false, false, false]);
  expect(['99042380', '99042381'].map(companyNumber)).toEqual([true, false]);
  expect(['19-2000145399/0800', '19-2000145398/0800', '19-2000145399/0001'].map(localAccount)).toEqual([true, false, false]);
  expect(['SK98 0900 0000 0038 0308 9655', 'SK98 0900 0000 0038 0308 9656'].map(iban)).toEqual([true, false]);
  expect(['4111 1111 1111 1111', '4111 1111 1111 1112'].map(luhn)).toEqual([true, false]);
});

describe('rules without the model', () => {
  test.each([
    ['rodné číslo 805305/1236', ['NATIONAL_ID? 805305/1236']],
    ['r. č.: 805305/9410', ['NATIONAL_ID 805305/9410']],
    ['IČO 99042381', ['COMPANY_ID? 99042381']],
    ['jednal Novák', ['PERSON? Novák']],
    ['datová schránka: abc2def', ['DATABOX abc2def']],
    ['mezi firmou Alfa Stavby s.r.o. a dalšími', ['COMPANY Alfa Stavby s.r.o.']],
    ['Harlow Finch (Czech) Ltd shall pay', ['COMPANY Harlow Finch (Czech) Ltd']],
    ['zastoupená (Alfa Stavby s.r.o.) takto', ['COMPANY Alfa Stavby s.r.o.']],
    ['První česká stavební, a. s., Praha', ['COMPANY První česká stavební, a. s.']],
    ['sp. zn. 12 C 341/2024', ['CASE 12 C 341/2024']],
    ['smlouva o dílo č. 2025/048', ['CONTRACT 2025/048']],
    ['VS: 2023117', ['CONTRACT 2023117']],
    ['EČV BA 123 XY', ['VEHICLE BA 123 XY']],
    ['volejte 777 000 142', ['PHONE? 777 000 142']],
    ['card 4111-1111-1111-1111', ['CARD 4111-1111-1111-1111']],
    ['Password: Blue!Harbor77', ['SECRET Blue!Harbor77']],
  ])('%s', async (text, expected) => expect((await rules(text)).found).toEqual(expected));

  test.each([
    'podle zákona č. 89/2012 Sb. a č. 40/1964 Zb.',
    'cena 1 250 000 Kč, splatná 15. 1. 2026',
    'verze 3.2.1.4 vyšla v pondělí',
    'od 1. 1. 2026 do 31. 12. 2026',
    'Okresní soud v Blansku a Katastrální úřad pro Jihomoravský kraj',
    'v Brně je 380 000 obyvatel a 1 250 000 000 důvodů',
  ])('leaves alone: %s', async (text) => expect((await rules(text)).found).toEqual([]));

  test('a number is hidden whole or not at all', async () => {
    const half: DetectWithModel = async (t) => [{ start: t.indexOf('211'), end: t.indexOf('211') + 3, label: 'ID_NUMBER' }];
    expect((await anonymize('položka 48 211 v seznamu', { model: half })).session.anonymized).toMatch(/^položka \[CUSTOMER_ID_\d+\] v seznamu$/);
  });

  test('own words are hidden in every place', async () => {
    const { session } = await anonymize('Projekt Lyra začíná. LYRA a Lyra.', { model: noModel, custom: ['Lyra'] });
    expect(session.anonymized.match(/\[CUSTOM_\d+\]/g)).toHaveLength(3);
  });

  test('switching a category off leaves it visible', async () => {
    const { session } = await anonymize('IČO 99042380, r. č. 805305/9410', { model: noModel, categories: new Set(['NATIONAL_ID']) });
    expect(session.anonymized).toMatch(/^IČO 99042380, r\. č\. \[NATIONAL_ID_\d+\]$/);
  });
});

test('long texts are split without losing or doubling anything', () => {
  const text = 'Věta jedna. Věta dvě.\n\n'.repeat(900) + 'x'.repeat(9000);
  const chunks = splitText(text);
  expect(chunks.map((c) => c.text).join('')).toBe(text);
  expect(chunks.every((c) => c.text.length <= 4000 && text.startsWith(c.text, c.start))).toBe(true);
});

describe('with the model, on all test texts', () => {
  const runs = { tuning: [] as Awaited<ReturnType<typeof measure>>, heldout: [] as Awaited<ReturnType<typeof measure>> };
  let model: DetectWithModel;
  beforeAll(async () => {
    model = await loadModelFromDisk();
    runs.tuning = await measure('tuning', model);
    runs.heldout = await measure('heldout', model);
  }, 60_000);
  const all = () => [...runs.tuning, ...runs.heldout];

  // Written after the rules, as a check on texts the rules were not made for.
  test.each([
    ['Zavolejte panu Novákovi na 777 000 142. Děkuji.', ['Novák', '777 000 142'], 'Zavolejte panu # na #. Děkuji.'],
    ['Nejprve jednal Vrzal a poté Koudelová. Vrzalovi jsme poslali zápis.', ['Vrzal', 'Koudelová'], 'Nejprve jednal # a poté #. # jsme poslali zápis.'],
    ['Přítomni: Jan Malý, Eva Malá a Ing. Jana Černá, CSc. Malý navrhl odklad, Černá ne.', ['Jan Malý', 'Eva Malá', 'Jana Černá'], 'Přítomni: #, # a Ing. #, CSc. # navrhl odklad, # ne.'],
    ['Jméno;RČ\nNovák Jan;750619/9833', ['Jan Novák', '750619/9833'], 'Jméno;RČ\n#;#'],
    ['Včera volal Ďurica. Ďuricovi treba odpovedať, vec je na Mestskom súde Košice.', ['Ďurica'], 'Včera volal #. # treba odpovedať, vec je na Mestskom súde Košice.'],
  ])('%s', async (text, values, shape) => {
    const { session, entries } = await anonymize(text, { model });
    expect(session.anonymized.replace(/\[[A-Z_]+_\d+\]/g, '#')).toBe(shape);
    expect(entries.map((e) => e.value).sort()).toEqual([...values].sort());
  });

  test('the round trip gives back the exact original', () => {
    expect(all()).toHaveLength(32);
    for (const { fixture, result } of all()) {
      expect(restore(result.session.anonymized, result.entries, result.session).text).toBe(fixture.text);
    }
  });

  test('with the key file alone, every tag comes back as one of its own forms', () => {
    for (const { fixture, result } of all()) {
      const entries = parseKey(writeKey(result.entries, { created: new Date(), documents: 1, siteUrl: 'https://example.github.io/outis/', texts: TEXTS.cs.key }));
      const restored = restore(result.session.anonymized, entries);
      expect(restored.missing).toEqual([]);
      expect(restored.segments.some((s) => s.kind === 'unknown')).toBe(false);
      const places = result.replacements;
      const values = restored.segments.filter((s) => s.kind === 'value');
      expect(values).toHaveLength(places.length);
      values.forEach((value, i) => {
        const original = normalise(fixture.text.slice(places[i]!.start, places[i]!.end)).text.replace(/\s+/g, ' ');
        expect([value.entry.value, ...value.entry.forms]).toContain(original);
      });
    }
  });

  test('no hidden value is left in any result', () => {
    for (const { fixture, result } of all()) expect([fixture.name, result.leaks]).toEqual([fixture.name, []]);
  });

  test('accuracy is not worse than the last recorded run', async () => {
    const check = async (set: 'tuning' | 'heldout') => {
      const texts = await Promise.all(loadFixtures(set).map((f) => pointsToMisses(f, model)));
      return { pointed: texts.reduce((n, t) => n + t.tried - t.missed.length, 0), tried: texts.reduce((n, t) => n + t.tried, 0), noise: texts.reduce((n, t) => n + t.noise.length, 0) };
    };
    const now = { tuning: { ...summary(runs.tuning), check: await check('tuning') }, heldout: { ...summary(runs.heldout), check: await check('heldout') } };
    const file = 'tests/accuracy-baseline.json';
    if (process.env.RECORD_ACCURACY) writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
    const recorded = JSON.parse(readFileSync(file, 'utf8')) as typeof now;
    for (const set of ['tuning', 'heldout'] as const) {
      expect(now[set].expected, 'the test texts changed: record the accuracy again').toBe(recorded[set].expected);
      for (const [category, [found]] of Object.entries(recorded[set].byCategory)) expect(now[set].byCategory[category]![0], `${set} ${category}`).toBeGreaterThanOrEqual(found);
      for (const key of ['extra', 'split', 'merged', 'wrongCategory'] as const) expect(now[set][key], `${set} ${key}`).toBeLessThanOrEqual(recorded[set][key]);
      expect(now[set].check.pointed, `${set}: suggested check`).toBeGreaterThanOrEqual(recorded[set].check.pointed);
      expect(now[set].check.noise, `${set}: noise of the suggested check`).toBeLessThanOrEqual(recorded[set].check.noise);
    }
  }, 30_000);
});
