import { expect, test } from 'vitest';
import { analyse } from '../../src/anonymize';
import type { ModelSpan } from '../../src/detect/model';
import { guessLanguage } from '../../src/detect/language';

/** A model that takes every given word for a person. */
const hidden = async (text: string, ...people: string[]) => {
  const spans: ModelSpan[] = people.flatMap((p) => [...text.matchAll(new RegExp(p, 'gu'))].map((m) => ({ start: m.index, end: m.index + p.length, label: 'PERSON', score: 0.9 }) as ModelSpan));
  const { review } = await analyse(text, { model: async () => spans });
  return review.places.filter((p) => p.hidden).map((p) => review.textOf(p));
};

test('roles and headings are no people, even if the model says so', async () => {
  expect(await hidden('Kupující: Jan Vrzal. Kupující podle smlouvy platí, když kupující převezme věc.', 'Kupující', 'Jan Vrzal')).toEqual(['Jan Vrzal']);
  expect(await hidden('Článek II\nPodle této smlouvy se platí předem.', 'Článek II')).toEqual([]);
  expect(await hidden('Bytom 036 01 Martin\nZhotoviteľ opraví strechu a objednávateľ zaplatí.')).not.toContain('Zhotoviteľ');
  expect(await hidden('Zhotoviteľ: firma. Zhotoviteľ podľa zmluvy opraví strechu.', 'Zhotoviteľ')).toEqual([]);
});

test('a name that is also a word stays hidden', async () => {
  // English has many of them, and nothing else would point to a miss.
  expect(await hidden('The price is 500 USD. Price will pay the rent, and Price left.', 'Price')).toEqual(['Price', 'Price']);
  expect(await hidden('Podle smlouvy je klient povinen platit. Pan Klient platí.', 'Klient')).toContain('Klient');
  expect(await hidden('Podle dohody přišel Malý a za ním malý pes.', 'Malý')).toEqual(['Malý']);
});

test('other languages with umlauts are not taken for German', () => {
  expect(guessLanguage('Avtalet gäller mellan Björn Åkesson och Märta Löfgren. Hyresgästen ska betala hyran före den första i varje månad.')).not.toBe('de');
  expect(guessLanguage('Vuokrasopimus on tehty Päivi Mäkelän ja Väinö Hämäläisen välillä. Vuokra maksetaan viidentenä päivänä.')).not.toBe('de');
  expect(guessLanguage('A bérleti szerződést Kovács Ödön és Szűcs Tünde kötötte. A bérlő köteles fizetni a bérleti díjat.')).not.toBe('de');
  expect(guessLanguage('Der Verkäufer übergibt die Schlüssel. Die Käuferin prüft das Gerät.')).toBe('de');
});
