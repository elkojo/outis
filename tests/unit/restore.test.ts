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

describe('findings of the user test', () => {
  const finch = person('Oliver Finch', ['Finch']);
  test('with the key alone, a value with several forms wants a look', () => {
    const [first, second] = restore('Pay Marlow & [PERSON_4829]. Wishes, [PERSON_4829]', [finch]).segments.filter((s) => s.kind === 'value');
    expect([first, second].map((s) => s!.check)).toEqual([true, true]);
    expect(restore('Dear [PERSON_4829]', [person('Oliver Finch')]).segments.some((s) => s.kind === 'value' && s.check)).toBe(false);
    // Another way of writing the same number is no other wording.
    expect(restore('ID [CUSTOMER_ID_4829]', [{ ...person('BWL-00482', ['BWL 00482']), category: 'CUSTOMER_ID' }]).segments.some((s) => s.kind === 'value' && s.check)).toBe(false);
  });
  test('on the open page, places the AI left alone are certain, new ones are not', () => {
    const session = { original: '', anonymized: 'Thank you for everything, [PERSON_4829], and goodbye.', tags: [{ start: 26, end: 39, form: 'Finch' }] };
    const run = (text: string) => restore(text, [finch], session).segments.filter((s) => s.kind === 'value').map((s) => [s.text, s.check]);
    expect(run('Hello. Thank you for everything, [PERSON_4829], and goodbye.')).toEqual([['Finch', false]]);
    expect(run('A new sentence about [PERSON_4829] here.')).toEqual([['Oliver Finch', true]]);
  });
  test('words inside the brackets of a tag stay, the bracket goes', async () => {
    const wife = person('Chidinma Okafor');
    expect(restore('Wife: [PERSON_4829, wife]. Born: 1988.', [wife]).text).toBe('Wife: Chidinma Okafor, wife. Born: 1988.');
    expect(restore('\\[PERSON\\_4829 (wife)\\] and [a note]', [wife]).text).toBe('Chidinma Okafor (wife) and [a note]');
    expect(restore('PERSON_4829 wrote [sic].', [wife]).text).toBe('Chidinma Okafor wrote [sic].');
    const { file } = await finish(textAnswer('Wife: [PERSON_4829, wife].'), [wife]);
    expect(await file.data.text()).toBe('Wife: Chidinma Okafor, wife.');
  });
  test('the same in a Word file', async () => {
    const zip = await JSZip.loadAsync(await buildDocx());
    const xml = await zip.file('word/document.xml')!.async('string');
    zip.file('word/document.xml', xml.replace('KUPNÍ SMLOUVA', 'Wife: [PERSON_4829, wife].'));
    const answer = await openAnswer(new File([await zip.generateAsync({ type: 'uint8array' }) as BlobPart], 'a.docx'));
    const { parts } = await finish(answer, [person('Chidinma Okafor')]);
    expect(parts.join('\n')).toContain('Wife: Chidinma Okafor, wife.');
  });
});
