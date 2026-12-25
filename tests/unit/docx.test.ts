// @vitest-environment jsdom
import JSZip from 'jszip';
import { beforeAll, describe, expect, test } from 'vitest';
import { anonymize } from '../../src/anonymize';
import { excuseVisible, findLeaks } from '../../src/core/document';
import { checkDocx } from '../../src/formats/docx-check';
import { openDocx } from '../../src/formats/docx';
import { cleanTags } from '../../src/formats/markdown';
import { decodeText, openFiles } from '../../src/formats/open';
import { LeakError, OpenError, type SourceDocument } from '../../src/formats/source';
import { buildDocx, HIDDEN_IN_DOCX, HIDDEN_IN_PROPERTIES } from '../docx-file';
import { loadModelFromDisk } from '../fixtures';

const VALUES = [...Object.values(HIDDEN_IN_DOCX).flat(), ...HIDDEN_IN_PROPERTIES];
const asFile = (data: Uint8Array | string, name = 'x.docx') => new File([data as BlobPart], name);
const parts = async (data: Blob) => {
  const zip = await JSZip.loadAsync(await data.arrayBuffer());
  const names = Object.keys(zip.files).filter((n) => /\.(xml|rels)$/.test(n));
  return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await zip.file(n)!.async('string')] as const)));
};

let source: SourceDocument;
let result: Awaited<ReturnType<typeof anonymize>>;
let xml: Record<string, string>;
let finished: Blob;
beforeAll(async () => {
  source = await openDocx(asFile(await buildDocx()));
  result = await anonymize(source.text, { model: await loadModelFromDisk() });
  finished = (await source.write(result)).data;
  xml = await parts(finished);
}, 30_000);

describe('reading', () => {
  test('knows headings, table rows and the parts of the file', () => {
    const at = (text: string) => source.blocks.find((b) => source.text.slice(b.start, b.end).includes(text));
    expect(at('KUPNÍ')).toMatchObject({ kind: 'heading', part: 'body' });
    expect(at('Petr Šťastný')!.row).toBe(at('Jednatel')!.row);
    expect(at('Telefon')!.row).not.toBe(at('Jednatel')!.row);
    expect(at('Alfa Stavby')!.part).toBe('header');
    expect(at('Tereza')!.part).toBe('footnotes');
    expect(at('Marek Blažek')!.kind).toBe('attribute');
    expect(source.pictures).toBe(1);
  });
  test('leaves tracked deletions out', () => {
    expect(source.deletions).toBe(1);
    expect(source.text).not.toContain('Zdeněk');
    expect(source.text).toContain('Lucie Říhová');
  });
});

describe('the anonymized Word file', () => {
  test('contains no hidden value in any part, not even across formatting', () => {
    for (const [name, content] of Object.entries(xml)) {
      const text = content.replace(/<[^>]+>/g, '');
      for (const value of VALUES) expect(content.includes(value) || text.includes(value), `${value} in ${name}`).toBe(false);
    }
  });
  test('keeps its formatting', () => {
    const doc = xml['word/document.xml']!;
    expect(doc).toContain('<w:pStyle w:val="Heading1"/>');
    expect(doc).toMatch(/<w:b\/>[^]*?\[PERSON_\d+\]/);
    expect(doc.match(/<w:tc>/g)).toHaveLength(4);
    expect(doc).toContain('w:footnoteReference');
    expect(xml['word/header1.xml']).toMatch(/\[COMPANY_\d+\], IČO \[COMPANY_ID_\d+\]/);
  });
  test('one person has one tag in all parts', () => {
    const tag = result.entries.find((e) => e.value === 'Jiřina Dvořáková')!.number;
    expect(xml['word/document.xml']!.match(new RegExp(`PERSON_${tag}`, 'g'))!.length).toBeGreaterThanOrEqual(2);
  });
  test('is written again from the original each time', async () => {
    expect((await parts((await source.write(result)).data))['word/document.xml']).toBe(xml['word/document.xml']);
  });
});

