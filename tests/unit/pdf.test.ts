import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, PDFString, StandardFonts } from '@cantoo/pdf-lib';
import type { PdfAssetPaths, VerifyFinding } from '@doccloak/core/pdf';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { anonymize } from '../../src/anonymize';
import type { Cut } from '../../src/core/review';
import { checkPdf } from '../../src/formats/pdf-check';
import { openPdf, provesNothing } from '../../src/formats/pdf';
import { LeakError, type OpenError, type Reading, type SourceDocument } from '../../src/formats/source';
import type { DetectWithModel } from '../../src/detect/model';
import { loadModelFromDisk } from '../fixtures';
import { tagFont } from '../../src/formats/pdf-assets';
import { buildPdf, FONTS, HIDDEN_IN_PDF, samplePdf } from '../pdf-file';

/** What the browser gets from the site, read from the package instead. */
const nodeAssets: PdfAssetPaths = {
  standardFontDataUrl: FONTS,
  loadFont: async (name) => new Uint8Array(readFileSync(FONTS + tagFont(name))),
};

const nodeHost = { assets: nodeAssets, startReaders: () => Promise.reject(new Error('Nothing to read here')) };
/** Somebody who does not want pictures to be read. */
const unread: Reading = { ask: async () => null, onProgress: () => {}, signal: new AbortController().signal };

const dir = mkdtempSync(join(tmpdir(), 'outis-pdf-'));
afterAll(() => rmSync(dir, { recursive: true }));

