import { readFileSync } from 'node:fs';
import fontkit from '@cantoo/fontkit';
import { degrees, PDFDocument, PDFString, rgb, type PDFFont, type PDFPage } from '@cantoo/pdf-lib';
import { describe, expect, test } from 'vitest';
import { inspectPdf } from '../../src/formats/pdf-covered';
import { buildPdf, FONTS, HIDDEN_IN_PDF, samplePdf } from '../pdf-file';
import { nodeHost } from '../scan-host';

const inspect = (bytes: Uint8Array) => inspectPdf(new File([bytes as BlobPart], 'redacted.pdf'), {}, nodeHost);
/** One page with a line of text, and whatever covers it. */
async function page(cover: (page: PDFPage, font: PDFFont, box: { x: number; y: number; width: number; height: number }, doc: PDFDocument) => void | Promise<void>, turn = 0) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(readFileSync(`${FONTS}LiberationSans-Regular.ttf`), { subset: true });
  const sheet = doc.addPage([595, 842]);
  sheet.drawText('Svědek Jiřina Dvořáková podepsala.', { x: 60, y: 700, size: 11, font });
  const x = 60 + font.widthOfTextAtSize('Svědek ', 11);
  await cover(sheet, font, { x: x - 1, y: 697, width: font.widthOfTextAtSize('Jiřina Dvořáková', 11) + 2, height: 12 }, doc);
  sheet.setRotation(degrees(turn));
  return doc.save();
}
const NAME = [{ page: 0, text: 'Jiřina Dvořáková', look: 'covered' }];

describe('text below something', () => {
  test.each([0, 90, 180, 270])('a black box, page turned by %i', async (turn) => {
    expect((await inspect(await page((p, _, box) => p.drawRectangle({ ...box, color: rgb(0, 0, 0) }), turn))).hidden).toEqual(NAME);
  });
  test('a black note, which anybody can delete', async () => {
    const bytes = await page((p, _, { x, y, width, height }, doc) => {
      const look = doc.context.register(doc.context.stream(`0 g 0 0 ${width} ${height} re f`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, width, height] }));
      p.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Square', F: 4, Rect: [x, y, x + width, y + height], IC: [0, 0, 0], AP: { N: look }, T: PDFString.of('Karel Svoboda') })));
    });
    const { hidden, beside } = await inspect(bytes);
    expect(hidden).toEqual(NAME);
    expect(beside).toContainEqual({ where: 'notes', text: 'Karel Svoboda' });
  });
  test('a white box, and white letters', async () => {
    expect((await inspect(await page((p, _, box) => p.drawRectangle({ ...box, color: rgb(1, 1, 1) })))).hidden).toEqual([{ ...NAME[0], look: 'invisible' }]);
    const white = await inspect(await page((p, font) => p.drawText('Marek Blažek', { x: 60, y: 600, size: 11, font, color: rgb(1, 1, 1) })));
    expect(white.hidden).toEqual([{ page: 0, text: 'Marek Blažek', look: 'invisible' }]);
  });
});

describe('nothing to report', () => {
  test('visible text on white, on black and in pale gray', async () => {
    const { hidden } = await inspect(await page((p, font) => {
      p.drawRectangle({ x: 50, y: 580, width: 300, height: 40, color: rgb(0, 0, 0) });
      p.drawText('Bílý text na černé', { x: 60, y: 595, size: 9, font, color: rgb(1, 1, 1) });
      p.drawText('Bledý drobný text ilIl1', { x: 60, y: 500, size: 6, font, color: rgb(0.7, 0.7, 0.7) });
      p.drawRectangle({ x: 60, y: 400, width: 100, height: 20, color: rgb(0, 0, 0) });
    }));
    expect(hidden).toEqual([]);
  });
  test.each(['contract-chrome', 'contract-libreoffice', 'letter-chrome'])('%s', async (name) => {
    expect(await inspect(samplePdf(name))).toMatchObject({ hidden: [], pictures: [], older: [] });
  });
});

test('what stands next to the pages is listed', async () => {
  const { beside, hidden } = await inspect(await buildPdf());
  expect(hidden).toEqual([]);
  const text = beside.map((b) => b.text).join('\n');
  for (const value of [...HIDDEN_IN_PDF.note, ...HIDDEN_IN_PDF.properties]) expect(text).toContain(value);
  expect(beside.map((b) => b.where)).toContain('attachments');
});

test('an earlier version in the file gives away what the last one left out', async () => {
  const first = await page(() => {});
  const doc = await PDFDocument.load(first, { forIncrementalUpdate: true } as never);
  expect((await inspect(first)).older).toEqual([]);
  // The way programs append a change: the same page object once more, now without its text.
  const text = Buffer.from(first).toString('latin1');
  expect(doc.getPageCount()).toBe(1);
  const before = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)![1]);
  const pageRef = doc.getPage(0).ref;
  const catalog = doc.context.trailerInfo.Root!.toString();
  const tree = doc.catalog.get((await import('@cantoo/pdf-lib')).PDFName.of('Pages'))!.toString();
  const at = first.length + 1;
  const object = `${pageRef.objectNumber} 0 obj\n<</Type/Page/Parent ${tree}/MediaBox[0 0 595 842]/Resources<<>>>>\nendobj\n`;
  const update = `\n${object}xref\n${pageRef.objectNumber} 1\n${String(at).padStart(10, '0')} 00000 n \ntrailer\n<</Size ${doc.context.largestObjectNumber + 1}/Root ${catalog}/Prev ${before}>>\nstartxref\n${at + object.length}\n%%EOF\n`;
  const { older, hidden } = await inspect(Buffer.concat([first, Buffer.from(update, 'latin1')]));
  expect(hidden).toEqual([]);
  expect(older).toEqual(['Svědek Jiřina Dvořáková podepsala.']);
});

test('a file that is no PDF is refused', async () => {
  await expect(inspect(new TextEncoder().encode('nic'))).rejects.toMatchObject({ problem: 'pdf-damaged' });
});
