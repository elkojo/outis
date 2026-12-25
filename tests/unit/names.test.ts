import { describe, expect, test } from 'vitest';
import type { TextLanguage } from '../../src/detect/language';
import { linkPeople, trimName, type Mention } from '../../src/detect/names/people';

/** Groups of mentions that got one tag, each with its base form. "f:" and "m:" stand for "paní" and "pan" in front. */
function link(language: TextLanguage, ...mentions: string[]) {
  const list: Mention[] = mentions.map((m) => (/^[fm]:/.test(m) ? { text: m.slice(2), hint: m[0] as 'f' | 'm' } : { text: m, hint: null }));
  return linkPeople(list, list.map((m) => m.text).join('. '), language)
    .map((p) => `${p.entity.value}${p.ambiguous ? ' (ambiguous)' : ''} = ${p.mentions.length}`)
    .sort();
}

describe('one person, one tag', () => {
  test.each<[TextLanguage, string, string[]]>([
    ['cs', 'Jiřina Dvořáková', ['Jiřina Dvořáková', 'Dvořáková', 'Dvořákovou', 'Jiřiny Dvořákové', 'f:Dvořákové', 'JIŘINA DVOŘÁKOVÁ']],
    ['cs', 'Petr Šťastný', ['Petrem Šťastným', 'Petr Šťastný', 'Šťastného', 'Petru Šťastnému', 'Petře Šťastný']],
    ['cs', 'Karel Svoboda', ['Karel Svoboda', 'Karlem Svobodou', 'Svobodovi', 'Karla Svobody']],
    ['cs', 'Zdeněk Hájek', ['Zdeňka Hájka', 'Zdeněk Hájek', 'Hájkem', 'Zdeňku Hájku']],
    ['cs', 'Jiří Krejčí', ['Jiřího Krejčího', 'Jiřím Krejčím', 'Krejčímu', 'Jiří Krejčí']],
    ['cs', 'Pavel Němec', ['Pavlem Němcem', 'Pavel Němec', 'Němce']],
    ['cs', 'Marie Veselá', ['Marii Veselou', 'Marie Veselá', 'Veselé']],
    ['cs', 'Olga Králová', ['Olze Králové', 'Olga Králová']],
    ['cs', 'Tomáš Kolář', ['Tomáše Koláře', 'Kolářem', 'Tomáš Kolář']],
    ['cs', 'Pavel Janů', ['Pavla Janů', 'Pavel Janů', 'Janů']],
    ['sk', 'Peter Kováč', ['Petra Kováča', 'Peter Kováč', 'Petrom Kováčom', 'Kováčovi']],
    ['sk', 'Zuzana Horváthová', ['Zuzanou Horváthovou', 'Horváthovej', 'Zuzana Horváthová', 'Zuzanu Horváthovú']],
    ['sk', 'Mária Šimková', ['Márie Šimkovej', 'Mária Šimková', 'Máriou Šimkovou']],
    ['sk', 'Ladislav Varga', ['Ladislava Vargu', 'Ladislav Varga', 'Vargom']],
    ['other', 'Margaret Whitfield', ['Margaret Whitfield', 'Whitfield', 'MARGARET WHITFIELD']],
  ])('%s: %s', (language, value, mentions) => {
    expect(link(language, ...mentions)).toEqual([`${value} = ${mentions.length}`]);
  });

  test('an obvious base form is not marked uncertain', () => {
    const [jan] = linkPeople([{ text: 'Janem Novákem', hint: 'm' }], 'S panem Janem Novákem', 'cs');
    expect(jan!.entity).toMatchObject({ value: 'Jan Novák', valueUncertain: false });
  });

  test('the base form is found even if only other forms occur', () => {
    expect(link('cs', 'Petrem Šťastným')).toEqual(['Petr Šťastný = 1']);
    expect(link('cs', 'Janem Novákem')).toEqual(['Jan Novák = 1']);
    expect(link('cs', 'Marie Kučerové')).toEqual(['Marie Kučerová = 1']);
    expect(link('sk', 'Evu Šimkovú')).toEqual(['Eva Šimková = 1']);
  });
});

describe('different people stay apart', () => {
  test('a shared surname is not merged with either', () => {
    expect(link('cs', 'Jan Novák', 'Petr Novák', 'Novák')).toEqual(['Jan Novák = 1', 'Novák (ambiguous) = 1', 'Petr Novák = 1']);
  });
  test('an initial decides', () => {
    expect(link('cs', 'Jan Novák', 'Petr Novák', 'P. Novák')).toEqual(['Jan Novák = 1', 'Petr Novák = 2']);
  });
  test('a woman and a man are never linked', () => {
    expect(link('cs', 'Jan Dvořák', 'Dvořáková')).toEqual(['Dvořáková = 1', 'Jan Dvořák = 1']);
    expect(link('cs', 'Jana Nováková', 'Jana Nováka')).toEqual(['Jan Novák = 1', 'Jana Nováková = 1']);
    expect(link('cs', 'Martina Pokorná', 'Jaroslav Pokorný', 'Pokorného', 'Pokornou')).toEqual(['Jaroslav Pokorný = 2', 'Martina Pokorná = 2']);
  });
  test('the title in front counts: "paní Whitfield" is not Mr Whitfield', () => {
    expect(link('cs', 'Petra Nováková', 'Petr Novák', 'm:Nováka', 'f:Novákové')).toEqual(['Petr Novák = 2', 'Petra Nováková = 2']);
  });
});

test('titles, degrees and possessives are not part of a name', () => {
  const cut = (text: string) => text.slice(...trimName(text));
  expect(cut('Ing. Petr Šťastný, Ph.D.')).toBe('Petr Šťastný');
  expect(cut('paní JUDr. Nová')).toBe('Nová');
  expect(cut("Whitfield's")).toBe('Whitfield');
  expect(cut('Ms. Rahman')).toBe('Rahman');
  expect(cut('Pan Malý')).toBe('Malý');
  expect(cut('Pánek')).toBe('Pánek');
});