/** Everything two programs that share no code with ours can get out of a PDF. */
function whatOthersRead(data: Uint8Array, only?: ['pdftotext']): string {
  const [file, open] = [join(dir, 'a.pdf'), join(dir, 'open.pdf')];
  writeFileSync(file, data);
  const run = (command: string, ...args: string[]) => execFileSync(command, args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  if (only) return run('pdftotext', file, '-');
  run('mutool', 'clean', '-d', '-a', file, open);
  const raw = readFileSync(open);
  // PDF strings can be UTF-16, starting at an even or an odd byte.
  const wide = [0, 1].map((from) => new TextDecoder('utf-16be').decode(raw.subarray(from)));
  return [run('pdftotext', '-layout', file, '-'), run('pdftotext', '-raw', file, '-'), run('mutool', 'draw', '-F', 'text', file), run('pdfinfo', file), raw.toString('latin1'), raw.toString('utf8'), ...wide].join('\n');
}
const flat = (text: string) => text.replace(/\s+/g, ' ');
const pdfFile = (data: Uint8Array) => new File([data as BlobPart], 'x.pdf');
const bytesOf = async (data: Blob) => new Uint8Array(await data.arrayBuffer());

let model: DetectWithModel;
beforeAll(async () => {
  model = await loadModelFromDisk();
});
const run = async (data: Uint8Array) => {
  const source = await openPdf(pdfFile(data), unread, nodeHost);
  return { source, result: await anonymize(source.text, { model, hardBreaks: true }) };
};
const paragraph = (source: SourceDocument, text: string) => {
  const block = source.blocks.find((b) => source.text.slice(b.start, b.end).includes(text))!;
  return { ...block, text: source.text.slice(block.start, block.end).replace(/[\u00AD\u200B]/g, '') };
};

test('a hidden short number is not mistaken for a count in the tables of a font', async () => {
  const { source, result } = await run(samplePdf('contract-chrome'));
  // Fonts of the finished file say "29 beginbfchar" and "12 dict begin". That tells nothing about the parcel 29.
  const entries = [...result.entries, ...['12', '29', '60'].map((value, i) => ({ number: 9942 + i, category: 'PARCEL' as const, value, forms: [] }))];
  const { data } = await source.write({ ...result, entries });
  const after = await bytesOf(data);
  expect(whatOthersRead(after)).toContain('29 beginbfchar');
  for (const value of ['Jiřina Dvořáková', '805305/9410']) expect(flat(whatOthersRead(after))).not.toContain(value);
});

test('only finds of short numbers outside the text are excused', () => {
  const find = (pass: VerifyFinding['pass'], needle: string) => provesNothing({ pass, needle });
  expect(find('stream-bytes', '29')).toBe(true);
  expect(find('string-bytes', '817/3')).toBe(false);
  expect(find('stream-bytes', 'Novák')).toBe(false);
  expect(find('own-extractor', '29')).toBe(false);
  expect(find('oracle', '29')).toBe(false);
  expect(find('region-text', '29')).toBe(false);
  // Not a find, but a part that could not be checked.
  expect(find('stream-bytes', '')).toBe(false);
});

describe.each([
  ['contract-chrome', ['Jiřina Dvořáková', 'Dvořákovou', '805305/9410', 'Lipová 482/7', '679 61 Horní Lhotka', '777 000 142', 'jirina.dvorakova@example.cz', 'Alfa Stavby', '99042380', 'Šťastným', '19-2000145399/0800', 'Říhová', 'Králová']],
  ['contract-libreoffice', ['Jiřina Dvořáková', 'Dvořákovou', '805305/9410', 'Lipová 482/7', '679 61 Horní Lhotka', '777 000 142', 'jirina.dvorakova@example.cz', 'Alfa Stavby', '99042380', 'Šťastným', '19-2000145399/0800', 'Říhová', 'Králová', 'Ivan Hruška']],
  ['letter-chrome', ['Karel Svoboda', 'Nádražní 15', 'České Budějovice', 'Alfa Stavby', 'Šťastn', '482/7', 'Hájková', '2000145399', 'dová, která', 'info@alfa-stavby.example']],
])('%s', (name, values) => {
  let source: SourceDocument;
  let result: Awaited<ReturnType<typeof anonymize>>;
  beforeAll(async () => ({ source, result } = await run(samplePdf(name))));

  test('other programs find the values before, and none of them after', async () => {
    const [before, after] = [flat(whatOthersRead(samplePdf(name))), flat(whatOthersRead(await bytesOf((await source.write(result)).data)))];
    for (const value of values) expect(after, value).not.toContain(value);
    expect(values.filter((v) => before.includes(v)).length).toBeGreaterThanOrEqual(values.length - 3);
    for (const { replacement } of result.replacements) expect(after).toContain(replacement);
  });
  test('the Markdown has none of them either', async () => {
    const markdown = await (await source.writeMarkdown(result)).data.text();
    for (const value of values) expect(markdown, value).not.toContain(value);
    expect(markdown).not.toMatch(/[\u00AD\u200B]/);
  });
});

describe('paragraphs from positions', () => {
  test.each(['contract-chrome', 'contract-libreoffice'])('%s: seller and buyer stay apart, headings and the table are kept', async (name) => {
    const { source, result } = await run(samplePdf(name));
    expect(paragraph(source, 'Prodávající:').text).toMatch(/^Prodávající: .*example\.cz$/);
    expect(paragraph(source, 'Kupující:').text).toMatch(/^Kupující: .*Petrem Šťastným$/);
    expect(paragraph(source, 'KUPNÍ')).toMatchObject({ kind: 'heading', level: 1 });
    expect(paragraph(source, 'Předmět smlouvy')).toMatchObject({ kind: 'heading', level: 2 });
    const markdown = await (await source.writeMarkdown(result)).data.text();
    expect(markdown).toContain('| Splátka | Datum | Částka |\n| --- | --- | --- |\n| První | 15. 1. 2026 | 500 000 Kč |\n| Druhá | 15. 2. 2026 | 750 000 Kč |');
    expect(markdown).toMatch(/\n\nProdávající: \[PERSON_\d+\], .*\n\nKupující: \[COMPANY_\d+\], .*\n\n## 1\. Předmět smlouvy\n\n/);
  });
  test('an address keeps its lines, narrow columns are joined, broken words and numbers are whole', async () => {
    const { source, result } = await run(samplePdf('letter-chrome'));
    expect(paragraph(source, 'Nádražní').text).toBe('Nádražní 15');
    expect(paragraph(source, 'Byt předám').text).toMatch(/^Byt předám uklizený .* slečna Svobodová, která má plnou moc k podpisu protokolu\.$/);
    expect(paragraph(source, 'Stav měřidel').text).toMatch(/hned po předání bytu a převzetí klíčů\.$/);
    expect(result.entries.map((e) => e.value)).toEqual(expect.arrayContaining(['Svobodová', '19-2000145399/0800', 'Petr Šťastný']));
  });
});

describe('a PDF with values in every corner', () => {
  let source: SourceDocument;
  let result: Awaited<ReturnType<typeof anonymize>>;
  let finished: Uint8Array;
  beforeAll(async () => {
    ({ source, result } = await run(await buildPdf()));
    finished = await bytesOf((await source.write(result)).data);
  });

  test('other programs find none of them', () => {
    const after = flat(whatOthersRead(finished));
    for (const [place, values] of Object.entries(HIDDEN_IN_PDF)) for (const value of values) expect(after, `${place}: ${value}`).not.toContain(value);
  });
  test('says what will be missing', () => {
    expect(source.dropped).toEqual(['annotations', 'form-fields', 'attachments']);
    expect(source.unreadable).toEqual([]);
  });
  test('a page stored on its side is read, and upright', () => {
    expect(paragraph(source, 'Marek Blažek')).toMatchObject({ page: 1, text: 'Svědek: Marek Blažek byl přítomen podpisu.' });
    expect(source.pages!.shapes[1]).toBeCloseTo(595 / 842, 2);
  });
  test('a scanned page needs an extra decision, or can be left out', async () => {
    const { source: scan, result: found } = await run(await buildPdf({ scan: true }));
    expect(scan.unreadable).toEqual([{ part: 'page 4', kind: 'scanned-page', page: 3 }]);
    await expect(scan.write(found)).rejects.toThrow();
    await expect(scan.write(found, { includeUnreadable: true })).resolves.toMatchObject({ name: 'outis-document.pdf' });
    found.review.setCut(scan.pages!.cut([3], []));
    const without = await bytesOf((await scan.write(found.review.outcome())).data);
    expect((await PDFDocument.load(without)).getPageCount()).toBe(3);
  });
  test('a removed page takes its values out of the file and the key', async () => {
    result.review.setCut(source.pages!.cut([1], []));
    const outcome = result.review.outcome();
    expect(outcome.entries.map((e) => e.value)).not.toContain('Marek Blažek');
    expect(outcome.leaks).toEqual([]);
    expect(await (await source.writeMarkdown(outcome)).data.text()).not.toContain('Svědek');
    expect(flat(whatOthersRead(await bytesOf((await source.write(outcome)).data)))).not.toContain('byl přítomen');
    result.review.undo();
    expect(result.review.cut.pages).toEqual([]);
    expect(result.review.outcome().entries.map((e) => e.value)).toContain('Marek Blažek');
  });

  describe('the last check catches a value that comes back', () => {
    const tamper = async (change: (doc: PDFDocument) => Promise<unknown> | unknown) => {
      const doc = await PDFDocument.load(finished);
      await change(doc);
      return (await checkPdf(await doc.save(), result.entries, result.visible, nodeAssets)).map((p) => p.where);
    };
    test('and accepts the untouched file', async () => expect(await checkPdf(finished, result.entries, result.visible, nodeAssets)).toEqual([]));
    test.each<[string, string, (doc: PDFDocument) => Promise<unknown> | unknown]>([
      ['on a page', '3', async (doc) => doc.getPage(2).drawText('Ucet 19-2000145399/0800', { x: 50, y: 50, font: await doc.embedFont(StandardFonts.Helvetica) })],
      ['invisible on a page', '1', async (doc) => doc.getPage(0).drawText('805305/9410', { x: 50, y: 50, opacity: 0, font: await doc.embedFont(StandardFonts.Helvetica) })],
      ['in the title', 'properties', (doc) => doc.setTitle('Marek Blažek')],
      ['in a note', '1', (doc) => doc.getPage(0).node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [1, 1, 9, 9], Contents: PDFString.of('rc 805305/9410') })))],
      ['in an attachment', 'attachments', (doc) => doc.attach(new TextEncoder().encode('Marek Blažek'), 'a.txt', {})],
      ['in a form field', 'form', (doc) => { const f = doc.getForm().createTextField('f'); f.addToPage(doc.getPage(0)); f.setText('805305/9410'); }],
    ])('%s', async (_, where, change) => expect(await tamper(change)).toContain(where));
  });
});

