import { beforeAll, describe, expect, test } from 'vitest';
import { anonymize } from '../../src/anonymize';
import * as checks from '../../src/detect/checks';
import { guessLanguage, type TextLanguage } from '../../src/detect/language';
import type { DetectWithModel } from '../../src/detect/model';
import { caseForms } from '../../src/detect/names/case-forms';
import { linkPeople, type Mention } from '../../src/detect/names/people';
import { LANGUAGES } from '../../src/i18n';
import { loadSample } from '../../src/samples';
import { loadModelFromDisk } from '../fixtures';

/** Rules only. The sentence behind each text tells the language, as a whole document would. */
const TAIL = { de: '\nDas ist der Text, und wir sind mit der Prüfung nicht zufrieden.', es: '\nEste es el texto y los plazos se cuentan por días para las partes.' };
const found = async (language: 'de' | 'es', text: string) => {
  const { review } = await anonymize(`${text}${TAIL[language]}`, { model: async () => [] });
  return review.places.filter((p) => p.hidden).map((p) => `${review.subject(p.entity).category}${p.uncertain ? '?' : ''} ${review.textOf(p)}`);
};

test('checksums', () => {
  const wrongDigit = (value: string) => value.replace(/\d(?=\D*$)/, (d) => String((Number(d) + 1) % 10));
  const cases: [(value: string) => boolean, string][] = [
    [checks.germanTaxId, '86 095 742 719'], [checks.germanVat, 'DE136695976'], [checks.germanInsurance, '15 070649 C 103'], [checks.austrianInsurance, '1237 010180'],
    [checks.swissInsurance, '756.9217.0769.85'], [checks.swissCompany, 'CHE-109.322.551'], [checks.spanishId, '12345678Z'], [checks.spanishId, 'X1234567L'], [checks.spanishCompany, 'B12345674'],
    [checks.chileanId, '12.345.678-5'], [checks.argentineTaxId, '20-12345678-6'], [checks.colombianTaxId, '900.123.456-8'], [checks.mexicanAccount, '032180000118359719'],
  ];
  for (const [check, value] of cases) expect([value, check(value), check(wrongDigit(value))]).toEqual([value, true, false]);
});

describe('German rules without the model', () => {
  test.each([
    ['Steuer-ID: 86 095 742 719', ['NATIONAL_ID 86 095 742 719']],
    ['USt-IdNr. DE136695976', ['TAX_ID DE136695976']],
    ['UID ATU99123456', ['TAX_ID ATU99123456']],
    ['Handelsregister HRB 99213', ['COMPANY_ID HRB 99213']],
    ['Firmenbuch FN 990412k', ['COMPANY_ID FN 990412k']],
    ['CHE-109.322.551 MWST', ['COMPANY_ID CHE-109.322.551']],
    ['AHV-Nr. 756.9217.0769.85', ['INSURANCE_ID 756.9217.0769.85']],
    ['Sozialversicherungsnummer 1237 010180', ['INSURANCE_ID 1237 010180']],
    ['Aktenzeichen: 12 O 345/25', ['CASE 12 O 345/25']],
    ['amtliches Kennzeichen B-XY 1234', ['VEHICLE B-XY 1234']],
    ['Personalausweis Nr. L01X00T47', ['DOCUMENT_ID L01X00T47']],
    ['geboren am 14. März 1978', ['BIRTHDATE 14. März 1978']],
    ['wohnhaft Lindenstraße 12a, 50674 Köln', ['ADDRESS Lindenstraße 12a, 50674 Köln']],
    ['erreichbar unter 0341 5550199', ['PHONE 0341 5550199']],
    ['Passwort: Gletscher!77', ['SECRET Gletscher!77']],
    ['für die Rheinblick Immobilien GmbH & Co. KG', ['COMPANY Rheinblick Immobilien GmbH & Co. KG']],
  ])('%s', async (text, expected) => expect(await found('de', text)).toEqual(expected));

  test.each([
    'Nach § 288 Abs. 2 BGB und der Verordnung (EU) 2016/679 gilt das Gesetz.',
    'Die Miete von 1.250.000 Euro ist am 15. Januar 2026 fällig.',
    'Frau Vermieterin und Herr Direktor sind mit dem Vertrag einverstanden.',
    'Die Lieferung wiegt 25 KG und die Norm DIN-A 4 gilt.',
    'Der Vertrag 2 wird vom Amtsgericht Leipzig geprüft.',
    'In den Jahren 2024/2025 stieg der Umsatz um 12,5 %.',
  ])('leaves alone: %s', async (text) => expect(await found('de', text)).toEqual([]));
});

