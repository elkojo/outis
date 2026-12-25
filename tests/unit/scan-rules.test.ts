import { createCanvas, loadImage } from '@napi-rs/canvas';
import { describe, expect, test } from 'vitest';
import { analyse } from '../../src/anonymize';
import { suggest } from '../../src/check/suggest';
import { openPdf } from '../../src/formats/pdf';
import { checkPictures } from '../../src/formats/pdf-check';
import type { OpenError } from '../../src/formats/source';
import { prepare } from '../../src/ocr/prepare';
import { repair } from '../../src/ocr/repair';
import { buildPdf } from '../pdf-file';
import { scan, scanPdf } from '../scan-file';
import { nodeHost, reading } from '../scan-host';

const file = (data: Uint8Array) => new File([data as BlobPart], 'scan.pdf');

test('a tag that is read wrong is no leak, a value with the same digits is', () => {
  const entries = [{ number: 4821, category: 'PERSON' as const, value: 'Ing. Petr Beran', forms: [] }, { number: 7310, category: 'CUSTOMER_ID' as const, value: '4821', forms: [] }];
  const found = (text: string) => checkPictures(new Map([[0, text]]), entries, []).map((p) => p.text);
  expect(found('[PERSON 4821) a (CUSTOMER ID_7310], [PERSON4821')).toEqual([]);
  expect(found('číslo 4821')).toEqual(['4821']);
  expect(found('Ing. Petr Beran')).toEqual(['Ing. Petr Beran']);
});

describe('pictures that are not read', () => {
  const problem = (data: Uint8Array, language: 'cs' | null) => openPdf(file(data), reading(language), nodeHost).then(() => 'opened', (e: OpenError) => e.problem);

  test('a page without text next to pages with text stays listed', async () => {
    const asked: unknown[] = [];
    const source = await openPdf(file(await buildPdf({ scan: true })), { ...reading(null), ask: async (...question) => (asked.push(question), null) }, nodeHost);
    expect(asked).toEqual([[[3], true]]);
    expect(source.unreadable).toMatchObject([{ kind: 'scanned-page', page: 3 }]);
    expect(source.scanned).toEqual([]);
  });

  test('a page on which nothing can be read stays listed too', { timeout: 30_000 }, async () => {
    const source = await openPdf(file(await buildPdf({ scan: true })), reading('cs'), nodeHost);
    expect(source.unreadable).toMatchObject([{ kind: 'scanned-page', page: 3 }]);
  });

  test('only a PDF without any other text cannot be opened', async () => {
    expect(await problem(await scanPdf({ picture: scan('en', 'clean') }), null)).toBe('pdf-scan');
  });

  test('a PDF with text asks nothing and starts no reader', async () => {
    const never = () => Promise.reject(new Error('Not needed'));
    const source = await openPdf(file(await buildPdf()), { ...reading(null), ask: never }, { ...nodeHost, startReaders: never });
    expect(source.scanned).toEqual([]);
  });

  test('a reader that breaks is reported, not taken for an empty page', async () => {
    const startReaders = async () => {
      const readers = await nodeHost.startReaders('en', 1);
      return Object.assign(readers, { page: () => Promise.reject(new Error('out of memory')) });
    };
    await expect(openPdf(file(await scanPdf({ picture: scan('en', 'clean') })), reading('en'), { ...nodeHost, startReaders })).rejects.toThrow('out of memory');
  });
});

describe('a picture too coarse to read', { timeout: 30_000 }, () => {
  /** The same scan with fewer dots, as from an old fax. */
  const coarse = async (share: number) => {
    const image = await loadImage(Buffer.from(scan('cs', 'clean')));
    const small = createCanvas(image.width * share, image.height * share);
    small.getContext('2d').drawImage(image, 0, 0, small.width, small.height);
    const same = createCanvas(image.width, image.height);
    same.getContext('2d').drawImage(small, 0, 0, same.width, same.height);
    return scanPdf({ picture: await same.encode('jpeg', 80) });
  };

  test('a page that was hard to read is named', async () => {
    const source = await openPdf(file(await coarse(0.28)), reading('cs'), nodeHost);
    expect(source.doubts).toEqual([{ page: 0, kind: 'hard-to-read' }]);
    expect(source.unreadable).toEqual([]);
  });

  test('a page that gave no sensible text counts as not read', async () => {
    const source = await openPdf(file(await coarse(0.24)), reading('cs'), nodeHost).catch((e: OpenError) => e.problem);
    if (source !== 'pdf-scan') expect(source).toMatchObject({ doubts: [], unreadable: [{ kind: 'scanned-page', page: 0 }] });
  });
});

test('slips of the reader are corrected at the same length', () => {
  for (const [read, right] of [
    ['r, č. 805305/1236, parc, č. 12', 'r. č. 805305/1236, parc. č. 12'],
    ['podle $ 2079 a násl. zákona', 'podle § 2079 a násl. zákona'],
    ['jan.novak©example,cz, tel, 1', 'jan.novak@example.cz, tel. 1'],
    // Nothing to correct here.
    ['Karel, Petr a Ing. Novák, $ 2079, © 2025 Alfa, a.s.', 'Karel, Petr a Ing. Novák, $ 2079, © 2025 Alfa, a.s.'],
  ] as const) {
    expect(repair(read)).toBe(right);
    expect(repair(read)).toHaveLength(read.length);
  }
});

test('a hidden name with a misread letter is suggested, an ordinary word is not', async () => {
  const text = 'Kupující: Ing. David Urban, Brno.\nPeníze převzal Urbam osobně. Výbor to schválil a Dubaj také.';
  const { review } = await analyse(text, { model: async () => [], hardBreaks: true });
  const similar = suggest(review, { scanned: true }).filter((s) => s.reason === 'similar').map((s) => s.text);
  expect(similar).toEqual(['Urbam']);
  expect(suggest(review).some((s) => s.reason === 'similar')).toBe(false);
});

test('an empty page needs no angle and stays white', () => {
  const [page] = prepare({ width: 60, height: 80, data: new Uint8ClampedArray(60 * 80 * 4).fill(250) }, 'page');
  expect(page).toMatchObject({ turned: 0, leaned: 0 });
  expect(page!.file.subarray(-60 * 80).every((v) => v > 200)).toBe(true);
});
