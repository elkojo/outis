import { isCommonCapital } from '../../check/words';
import { austrianInsurance, germanInsurance, germanTaxId } from '../checks';
import { DATE } from './common';
import { CODE, DOUBT, GUESS, KEYWORD, labelled, pattern, SHAPE, VALID, type Rule } from './rule';

const digits = (v: string) => v.replace(/\D/g, '');
/** Number marker, required after words that are common in running text. */
const NR = '(?= ?(?:Nr|Nummer|:))';
const CITY = String.raw`\p{Lu}[\p{L}-]+(?:(?: am| an der| im| in der| ob der| bei| vor der)? \p{Lu}[\p{L}-]+){0,2}`;

const town: Rule = (text) =>
  [...text.matchAll(new RegExp(String.raw`(?<=^[^\S\n]*)(${CITY}),? (?:den |am |im )?(?=${DATE.source})`, 'gmu'))]
    .filter((m) => !isCommonCapital(m[1]!.split(' ')[0]!, 'de'))
    .map((m) => ({ start: m.index, end: m.index + m[1]!.length, category: 'ADDRESS', ...KEYWORD }));

/** Germany, Austria and Switzerland. Used only for German texts, because many keywords mean something else elsewhere. */
export const german: Rule[] = [
  labelled('NATIONAL_ID', 'Steuer-?ID(?:-?Nr)?|Steuer(?:liche )?-?Identifikationsnummer|steuerliche Identifikationsnummer|Id(?:entifikations)?-?Nr|TIN', /\d{2} ?\d{3} ?\d{3} ?\d{3}(?!\d)/u, (v) => (germanTaxId(v) ? VALID : DOUBT)),
  pattern('NATIONAL_ID', /(?<![\d.,/-]|\d )\d{2} \d{3} \d{3} \d{3}(?! ?\d|[.,/-]\d| (?:EUR|Euro|€|CHF))/gu, (v) => (germanTaxId(v) ? GUESS : null)),
  labelled('TAX_ID', 'Steuer-?(?:nummer|Nr)|St\\.?-?Nr|Abgabenkontonummer', /\d{2,5}[ /-]?\d{3,4}[ /-]?\d{3,5}(?:[ /-]\d{1,4})?/u),
  labelled('TAX_ID', 'U(?:mser)?St\\.?-?Id(?:ent)?(?:-?Nr)?|Umsatzsteuer-?Identifikationsnummer|UID(?:-?Nummer|-?Nr)?|MWST-?Nr', /(?:ATU ?\d{8}|DE ?\d{3} ?\d{3} ?\d{3})(?!\d)/u),

  labelled('INSURANCE_ID', '(?:Sozial|Renten)versicherungs-?(?:nummer|Nr)|(?:SV|RV|AHV)-?(?:Nummer|Nr)|Versicherungsnummer|Versicherten-?(?:nummer|Nr)|Krankenversicherten-?(?:nummer|Nr)|KV-?Nr|Polic(?:e|en)-?(?:nummer|Nr)|Versicherungsschein-?(?:nummer|Nr)|(?:Polic|Polizz)e|Schaden(?:s|fall|nummer|-?Nr)*', /\d{2} ?\d{6} ?[A-Z] ?\d{3}|\d{4} ?\d{6}(?!\d)|(?=[\p{L}/._-]*\d)[\p{L}\d]+(?:[/._-][\p{L}\d]+)*(?: \d+)*/u,
    (v) => (germanInsurance(v) || austrianInsurance(v) ? VALID : KEYWORD)),
  pattern('INSURANCE_ID', /(?<![\p{L}\d])\d{2} ?\d{6} ?[A-Z] ?\d{3}(?![\p{L}\d])/gu, (v) => (germanInsurance(v) ? SHAPE : null)),

  labelled('DOCUMENT_ID', '(?:Personal|Reise)?-?(?:Ausweis|ausweis)(?:-?nummer|-?Nr)?|Reisepass(?:-?nummer|-?Nr)?|Pass-?(?:nummer|Nr)|Führerschein(?:-?nummer|-?Nr)?|Identitätskarte|Aufenthaltstitel|Dokumentennummer', CODE),
  labelled('CUSTOMER_ID', '(?:Kunden|Klienten|Personal|Mitarbeiter|Mitglieds?|Patienten|Matrikel|Zähler|Teilnehmer|Debitoren)-?(?:nummer|Nr|ID)', CODE),
  labelled('CONTRACT', `(?:Vertrags|Rechnungs|Auftrags|Bestell|Angebots|Beleg|Lieferschein|Buchungs|Ticket)-?(?:nummer|Nr)|(?:\\p{L}*vertrag|Vertrag|Rechnung|Auftrag|Bestellung|Angebot|Lieferschein|Vereinbarung)${NR}|Verwendungszweck`, CODE, (v) => (/^\d$/.test(v) ? null : KEYWORD)),
  labelled('ACCOUNT', 'Konto-?(?:nummer|Nr)|Kto\\.?(?:-?Nr)?|BLZ|Bankleitzahl', /\d[\d ]{3,}\d/u),

  pattern('COMPANY_ID', /(?<![\p{L}\d])(?:HR ?[AB]|GnR|PartR|VR) ?\d{2,6}(?: ?[A-Z]{1,2}(?!\p{L}))?(?!\d)/gu, () => SHAPE),
  pattern('COMPANY_ID', /(?<![\p{L}\d])(?:FN ?)\d{4,6} ?[a-z](?![\p{L}\d])/gu, () => SHAPE),
  labelled('COMPANY_ID', '(?:Handelsregister|Firmenbuch|Vereinsregister|ZVR)-?(?:nummer|Nr|Zahl)?|ZVR', /(?:(?:HR ?[AB]|FN|VR) ?)?\d{4,9}(?: ?[a-zA-Z](?!\p{L}))?/u),

  labelled('CASE', 'Aktenzeichen|Az|Geschäfts(?:zeichen|zahl|nummer)|Gesch\\.?-?Z|GZ|Verfahrensnummer|Vorgangsnummer|Tagebuchnummer', /\d{1,4} \p{L}{1,5} \d{1,6}\/\d{2,4}\p{L}?(?:[ -]\d+)?|(?=[\p{L}/._-]*\d)[\p{L}\d]+(?:[/._-][\p{L}\d]+)*/u),
  pattern('CASE', /(?<![\p{L}\d])\d{1,3} (?:\p{Lu}\p{L}{0,4}) \d{1,6}\/\d{2}\p{Ll}?(?![\d/])/gu, () => SHAPE),
  labelled('PARCEL', 'Flurstück(?:s?-?(?:nummer|Nr))?|Flur|Grundbuchblatt|Blatt|Grundstücks-?(?:nummer|Nr)|Parzelle|EZ|Einlagezahl|GSt-?Nr|Grundbuch-?Nr', /\d+(?:\/\d+)?/u),
  labelled('PARCEL', 'Gemarkung|Katastralgemeinde', new RegExp(CITY, 'u')),

  labelled('VEHICLE', '(?:Kfz-?|Auto)?-?Kennzeichens?|Nummernschild|Kontrollschild|Fahrgestell-?(?:nummer|Nr)|FIN|Fahrzeug-?Identifizierungsnummer', /[A-HJ-NPR-Z\d]{17}|[A-ZÄÖÜ]{1,3}[ -][A-Z]{1,2}[ -]?\d{1,4}[EH]?(?!\d)|[A-Z]{1,2}[ -]?\d{1,3}(?: ?\d{3})? ?[A-Z]{0,3}(?![\p{L}\d])|(?=[A-Z\d -]*\d)[A-Z]{1,2}[ -][A-Z\d]{3,6}/u),
  pattern('VEHICLE', /(?<![\p{L}\d-])(?!(?:DIN|ISO|EN|EU|EG|VO|AZ)-)[A-ZÄÖÜ]{1,3}-[A-Z]{1,2} ?\d{1,4}[EH]?(?![\p{L}\d/-])/gu, () => GUESS),

  labelled('PHONE', 'Tel(?:efon)?(?:-?(?:nummer|Nr))?|Mobil(?:telefon|nummer)?|Handy(?:nummer)?|Natel|Fax|Rufnummer|Durchwahl|(?:telefonisch|mobil|erreichbar|erreichen|anrufen)(?: \\p{L}+){0,3}? unter|unter(?: der)? (?:Nummer|Telefonnummer)', /[+(]?\d[\d ()./-]{6,}\d/u),
  pattern('PHONE', /(?<![\p{L}\d.,/-]|\d )\(?0[1-9]\d{0,4}\)?[ /-]{1,3}\d{2,8}(?:[ -]\d{1,6}){0,4}(?![\d/]|[.,]\d)/gu, (v) => {
    const { length } = digits(v);
    // "04/2026-06" is a time span.
    return length < 8 || length > 13 || /^0\d[/-]\d{4}(?!\d)/.test(v) ? null : GUESS;
  }),

  labelled('BIRTHDATE', 'geb|geboren(?:e[rn]?)?(?: am)?|Geburtsdatum|Geburtstag|Geb\\.?-?Datum', new RegExp(DATE.source, 'u')),
  labelled('SECRET', 'Passwort|Kennwort|Zugangscode|Zugangsdaten|Geheimzahl', /[^\s,;]*[^\s,;.)]/u, (v, gap) => (/[:=]/.test(gap) || /\d/.test(v) ? KEYWORD : null)),
  labelled('USERNAME', 'Benutzer(?:name|kennung)|Nutzername|Anmeldename', /[\p{L}\d][\p{L}\d._@-]*[\p{L}\d]/u, (v, gap) => (/[:=]/.test(gap) || /[\d_.]/.test(v) ? KEYWORD : null)),

  // "Lindenstraße 12a, 50674 Köln", "Hauptplatz 9/4, 8010 Graz"
  pattern('ADDRESS', new RegExp(String.raw`(?<![\p{L}\d-])\p{Lu}[\p{L}.-]*(?: [\p{L}.-]+){0,3} \d{1,4} ?[a-z]?(?:[/-]\d{1,4}[a-z]?){0,3}, ?(?:[A-Z]{1,2}-)?\d{4,5} ${CITY}`, 'gu'), () => SHAPE),
  pattern('ADDRESS', /(?<![\p{L}\d-])\p{Lu}[\p{L}-]*(?:straße|strasse|str\.|gasse|weg|platz|allee|ufer|damm) \d{1,4} ?[a-z]?(?![\p{L}\d])/gu, () => SHAPE),
  pattern('ADDRESS', new RegExp(String.raw`(?<![\p{L}\d.,-]|\d )(?:[A-Z]{1,2}-)?\d{5} (${CITY})`, 'gu'), (v) => (/ (?:Euro|EUR|CHF)/u.test(v) || isCommonCapital(v.split(' ')[1]!, 'de') ? null : GUESS)),
  town,

  pattern('AUTHORITY', /(?<!\p{L})(?:(?:Ober|Bundes|Landes|Amts|Land|Bezirks|Handels|Arbeits|Sozial|Verwaltungs|Finanz|Familien|Kantons|Kreis|Verfassungs|Standes|Einwohnermelde|Grundbuch|Jugend|Ordnungs|Zoll|Steuer|Betreibungs|Konkurs)+(?:gericht|gerichtshof|amt)\p{L}*)(?: (?:(?:am|an der|für|in|im) )?\p{Lu}\p{L}+){0,3}/gu, () => KEYWORD),
];
