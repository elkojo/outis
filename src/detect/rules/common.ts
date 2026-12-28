import { iban, luhn, swissCompany, swissInsurance } from '../checks';
import { CODE, DOUBT, GUESS, KEYWORD, labelled, pattern, SHAPE, VALID, WEAK, type Rule } from './rule';

const MONTHS =
  'ledna|února|března|dubna|května|června|července|srpna|září|října|listopadu|prosince|' +
  'januára|februára|marca|apríla|mája|júna|júla|augusta|septembra|októbra|novembra|decembra';
const MONTHS_DE = 'Januar|Jänner|Jan\\.|Februar|Feber|Feb\\.|März|April|Apr\\.|Mai|Juni|Juli|August|Aug\\.|September|Sept?\\.|Oktober|Okt\\.|November|Nov\\.|Dezember|Dez\\.';
const MONTHS_ES = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre';
const MONTHS_EN = 'January|February|March|April|May|June|July|August|September|October|November|December';
export const DATE = new RegExp(
  `(?<![\\d./-])(?:\\d{1,2}\\. ?\\d{1,2}\\. ?\\d{4}|\\d{1,2}\\. ?(?:${MONTHS}|${MONTHS_DE})(?: \\d{4})?|\\d{1,2}(?:\\.?º)? de (?:${MONTHS_ES})(?:,? del? (?:año )?\\d{4})?|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{4}|` +
    `\\d{1,2}(?:st|nd|rd|th)? (?:${MONTHS_EN}),? \\d{4}|(?:${MONTHS_EN}) \\d{1,2}(?:st|nd|rd|th)?,? \\d{4})(?![\\d/-])`,
  'gu',
);

const PROFILE = /(linkedin|facebook|instagram|twitter|x|github|gitlab|t|tiktok|threads|mastodon|xing|youtube)\.(com|me|net|social)\/./iu;
const looksSecret = (v: string) => v.length >= 4 && (/[\d\p{P}\p{S}]/u.test(v) || /\p{Ll}\p{Lu}/u.test(v));
const octets = (v: string) => v.split('.').every((n) => Number(n) <= 255);

const SIGNED_IN = new RegExp(`(?<=^[^\\S\\n]*(?:Ve?|Vo|Signed (?:in|at)|Done (?:in|at)) )(\\p{Lu}\\p{L}+(?:[ -]\\p{L}+){0,3}?),? (?:dne |dňa |on )?(?=${DATE.source})`, 'gmu');
const town: Rule = (text) => [...text.matchAll(SIGNED_IN)].map((m) => ({ start: m.index, end: m.index + m[1]!.length, category: 'ADDRESS', ...KEYWORD }));