test('what the user leaves visible stays visible, the rest does not', async () => {
  const { source, result } = await run(samplePdf('contract-chrome'));
  const { review } = result;
  const witness = review.places.find((p) => review.textOf(p) === 'Lucie Říhová')!;
  review.setPlace(witness.id, false);
  const seller = review.places.filter((p) => review.textOf(p) === 'Jiřina Dvořáková');
  review.setPlace(seller[0]!.id, false);
  const outcome = review.outcome();
  const text = flat(whatOthersRead(await bytesOf((await source.write(outcome)).data), ['pdftotext']));
  expect(text).toContain('Svědek: Lucie Říhová');
  expect(text.match(/Jiřina Dvořáková/g)).toHaveLength(1);
  expect(text.match(/Dvořák/g)).toHaveLength(1);
  // A copy that nobody decided about is not covered by the one the user left visible.
  const forgotten = { ...outcome, replacements: outcome.replacements.filter((r) => r.start !== seller[1]!.start) };
  await expect(source.write(forgotten)).rejects.toThrow(LeakError);
});

test('a hidden word that is also part of our tags does not block the PDF', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage().drawText('ID: 48211, Customer ID: 99812, Case ID: 77123', { x: 50, y: 700, size: 12, font });
  const { source, result } = await run(await doc.save());
  result.review.hideWord('ID', 'CUSTOM');
  result.review.hideWord('Customer', 'CUSTOM');
  const outcome = result.review.outcome();
  expect(outcome.session.anonymized).toMatch(/_ID_\d+\]/);
  const text = whatOthersRead(await bytesOf((await source.write(outcome)).data), ['pdftotext']);
  expect(text.replace(/\[[A-Z_]+_\d+\]/g, '')).not.toMatch(/ID|Customer/);
  expect(await (await source.writeMarkdown(outcome)).data.text()).toContain(outcome.session.tags[0] ? '[CUSTOM_' : '');
});

test('half a name under an area does not leave the other half readable', async () => {
  const { source, result } = await run(samplePdf('contract-chrome'));
  const at = source.text.indexOf('Jiřina Dvořáková');
  // The first name is covered. What is left of the place must still get the tag.
  const cut: Cut = { pages: [], areas: [], gone: [{ start: at, end: at + 7 }] };
  result.review.setCut(cut);
  const outcome = result.review.outcome();
  expect(outcome.replacements.some((r) => r.start === at)).toBe(true);
  expect(outcome.session.anonymized).not.toContain('Dvořáková');
});

test('files that cannot be opened say why', async () => {
  const problem = (data: Uint8Array) => openPdf(pdfFile(data), unread, nodeHost).then(() => 'opened', (e: OpenError) => e.problem);
  expect(await problem(new TextEncoder().encode('not a pdf'))).toBe('pdf-damaged');
  const blank = await PDFDocument.create();
  blank.addPage();
  expect(await problem(await blank.save())).toBe('empty');
  const locked = await PDFDocument.create();
  locked.addPage();
  locked.encrypt({ userPassword: 'x', ownerPassword: 'y' });
  expect(await problem(await locked.save())).toBe('pdf-locked');
});
