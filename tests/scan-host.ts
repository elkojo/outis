import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CanvasFactory } from '@doccloak/core/pdf';
import { createCanvas } from '@napi-rs/canvas';
import type { PdfHost } from '../src/formats/pdf';
import { tagFont } from '../src/formats/pdf-assets';
import type { Reading, SourceDocument } from '../src/formats/source';
import type { Language } from '../src/i18n';
import { startLetters } from '../src/ocr/letters';
import { prepare } from '../src/ocr/prepare';
import { Readers } from '../src/ocr/readers';
import { FONTS } from './pdf-file';

const canvasFactory: CanvasFactory = {
  create(width, height) {
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d') as unknown as OffscreenCanvasRenderingContext2D;
    return { canvas, context, toPng: async () => new Uint8Array(await canvas.encode('png')), getImageData: () => context.getImageData(0, 0, width, height).data };
  },
};

/** What the browser gets from the site, read from the packages instead. */
export const nodeHost: PdfHost = {
  assets: { standardFontDataUrl: FONTS, loadFont: async (name) => new Uint8Array(readFileSync(FONTS + tagFont(name))) },
  canvasFactory,
  startReaders: (language, pages) =>
    Readers.start(Math.min(3, pages), async () => {
      const letters = await startLetters(language, { langPath: join(import.meta.dirname, '../public/assets/ocr/lang') });
      return { letters, prepare: async (picture, way) => prepare(picture, way), stop: () => letters.terminate() };
    }),
};

/** Steps from one text to the other, and how many of the letters with accents came out right. */
export function compare(truth: string, read: string) {
  const [a, b] = [truth, read].map((s) => [...s.normalize('NFC').replace(/\s+/g, ' ').trim()]) as [string[], string[]];
  const rows: Uint16Array[] = [Uint16Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const [above, row] = [rows[i - 1]!, new Uint16Array(b.length + 1)];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(above[j]! + 1, row[j - 1]! + 1, above[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    rows.push(row);
  }
  const accented = (c: string) => c.normalize('NFD').length > 1;
  let [i, j, right] = [a.length, b.length, 0];
  while (i && j) {
    const same = a[i - 1] === b[j - 1];
    if (rows[i]![j] === rows[i - 1]![j - 1]! + (same ? 0 : 1)) {
      if (same && accented(a[i - 1]!)) right++;
      i--;
      j--;
    } else if (rows[i]![j] === rows[i - 1]![j]! + 1) i--;
    else j--;
  }
  return { wrong: rows[a.length]![b.length]!, characters: a.length, accentsRight: right, accents: a.filter(accented).length };
}

/** Somebody who answers the question about the language, or with null does not want pictures to be read. */
export const reading = (language: Language | null): Reading => ({ ask: async () => language, onProgress: () => {}, signal: new AbortController().signal });
/** The text of a page as the review shows it, each run of spaces and breaks as one space. */
export const pageText = (source: SourceDocument, page: number) =>
  source.blocks.filter((b) => b.page === page).map((b) => source.text.slice(b.start, b.end)).join('\n').replace(/\s+/g, ' ');