/** Formats that do not depend on a country, and English keywords. */
export const common: Rule[] = [
  pattern('EMAIL', /[\p{L}\d._%+'-]*[\p{L}\d_%+-]@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}/gu, () => SHAPE),

  pattern('ACCOUNT', /(?<![\p{L}\d])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?(?![\p{L}\d])/gu, (v) =>
    iban(v) ? VALID : /\d{8}/.test(v.replace(/\s/g, '').slice(4)) ? DOUBT : null,
  ),
  labelled('ACCOUNT', 'account(?: number| no)?|acct', /\d{2}[\d -]{4,}\d/u),
  pattern('CARD', /(?<![\d-])\d{4}([ -]?)\d{4}\1\d{4}\1\d{1,7}(?![\d-])/gu, (v, { before }) => {
    const keyword = /(kart\p{L}*|card|visa|mastercard|amex)[^\n\d]{0,20}$/iu.test(before);
    return luhn(v) ? (keyword ? VALID : SHAPE) : keyword ? DOUBT : null;
  }),

  labelled('CARD', 'exp|expiry(?: date)?|expires|expiration(?: date)?', /(?:0[1-9]|1[0-2]) ?\/ ?(?:20)?\d{2}(?![\d/])/u),

  pattern('NETWORK', /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?(?![\d.]*\d)/gu, (v, { before }) =>
    !octets(v.split('/')[0]!) || /(verz\p{L}*|version|v\.?) ?$/iu.test(before) ? null : SHAPE,
  ),
  pattern('NETWORK', /(?<![\p{L}\d:-])[\dA-Fa-f]{2}(?:([:-])[\dA-Fa-f]{2})(?:\1[\dA-Fa-f]{2}){4}(?![\p{L}\d:-])/gu, () => SHAPE),
  pattern('NETWORK', /(?<![\p{L}\d:])(?:[\dA-Fa-f]{1,4}:){2,7}(?::?[\dA-Fa-f]{1,4})(?::[\dA-Fa-f]{1,4})*(?![\p{L}\d:])/gu, (v) =>
    /[A-Fa-f]/.test(v) || v.split(':').length === 8 ? SHAPE : null,
  ),

  pattern('URL', /(?:https?:\/\/|www\.)[^\s<>"'()[\]]*[^\s<>"'()[\].,;:!?]/giu, (v) => (PROFILE.test(v) ? SHAPE : GUESS)),
  pattern('URL', /(?<![\p{L}\d./@-])(?:linkedin|facebook|instagram|github|twitter)\.com\/[^\s<>"'()[\].,;:!?]+/giu, () => SHAPE),

  pattern('SECRET', /(?<![\p{L}\d])(?:sk|pk|rk)[-_][\p{L}\d_-]{12,}|gh[opsur]_[\p{L}\d]{20,}|AKIA[A-Z\d]{16}|eyJ[\p{L}\d_-]+\.[\p{L}\d_-]+\.[\p{L}\d_-]+/gu, () => VALID),
  pattern('SECRET', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/gu, () => VALID),
  labelled(
    'SECRET',
    'hesl[oa]|password|passwd|pwd|passphrase|PIN(?: kód)?|API[ -](?:klíč|kľúč|key)|(?:access|secret)[ -](?:key|token)|token|přístupov\\p{L}+ (?:kód|klíč)|prístupov\\p{L}+ (?:kód|kľúč)',
    /[^\s,;]*[^\s,;.)]/u,
    (v, gap) => (/[:=]/.test(gap) || looksSecret(v) ? KEYWORD : null),
  ),
  labelled(
    'USERNAME',
    'uživatelsk\\p{L}+ jmén\\p{L}+|přihlašovac\\p{L}+ jmén\\p{L}+|používateľsk\\p{L}+ men\\p{L}+|prihlasovac\\p{L}+ men\\p{L}+|login|user ?name|user ?id|nick(?:name)?',
    /[\p{L}\d][\p{L}\d._@-]*[\p{L}\d]/u,
    (v, gap) => (/[:=]/.test(gap) || /[\d_.]/.test(v) ? KEYWORD : null),
  ),
  pattern('USERNAME', /(?<![\p{L}\d._@/])@[A-Za-z_][\w.]*\w/gu, () => GUESS),

  pattern('PHONE', /(?<![\p{L}\d+])(?:\+|00)[1-9]\d{0,2}[ .-]?(?:\(\d{1,4}\)[ .-]?)?\d(?:[ .-]?\d){6,11}(?!\d)/gu, () => SHAPE),
  pattern('PHONE', /(?<![\d-])(?:\(\d{3}\) ?|\d{3}-)\d{3}-\d{4}(?![\d-])/gu, () => SHAPE),
  // A box office of its own for the number of the British health service, which looks like a phone number.
  labelled('INSURANCE_ID', 'NHS', /\d{3}[ -]?\d{3}[ -]?\d{4}(?!\d)/u),
  labelled('PHONE', 'phone|telephone|mobile|cell|fax|call(?: \\p{L}+)? on|ring(?: \\p{L}+){1,3} on|by phone (?:to|on|at)', /\(?\d[\d ()./-]{6,}\d/u),

  labelled('BIRTHDATE', "born(?: on)?|date of birth|birth ?date|d\\.? ?o\\.? ?b", new RegExp(DATE.source, 'u')),
  labelled('BIRTHDATE', 'nar|narozen\\p{L}*|naroden\\p{L}*|narodil\\p{L}*(?: s[ea])?|dat[ue]m\\p{L}* narození|dátum\\p{L}* narodenia', new RegExp(DATE.source, 'u')),

  // Longer keywords first: a claim or policy is not a contract.
  labelled('INSURANCE_ID', 'national insurance|NI(?= number| no)|(?:insurance )?policy|insurance claim|claim', CODE_WITH_LETTERS()),
  labelled('DOCUMENT_ID', "passport|identity card|ID card|driving licen[cs]e|driver'?s licen[cs]e", CODE),
  labelled('CUSTOMER_ID', '(?:customer|client|employee|member(?:ship)?|staff|patient|student)(?= ?(?:id|number|no\\b|#|:))', CODE),
  labelled('CASE', '(?:case|docket|claim form)(?= (?:no|number)|:)', CODE),
  labelled('VEHICLE', 'VIN|(?:number|licen[cs]e) plate|(?:vehicle )?registration(?= (?:no|number|mark))|registration mark', /(?=[A-Z\d -]*\d)[A-Z\d]{1,4}(?:[ -]?[A-Z\d]{2,})+/u),
  labelled('VEHICLE', '(?:car|vehicle) reg(?:istration|\\.)?|reg(?:istration)? plate', /(?=[A-Z\d -]*\d)(?=[A-Z\d -]*[A-Z])[A-Z\d]{1,4}(?:[ -]?[A-Z\d]{2,})+/u),
  // British plates, such as BD51 SMR.
  pattern('VEHICLE', /(?<![\p{L}\d-])[A-Z]{2}\d{2} ?[A-Z]{3}(?![\p{L}\d-])/gu, () => GUESS),
  pattern('VEHICLE', /(?<![\p{L}\d-])(?=[A-Z\d]*[A-Z])(?=(?:[A-Z]*\d){5})[A-HJ-NPR-Z\d]{17}(?![\p{L}\d-])/gu, () => SHAPE),
  labelled('CONTRACT', '(?:agreement|contract|order|invoice|purchase order|PO|quote|ticket)(?= (?:no\\b|number|#)| ?[#:])', CODE),
  labelled('COMPANY_ID', 'company(?= (?:no|number))|company registration|registered number|CRN|registered in [\\p{L} ]+ under', /[A-Z]{0,2}\d{6,9}/u),
  labelled('TAX_ID', 'VAT(?: reg(?:istration)?)?|tax id|EIN|TIN', /(?:[A-Z]{2} ?)?\d[\d -]{6,}\d/u),
  labelled('PARCEL', 'title(?= (?:no|number))|parcel(?= (?:no|number|id))', CODE),
  // VAT numbers and personal numbers that say themselves which country they come from.
  pattern('TAX_ID', /(?<![\p{L}\d])(?:ATU ?\d{8}|DE ?\d{9}|DE \d{3} \d{3} \d{3})(?![\p{L}\d])/gu, () => SHAPE),
  pattern('COMPANY_ID', /(?<![\p{L}\d])CHE-?\d{3}\.\d{3}\.\d{3}(?![\p{L}\d])/gu, (v) => (swissCompany(v) ? VALID : SHAPE)),
  pattern('INSURANCE_ID', /(?<![\d.])756\.\d{4}\.\d{4}\.\d{2}(?![\d.]*\d)/gu, (v) => (swissInsurance(v) ? VALID : DOUBT)),
  pattern('NATIONAL_ID', /(?<![\d-])\d{3}-\d{2}-\d{4}(?![\d-])/gu, () => SHAPE),

  // A British postcode, with the town in front of it.
  pattern('ADDRESS', /(?<![\p{L}\d])(?:\p{Lu}\p{Ll}+(?:[ -]\p{Lu}\p{Ll}+){0,2},? )?[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}(?![\p{L}\d])/gu, () => SHAPE),
  // The town above the signatures: "V Kuřimi dne 28. 1. 2026", "Signed in Bath on 3 May 2026".
  town,

  // Off by default, but they keep other rules from hiding prices and ordinary dates.
  pattern('AMOUNT', /(?<![\d.,/-])\d{1,3}(?:[ .,]?\d{3})*(?:[.,]\d{1,2})?(?:,-)? ?(?:Kč|CZK|EUR|USD|GBP|CHF|€|\$|£|korun\p{L}*|[Ee]ur\p{L}*|Franken|Fr\.|pesos|soles|dólares)(?![\p{L}])/gu, () => KEYWORD),
  pattern('AMOUNT', /[£$€] ?\d+(?:[ .,]\d{3})*(?:[.,]\d{1,2})?/gu, () => KEYWORD),
  pattern('DATE', DATE, () => WEAK),
];

/** Like CODE, but spaced letter and digit groups stay together: QQ 12 34 56 C. */
function CODE_WITH_LETTERS(): RegExp {
  return /(?=[\p{L}/._-]*\d|\p{Lu}{1,3} \d)[\p{L}\d]+(?:[/._-][\p{L}\d]+)*(?: \d+(?:[/-][\p{L}\d]+)*)*(?: [A-Z](?![\p{L}]))?/u;
}
