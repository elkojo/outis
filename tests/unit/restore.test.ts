// @vitest-environment jsdom
import JSZip from 'jszip';
import { describe, expect, test } from 'vitest';
import { formatTag } from '../../src/core/tags';
import { isKey } from '../../src/core/key';
import { restore } from '../../src/core/restore';
import type { KeyEntry } from '../../src/core/types';
import { caseForms } from '../../src/detect/names/case-forms';
import { editsOf, openAnswer, textAnswer, type Answer } from '../../src/formats/answer';
import { buildDocx, HIDDEN_IN_DOCX } from '../docx-file';

const person = (value: string, forms: string[] = []): KeyEntry => ({ number: 4829, category: 'PERSON', value, forms });

test('forms to choose from: the key first, then the usual cases', () => {
  expect(caseForms(person('Jiřina Dvořáková', ['Dvořákovou']), 'cs')).toEqual(['Jiřina Dvořáková', 'Dvořákovou', 'Jiřiny Dvořákové', 'Jiřině Dvořákové', 'Jiřinu Dvořákovou', 'Jiřinou Dvořákovou']);
  expect(caseForms(person('Mária Kováčová'), 'sk')).toEqual(['Mária Kováčová', 'Márie Kováčovej', 'Márii Kováčovej', 'Máriu Kováčovú', 'Máriou Kováčovou']);
  expect(caseForms(person('Tomáš Hájek'), 'cs')).toEqual(['Tomáš Hájek', 'Tomáše Hájka', 'Tomášovi Hájkovi', 'Tomášem Hájkem']);
  expect(caseForms(person('Peter Horváth'), 'sk')).toEqual(['Peter Horváth', 'Petra Horvátha', 'Petrovi Horváthovi', 'Petrom Horváthom']);
  expect(caseForms(person('Margaret Whitfield'), 'en')).toEqual(['Margaret Whitfield']);
  expect(caseForms({ number: 1, category: 'ACCOUNT', value: '19-2000145399/0800', forms: [] }, 'cs')).toHaveLength(1);
});

test('an untouched document gets every form back, also with other spacing', () => {
  const session = { original: '', anonymized: 'A [PERSON_4829] b\n\n[PERSON_4829] b', tags: [{ start: 2, end: 15, form: 'Dvořáková' }, { start: 19, end: 32, form: 'Dvořákovou' }] };
  expect(restore('A  [PERSON_4829] b\n[PERSON_4829] b\n', [person('Jiřina Dvořáková')], session).text).toBe('A  Dvořáková b\nDvořákovou b\n');
});

test('no tags and a wrong key are two different things, a key is recognised', () => {
  expect(restore('Nothing here.', [person('X')])).toMatchObject({ noTags: true, wrongKey: false });
  expect(restore('[PERSON_1111]', [person('X')])).toMatchObject({ noTags: false, wrongKey: true });
  expect(isKey('\uFEFF---\r\noutis-key: 1\r\n---')).toBe(true);
  expect(isKey('Text about outis-key: 1')).toBe(false);
});

const finish = async (answer: Answer, entries: KeyEntry[]) => {
  const again = (text: string) => restore(text, entries).segments.map((s) => s.text).join('');
  return answer.write(editsOf(restore(answer.text, entries).segments), again);
};

test('pasted text and the written file agree', async () => {
  const { file } = await finish(textAnswer('Dal [PERSON_4829]ovi, \\[PERSON\\_4829\\] a [PERSON_1111].'), [person('Petr Hájek')]);
  expect(await file.data.text()).toBe('Dal Petr Hájek, Petr Hájek a [PERSON_1111].');
});

describe('Word', () => {
  // The invented contract with tags in place of its values, one of them split over runs, as Word likes to do.
  const values = [...new Set(Object.values(HIDDEN_IN_DOCX).flat())].filter((v) => v !== 'Zdeněk Kolář');
  const entries: KeyEntry[] = values.map((value, i) => ({ number: 5000 + i, category: value.includes('@') ? 'EMAIL' : 'PERSON', value, forms: [] }));
  const tag = (value: string) => formatTag(entries[values.indexOf(value)]!.category, 5000 + values.indexOf(value));
  async function withTags() {
    const zip = await JSZip.loadAsync(await buildDocx());
    for (const name of Object.keys(zip.files).filter((f) => /\.(xml|rels)$/.test(f))) {
      let xml = await zip.file(name)!.async('string');
      const whole = tag('Jiřina Dvořáková');
      xml = xml.replace('Jiřina Dvo<', `${whole.slice(0, 6)}<`).replace('>řáková<', `>${whole.slice(6)}<`);
      for (const value of [...values].sort((a, b) => b.length - a.length)) xml = xml.replaceAll(value, name.endsWith('.rels') ? encodeURIComponent(tag(value)) : tag(value));
      if (name === 'docProps/core.xml') xml = xml.replace('Kupní smlouva Dvořáková', `Smlouva ${tag('Petr Šťastný')}`);
      zip.file(name, xml);
    }
    return new File([await zip.generateAsync({ type: 'arraybuffer' })], 'answer.docx');
  }

  test('all parts get their values back, formatting stays, no tag is left', async () => {
    const answer = await openAnswer(await withTags());
    const { file, parts } = await finish(answer, entries);
    expect(file.name).toBe('outis-restored.docx');
    expect(parts.flatMap((p) => restore(p, entries).segments).filter((s) => s.kind === 'value')).toEqual([]);
    const all = parts.join('\n');
    for (const value of values.filter((v) => v !== 'Marek Blažek')) expect(all, value).toContain(value);
    expect(all).toContain('Smlouva Petr Šťastný');
    const zip = await JSZip.loadAsync(await file.data.arrayBuffer());
    const read = (name: string) => zip.file(name)!.async('string');
    expect(await read('word/document.xml')).toMatch(/<w:b\s*\/>(?:(?!<\/w:r>).)*Jiřina Dvořáková/);
    expect(await read('word/document.xml')).toContain('Podpis: Marek Blažek');
    expect(await read('word/document.xml')).toContain('w:tbl');
    expect(await read('word/header1.xml')).toContain('Alfa Stavby s.r.o.');
    expect(decodeURIComponent(await read('word/_rels/document.xml.rels'))).toContain('mailto:jirina.dvorakova@example.cz');
  });
});