describe('the last check catches a value that comes back', () => {
  const tamper = async (name: string, change: (content: string) => string) => {
    const zip = await JSZip.loadAsync(await finished.arrayBuffer());
    const before = await zip.file(name)!.async('string');
    expect(change(before)).not.toBe(before);
    zip.file(name, change(before));
    return checkDocx(await zip.generateAsync({ type: 'arraybuffer' }), result.entries, result.visible);
  };
  test('and accepts the untouched file', async () => {
    expect(await checkDocx(await finished.arrayBuffer(), result.entries, result.visible)).toEqual([]);
  });
  test.each<[string, string, (c: string) => string]>([
    ['footer', 'word/footer1.xml', (c) => c.replace('</w:ftr>', '<w:p><w:r><w:t>Petr Šťastný</w:t></w:r></w:p></w:ftr>')],
    ['split over runs', 'word/document.xml', (c) => c.replace('</w:body>', '<w:p><w:r><w:t>Jiřina Dvo</w:t></w:r><w:r><w:t>řáková</w:t></w:r></w:p></w:body>')],
    ['as a character code', 'word/document.xml', (c) => c.replace('</w:body>', '<w:p><w:r><w:t>Ji&#345;ina Dvo&#x159;áková</w:t></w:r></w:p></w:body>')],
    ['link target', 'word/_rels/document.xml.rels', (c) => c.replace('</Relationships>', '<Relationship Id="z" Type="t" Target="mailto:jirina.dvorakova%40example.cz"/></Relationships>')],
    ['picture description', 'word/document.xml', (c) => c.replace('<wp:docPr id="8"', '<wp:docPr id="8" descr="Marek Blažek"')],
    ['comment author in a newer attribute', 'word/comments.xml', (c) => c.replace('<w:comment ', '<w:comment w15:author="Karel Svoboda" ')],
    ['file title', 'docProps/core.xml', (c) => c.replace(/<dc:title\/>|<dc:title><\/dc:title>/, '<dc:title>Petr Šťastný</dc:title>')],
    ['tracked deletion', 'word/document.xml', (c) => c.replace('</w:body>', '<w:p><w:del w:id="9"><w:r><w:delText>x</w:delText></w:r></w:del></w:p></w:body>')],
  ])('%s', async (_, name, change) => expect((await tamper(name, change)).map((p) => p.where)).toContain(name));
});

test('an embedded sheet needs an extra decision', async () => {
  const doc = await openDocx(asFile(await buildDocx({ embedded: true })));
  const outcome = result.review.outcome();
  expect(doc.unreadable).toEqual([{ part: 'word/embeddings/sheet1.xlsx', kind: 'embedded-object' }]);
  await expect(doc.write(outcome)).rejects.toThrow();
  await expect(doc.write(outcome, { includeUnreadable: true })).resolves.toMatchObject({ name: 'outis-document.docx' });
});

test('a full name left visible also excuses the surname inside it, but no further copy', () => {
  const entries = [{ number: 1234, category: 'PERSON' as const, value: 'Jiřina Dvořáková', forms: ['Dvořáková'] }];
  const left = (text: string) => excuseVisible(['Jiřina Dvořáková'])(findLeaks(text, entries)).map((l) => l.text);
  expect(left('Prodává Jiřina Dvořáková.')).toEqual([]);
  expect(left('Prodává Jiřina Dvořáková. Podepsána Dvořáková.')).toEqual(['Dvořáková']);
});

test('a hidden word that is also part of our tags does not block the Word file', async () => {
  const { review } = await anonymize(source.text, { model: await loadModelFromDisk(), hardBreaks: true });
  const own = review.outcome().session.anonymized;
  const label = /\[([A-Z]+)_ID_\d+\]/.exec(own)![1]!;
  expect(label).toBeTruthy();
  const at = source.text.search(/\p{L}{5,}/u);
  review.hide(at, at + /^\p{L}+/u.exec(source.text.slice(at))![0].length, 'CUSTOM');
  const outcome = review.outcome();
  // As if that word were "ID", which stands in the tags of this very file.
  const entries = [...outcome.entries, { number: 1, category: 'CUSTOM' as const, value: 'ID', forms: [] }];
  await expect(source.write({ ...outcome, entries }, { includeUnreadable: true })).resolves.toMatchObject({ name: 'outis-document.docx' });
});

test('a value left visible once is excused once', async () => {
  const text = 'Jednal Petr Novák. Podepsal Petr Novák.';
  const { review } = await anonymize(text, { model: async () => [] });
  review.setPlace(review.places[0]!.id, false);
  expect(review.outcome().leaks).toEqual([]);
  await expect(source.write({ ...result, leaks: [{ entry: 0, start: 0, end: 1, text: 'x' }] })).rejects.toThrow(LeakError);
});

test('files that cannot be opened say why', async () => {
  const problem = (file: File) => openFiles([file], { ask: async () => null, onProgress: () => {}, signal: new AbortController().signal }).then(() => 'opened', (e: OpenError) => e.problem);
  expect(await problem(asFile('x', 'a.doc'))).toBe('old-word');
  expect(await problem(asFile('x', 'a.exe'))).toBe('unknown-type');
  expect(await problem(asFile('not a zip'))).toBe('damaged');
  expect(await problem(asFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])))).toBe('encrypted');
  expect(await problem(asFile('  \n', 'a.txt'))).toBe('empty');
});

test('text files in older encodings are read correctly', () => {
  expect(decodeText(new TextEncoder().encode('Příliš'))).toBe('Příliš');
  expect(decodeText(new Uint8Array([0xd8, 0xed, 0x68, 0x61]))).toBe('Říha');
  expect(decodeText(new Uint8Array([0xff, 0xfe, 0x58, 0x01]))).toBe('Ř');
});

test('tags survive the Markdown converter', () => {
  expect(cleanTags('Paní \\[PERSON\\_4829\\] a \\[NATIONAL\\_ID\\_1234], [odkaz](x)')).toBe('Paní [PERSON_4829] a [NATIONAL_ID_1234], [odkaz](x)');
});