describe('Spanish rules without the model', () => {
  test.each([
    ['con DNI 12345678Z', ['NATIONAL_ID 12345678Z']],
    ['con NIE X-1234567-L', ['NATIONAL_ID X-1234567-L']],
    ['con CIF B12345674', ['TAX_ID B12345674']],
    ['CURP QUBU850612HDFNRL08', ['NATIONAL_ID QUBU850612HDFNRL08']],
    ['RFC QUBU850612AB1', ['TAX_ID QUBU850612AB1']],
    ['RUT 12.345.678-5', ['NATIONAL_ID 12.345.678-5']],
    ['CUIT 20-12345678-6', ['TAX_ID 20-12345678-6']],
    ['NIT 900.123.456-8', ['TAX_ID 900.123.456-8']],
    ['RUC 20991234565', ['TAX_ID 20991234565']],
    ['cédula de ciudadanía 52.998.417', ['NATIONAL_ID 52.998.417']],
    ['matrícula 4821 KLM', ['VEHICLE 4821 KLM']],
    ['expediente n.º 4417/2025', ['CASE 4417/2025']],
    ['referencia catastral 9872023VH5797S0001WX', ['PARCEL 9872023VH5797S0001WX']],
    ['nacida el 14 de marzo de 1978', ['BIRTHDATE 14 de marzo de 1978']],
    ['vive en Calle de los Olivos 12, 28012 Madrid', ['ADDRESS Calle de los Olivos 12, 28012 Madrid']],
    ['en la Carrera 15 # 93-47, Bogotá', ['ADDRESS Carrera 15 # 93-47, Bogotá']],
    ['contraseña: Mate#2026', ['SECRET Mate#2026']],
    ['corresponde a Inmobiliaria Costa Clara, S.L.', ['COMPANY Inmobiliaria Costa Clara, S.L.']],
    ['por Grupo Norteño S.A. de C.V.', ['COMPANY Grupo Norteño S.A. de C.V.']],
  ])('%s', async (text, expected) => expect(await found('es', text)).toEqual(expected));

  test.each([
    'Según la Ley 7/1998, de 13 de abril, y el Reglamento (UE) 2016/679.',
    'La renta de 1.250.000 euros vence el 15 de enero de 2026.',
    'Señor Juez, la señora arrendadora firma el contrato.',
    'El contrato de 2 años lo revisa el Juzgado de Primera Instancia de Madrid.',
    'El comprador paga 25.000 pesos antes del 31 de diciembre de 2026.',
  ])('leaves alone: %s', async (text) => expect(await found('es', text)).toEqual([]));
});

describe('people', () => {
  const link = (language: TextLanguage, ...mentions: string[]) => {
    const list: Mention[] = mentions.map((m) => (/^[fm]:/.test(m) ? { text: m.slice(2), hint: m[0] as 'f' | 'm' } : { text: m, hint: null }));
    return linkPeople(list, list.map((m) => m.text).join('. '), language).map((p) => `${p.entity.value}${p.ambiguous ? ' (ambiguous)' : ''} = ${p.mentions.length}`).sort();
  };
  test.each<[TextLanguage, string[], string[]]>([
    ['de', ['Annegret Holzapfel', 'Holzapfels', 'f:Holzapfel'], ['Annegret Holzapfel = 3']],
    ['de', ['Jonas Marx', "Marx'", 'Marx'], ['Jonas Marx = 3']],
    // A surname that ends in s stays whole.
    ['de', ['Petra Kerns', 'Kerns'], ['Petra Kerns = 2']],
    ['de', ['Jan Weber', 'Uta Weber', 'Weber'], ['Jan Weber = 1', 'Uta Weber = 1', 'Weber (ambiguous) = 1']],
    ['es', ['María Fernanda Olmedo Ruiz', 'Olmedo', 'María Olmedo', 'OLMEDO RUIZ'], ['María Fernanda Olmedo Ruiz = 4']],
    ['es', ['Rocío del Carmen Cárdenas Vela', 'f:Cárdenas'], ['Rocío del Carmen Cárdenas Vela = 2']],
    ['es', ['Juan de la Cruz Pardo', 'de la Cruz'], ['Juan de la Cruz Pardo = 2']],
    ['es', ['Ana Soto Vega', 'Luis Soto Prado', 'Soto'], ['Ana Soto Vega = 1', 'Luis Soto Prado = 1', 'Soto (ambiguous) = 1']],
    ['es', ['Ana Soto Vega', 'Ana Soto Prado'], ['Ana Soto Prado = 1', 'Ana Soto Vega = 1']],
  ])('%s: %s', (language, mentions, expected) => expect(link(language, ...mentions)).toEqual(expected));

  test('a German name is offered in the genitive', () => {
    expect(caseForms({ number: 1, category: 'PERSON', value: 'Annegret Holzapfel', forms: [] }, 'de')).toEqual(['Annegret Holzapfel', 'Annegret Holzapfels']);
  });
});

test.each([
  ['de', 'Der Mieter zahlt die Miete auf das Konto der Vermieterin.'],
  ['es', 'El inquilino paga la renta en la cuenta de la propietaria.'],
  ['en', 'The tenant pays the rent to the account of the landlord.'],
  ['cs', 'Nájemce platí nájem na účet, který je uveden ve smlouvě.'],
  ['sk', 'Nájomca platí nájom na účet, ktorý je uvedený v zmluve.'],
  ['other', "Il conduttore paga il canone sul conto della proprietaria, che è indicato nel contratto."],
  ['other', "Le locataire paie le loyer sur le compte de la propriétaire et il est dans le contrat."],
  ['other', 'O inquilino paga a renda na conta da proprietária, que não está em uma lista do banco.'],
  ['other', 'De huurder betaalt de huur op het rekeningnummer van de verhuurder en dat is niet voor een jaar.'],
])('language %s: %s', (language, text) => expect(guessLanguage(text)).toBe(language));

describe('the samples', () => {
  let model: DetectWithModel;
  beforeAll(async () => void (model = await loadModelFromDisk()), 30_000);
  test.each(LANGUAGES)('%s: nothing that identifies somebody stays visible', async (language) => {
    const text = await loadSample(language);
    expect(guessLanguage(text)).toBe(language);
    const { session, leaks } = await anonymize(text, { model });
    expect(leaks).toEqual([]);
    const secrets = { en: /Whitfield|Okafor|YO|NWBK|0958|Greenlea/, cs: /Vohnout|\/\d{4}|@/, sk: /Kováč|\/\d{4}|@/, de: /Holzapfel|Weißmüller|0532|Köln|Leipzig|5550|99213|Rheinblick|@/, es: /Olmedo|Peñalver|1332|Madrid|Valencia|555|B123|Costa|@/ }[language];
    expect(session.anonymized).not.toMatch(secrets);
  });
});
