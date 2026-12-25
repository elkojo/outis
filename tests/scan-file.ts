import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { degrees, PDFDocument } from '@cantoo/pdf-lib';
import type { Language } from '../src/i18n';
import { loadFixtures } from './fixtures';

export const SCANS = join(import.meta.dirname, 'fixtures/scans/');
export const LOOKS = ['clean', 'skewed', 'pale', 'photo'] as const;
export const scan = (language: Language, look: (typeof LOOKS)[number]) => new Uint8Array(readFileSync(`${SCANS}${language}-${look}.jpg`));

const heldout = loadFixtures('heldout');
/** What is printed on the scans of a language, and the values in it that have to be hidden. */
export const printed = (language: Language) => {
  const texts = [1, 2].map((n) => heldout.find((f) => f.name === `${language}-${n}`)!);
  return { text: texts.map((t) => t.text.trim()).join('\n\n'), values: [...new Set(texts.flatMap((t) => t.expected.map((e) => t.text.slice(e.start, e.end))))] };
};

/** Pictures as pages of a PDF, the way a scanner stores them. `lying` turns a page by that much. */
export async function scanPdf(...pages: { picture: Uint8Array; lying?: number }[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const { picture, lying = 0 } of pages) {
    const image = await doc.embedJpg(picture);
    const [width, height] = [image.width * 0.36, image.height * 0.36];
    const page = doc.addPage([width, height]);
    page.drawImage(image, { x: 0, y: 0, width, height });
    page.setRotation(degrees(lying));
  }
  return doc.save();
}
