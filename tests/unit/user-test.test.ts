/** Every detection finding of the user test of 2026-12-27, with the invented texts of its files. */
import { beforeAll, describe, expect, test } from 'vitest';
import { analyse } from '../../src/anonymize';
import { suggest } from '../../src/check/suggest';
import { merge } from '../../src/detect/merge';
import type { DetectWithModel } from '../../src/detect/model';
import { loadModelFromDisk } from '../fixtures';

let model: DetectWithModel;
beforeAll(async () => void (model = await loadModelFromDisk()));

const run = async (text: string, hardBreaks = true) => {
  const { review } = await analyse(text, { model, hardBreaks });
  const hidden = review.places.filter((p) => p.hidden);
  return { review, found: hidden.map((p) => `${review.subject(p.entity).category} ${review.textOf(p)}`), ai: review.outcome().session.anonymized };
};

describe('whole values', () => {
  test('a car plate in a table cell', async () => {
    expect((await run('Employee ID\nBWL-00482\nCar registration\nBD51 SMR\nMobile\n07700 900456')).found).toContain('VEHICLE BD51 SMR');
  });
  test('a company with a small word in its name, but not the sentence before it', async () => {
    expect((await run('5. Správu domu vykonává společnost Domovní servis Morava s.r.o., IČO 27074358.')).found).toContain('COMPANY Domovní servis Morava s.r.o.');
    expect((await run('Pan Karel Novák zastupuje firmu Alfa s.r.o. ve sporu.')).found).toContain('COMPANY Alfa s.r.o.');
  });
  test('the town above the signatures', async () => {
    expect((await run('Smlouva se uzavírá na dobu neurčitou.\nV Kuřimi dne 28. 1. 2026\nBohumil Křepelka')).found).toContain('ADDRESS Kuřimi');
    expect((await run('V Banskej Bystrici dňa 3. 5. 2026')).found).toContain('ADDRESS Banskej Bystrici');
    expect((await run('V článku 5 ze dne 3. 5. 2026 je vše.')).found).toEqual([]);
  });
  test('brackets of a phone number go with it', async () => {
    expect((await run('Phone: (01752) 496 0155     E-mail: harriet.lindqvist@home.example')).found[0]).toBe('PHONE (01752) 496 0155');
  });
  test('a British postcode is one piece with its town', async () => {
    expect((await run('Brightwater Logistics Ltd, 14 Harbour Lane, Bristol BS1 4QT')).found.at(-1)).toMatch(/Bristol BS1 4QT$/);
  });
});

describe('categories the AI can trust', () => {
  test("a surname with 's is the person, not a company", async () => {
    const { ai } = await run("Dear Daniel Okafor,\nwelcome.\nOkafor's previous employer, Kestrel Foods, confirmed his references.");
    const [first] = /\[PERSON_\d+\]/.exec(ai)!;
    expect(ai).toContain(`${first}'s previous employer`);
  });
  test('a company named after two people is one company', async () => {
    for (const text of ['Please pay Marlow & Finch by Friday. Best wishes, Oliver Finch', 'Please pay to: Marlow & Finch, sort code 20-45-53. Best wishes, Oliver Finch']) {
      const { found } = await run(text);
      expect(found).toContain('COMPANY Marlow & Finch');
      expect(found).toContain('PERSON Oliver Finch');
      expect(found.some((f) => /ADDRESS|PERSON Finch/.test(f))).toBe(false);
    }
    expect((await run('Supplier: Marlow & Finch Carpentry, 8 Orchard Road, Exeter EX4 6TN')).found[0]).toBe('COMPANY Marlow & Finch Carpentry');
  });
  test('ordinary pairs and couples are no company', async () => {
    expect((await run('See the Terms & Conditions and the Health & Safety rules. Q & A follows.')).found).toEqual([]);
    expect((await run('A card from Lucy & Peter arrived.')).found.some((f) => f.startsWith('COMPANY'))).toBe(false);
  });
  test('a table heading is no person, Holdings is a company', async () => {
    const { found } = await run('| Who | Task |\n|---|---|\n| Lucy Hargreaves | budget |\n| Imran Qureshi | contract with Pemberton Holdings |', false);
    expect(found).not.toContain('PERSON Who');
    expect(found).toContain('COMPANY Pemberton Holdings');
  });
  test('NHS number and card expiry', async () => {
    expect((await run('Patient: Rosalind Achterberg\nNHS number: 943 476 5919')).found).toContain('INSURANCE_ID 943 476 5919');
    expect((await run('Card payment received: 4539 1488 0343 6467, exp. 09/28.')).found).toEqual(['CARD 4539 1488 0343 6467', 'CARD 09/28']);
  });
});

test('numbers of one kind are treated alike', async () => {
  const names = ['Nadia Thornbury', 'Peter Drummond', 'Clara Castellan', 'Hugo Greaves'];
  const lines = Array.from({ length: 40 }, (_, i) => `${i + 1}. On ${(i % 28) + 1} May 2026 ${names[i % 4]} called the office about parcel ${10007 + i * 1117} and asked for a refund. The team wrote a note.`);
  const { review } = await run(lines.join('\n'));
  const parcels = [...review.text.matchAll(/(?<=parcel )\d+/g)].map((m) => review.places.some((p) => p.hidden && p.start <= m.index && p.end >= m.index + 5));
  expect(new Set(parcels).size).toBe(1);
  expect(review.places.filter((p) => p.uncertain).length).toBeLessThan(5);
  expect(suggest(review).filter((s) => s.reason === 'number').length).toSatisfy((n: number) => n === 0 || n === 40);
});

test('merging never makes two findings overlap, whatever touches what', () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const text = Array.from({ length: 60 }, (_, i) => ['Marlow', '&', 'Finch', '12', 'Bath', ','][i % 6]).join(' ');
  const categories = ['ADDRESS', 'PERSON', 'COMPANY'] as const;
  for (let round = 0; round < 3000; round++) {
    const candidates = Array.from({ length: 2 + random(7) }, () => {
      const start = random(text.length - 2);
      return { start, end: start + 1 + random(Math.min(40, text.length - start - 1)), category: categories[random(3)]!, trust: 1 + random(5), uncertain: random(2) === 0 };
    });
    const found = merge(text, candidates);
    for (let i = 1; i < found.length; i++) expect(found[i]!.start).toBeGreaterThanOrEqual(found[i - 1]!.end);
  }
});

test('a Czech postcode after the town belongs to the address, an amount does not', async () => {
  const lease = 'Nájemkyně: Mgr. Jiřina Vostřelová, nar. 3. 11. 1990, bytem Na Výsluní 9, Kuřim 664 34, OP č. 204518736, datová schránka x7k2m9q';
  expect((await run(lease)).found).toContain('ADDRESS Na Výsluní 9, Kuřim 664 34');
  expect((await run('V domě č. 9, Kuřim 664 340 Kč.')).found.join()).not.toMatch(/664 34/);
});

test('a Czech company with a lower-case word inside is hidden whole', async () => {
  const { review } = await run('Správu domu vykonává Domovní servis Morava s.r.o., IČO 27074358.');
  expect(review.places.filter((p) => p.hidden).map((p) => review.text.slice(p.start, p.end))).toContain('Domovní servis Morava s.r.o.');
});
