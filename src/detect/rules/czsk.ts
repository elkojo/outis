import { birthNumber, companyNumber, knownBank, localAccount } from '../checks';
import { CODE, DOUBT, GUESS, KEYWORD, labelled, pattern, SHAPE, VALID, type Rule } from './rule';

const digits = (v: string) => v.replace(/\D/g, '');
const LAW = /^ ?(?:Sb|Zb|Z\. ?z)/u;
/** Optional number marker, required after words that are common in running text. */
const NR = '(?= ?(?:č\\.|číslo|čísla|:))';

/** Rules that hold in both countries: shared history, shared number formats, similar words. */
export const czsk: Rule[] = [
  pattern(
    'NATIONAL_ID',
    /(?<![\d/-])(?:\d{6} ?\/ ?\d{3,4}|\d{9,10}|\d{2} \d{2} \d{2} ?\/? ?\d{3,4})(?![\d/-])/gu,
    (v, { before, after }) => {
      if (LAW.test(after)) return null;
      const keyword = /(?:r\. ?č|rod\. ?č|RČ|rodn\p{L}+ čís\p{L}+|birth number|personal (?:id|number))[^\n\d]{0,15}$/iu.test(before);
      if (keyword) return birthNumber(v) ? VALID : DOUBT;
      if (v.includes('/')) return birthNumber(v) ? VALID : GUESS;
      return digits(v).length === 10 && birthNumber(v) ? GUESS : null;
    },
  ),
  pattern('ACCOUNT', /(?<![\d/-])(?:\d{1,6} ?- ?)?\d{2,10} ?\/ ?\d{4}(?![\d/-])/gu, (v, { before, after }) => {
    if (LAW.test(after)) return null;
    const keyword = /(?:úč[te]\p{L}*|č\. ?ú|bankovní spojení|bankové spojenie|account)[^\n\d]{0,40}$/iu.test(before);
    if (localAccount(v)) return keyword || digits(v).length >= 10 ? VALID : null;
    if (keyword) return DOUBT;
    return knownBank(v.slice(-4)) && digits(v).length >= 12 ? GUESS : null;
  }),

  labelled('COMPANY_ID', 'IČO|IČ(?! ?DPH)|identifikační číslo|identifikačné číslo', /\d{8}(?!\d)|\d{2,3} \d{2,3} \d{2,3}(?!\d)/u, (v) =>
    companyNumber(v) ? VALID : DOUBT,
  ),
  pattern('COMPANY_ID', /(?<![\p{L}\d/.,-])\d{8}(?![\d/.,-]*\d)/gu, (v) => (companyNumber(v) ? GUESS : null)),
  labelled('TAX_ID', 'DIČ|IČ ?DPH|daňové identifika\\p{L}+ číslo', /(?:(?:CZ|SK) ?)?\d{8,10}(?!\d)/u),
  pattern('TAX_ID', /(?<![\p{L}\d])(?:CZ\d{8,10}|SK\d{10})(?![\p{L}\d])/gu, () => SHAPE),

  labelled('DATABOX', 'datov\\p{L}+ schránk\\p{L}*|ID ?DS|DS|data ?box', /[a-z\d]{7}(?![\p{L}\d])/u, (v, gap) =>
    /\d/.test(v) || /:|id/i.test(gap) ? KEYWORD : null,
  ),

  pattern('PHONE', /(?<![\p{L}\d+])(?:\+|00)42[01](?:[ -]?\d{3}){3}(?!\d)/gu, () => VALID),
  pattern('PHONE', /(?<![\d/.,-]|\d )[2-79]\d{2} \d{3} \d{3}(?! ?\d|[/,]\d| (?:Kč|€|EUR|CZK|ks))/gu, (v) => (v.endsWith('000 000') ? null : GUESS)),
  pattern('PHONE', /(?<![\d/.,-]|\d )0(?:9\d{2}|[2-5]\d?)[ /]?\d{3,4} ?\d{3,4}(?! ?\d|\/)/gu, (v) => (/^\d{9,10}$/.test(digits(v)) ? GUESS : null)),
  labelled('PHONE', 'tel(?:efon\\p{L}*|efón\\p{L}*)?|mob(?:il\\p{L}*)?|gsm|fax|volej\\p{L}* na|volaj\\p{L}* na|(?:na|z) čísl[ae]', /[+(]?\d[\d ()./-]{6,}\d/u),

  labelled('INSURANCE_ID', 'číslo (?:pojištěnce|poistenca)|(?:pojistn|poistn)\\p{L}+ (?:smlouv|zmluv|událost|udalos)\\p{L}*|(?:pojistk|poistk)\\p{L}*(?= č)', CODE),
  labelled(
    'DOCUMENT_ID',
    'OP|občansk\\p{L}+ průkaz\\p{L}*|občiansk\\p{L}+ preukaz\\p{L}*|(?:cestovn\\p{L}+ )?pas[ue]?|řidičsk\\p{L}+ průkaz\\p{L}*|vodičsk\\p{L}+ preukaz\\p{L}*|čísl\\p{L} doklad\\p{L}*',
    CODE,
  ),
  labelled('CUSTOMER_ID', '(?:zákaznick|zákazníck|klientsk|osobn|zaměstnaneck|zamestnaneck|evidenčn)\\p{L}+ čísl\\p{L}(?: \\p{L}+)?|čísl\\p{L} (?:zákazní|klient|zaměstnanc|zamestnanc|člen)\\p{L}*', CODE),
  labelled('VEHICLE', 'RZ|SPZ|EČV|EVČ|registrační značk\\p{L}*|evidenčn\\p{L}+ čísl\\p{L} vozidl\\p{L}*|značk\\p{L}* RZ', /(?=[A-Z\d -]*\d)[A-Z\d]{2,3}[ -]?[A-Z\d]{3,4}(?:[ -]?[A-Z]{2})?(?![\p{L}\d])/u),
  pattern('VEHICLE', /(?<![\p{L}\d/-])(?:\d[A-Z][A-Z\d] ?\d{4}|[A-Z]{2}[ -]?\d{3} ?[A-Z]{2})(?![\p{L}\d/-])/gu, () => GUESS),

  labelled('CASE', 'sp\\. ?zn|spisov\\p{L}+ značk\\p{L}*|č\\. ?j|čj|jednací číslo|konani\\p{L} č', /\d{1,3} \p{Lu}\p{L}{0,4} \d{1,5}\/\d{4}(?:-\d+)?|(?:\p{Lu}\p{L}{0,2} )?(?=[\p{L}/._-]*\d)[\p{L}\d]+(?:[/._-][\p{L}\d]+)*/u),
  pattern('CASE', /(?<![\p{L}\d])\d{1,3} \p{Lu}\p{L}{0,4} \d{1,5}\/\d{4}(?:-\d+)?(?![\d/])/gu, () => SHAPE),

  labelled('PARCEL', 'parc(?:el\\p{L}*)?\\.?(?= ?č)|p\\. ?č|pozemk\\p{L}*(?= č)|LV|list\\p{L}* (?:vlastnictví|vlastníctva)', /(?:st\. ?)?\d+(?:\/\d+)?/u),
  labelled('PARCEL', 'k\\. ?ú|katastráln\\p{L}+ územ\\p{L}+', /\p{Lu}\p{L}+(?:[ -](?:(?:nad|pod|u|v|na|při|pri) )?\p{Lu}\p{L}+)*/u),

  labelled(
    'CONTRACT',
    `(?:smlouv|zmluv|dohod|objednávk|faktur|faktúr|dodatk|dodatek|nabídk|ponuk)\\p{L}*(?: \\p{L}+){0,5}?${NR}|variabiln\\p{L}+ symbol\\p{L}*|VS|čísl\\p{L} (?:smlouv|zmluv|objednávk|faktur|faktúr)\\p{L}*`,
    CODE,
    (v) => (/^\d$/.test(v) ? null : KEYWORD),
  ),

  // "Lipová 482/7, 679 61 Horní Lhotka"
  pattern(
    'ADDRESS',
    /(?<![\p{L}\d])(?:\p{Lu}[\p{L}.]*|\d{1,2}\.)(?: (?!č\.)[\p{L}\d.]+){0,4} (?:č\. ?p\. ?)?\d{1,4}(?:\/\d{1,4})?[a-zA-Z]?, ?(?:PSČ:? ?)?\d{3} ?\d{2} \p{Lu}\p{L}+(?:(?: - |[ -])(?:(?:nad|pod|u|v|na|při|pri) \p{Lu}\p{L}+|\p{Lu}\p{L}+|\d{1,2}(?![\d./])))*/gu,
    () => SHAPE,
  ),
  // "Na Výsluní 9, Kuřim 664 34"
  pattern('ADDRESS', /(?<=\d[a-zA-Z]?, ?)\p{Lu}\p{L}+(?:[ -]\p{Lu}\p{L}+)*,? (?:PSČ:? ?)?\d{3} \d{2}(?![\d/-]|[ .,]\d| (?:Kč|€|EUR|CZK))/gu, () => SHAPE),
  pattern('ADDRESS', /(?<![\p{L}\d]|\d )(?:PSČ:? ?)?\d{3} \d{2} \p{Lu}\p{L}+(?:[ -]\p{Lu}\p{L}+)*/gu, () => GUESS),

  pattern(
    'AUTHORITY',
    /(?<!\p{L})(?:(?:Okresn|Krajsk|Vrchn|Nejvyšš|Najvyšš|Městsk|Mestsk|Obvodn|Obecn|Ústavn|Finančn|Katastráln|Živnostensk|Úřad|Stavebn|Daňov)\p{L}* )+(?:soud|súd|úřad|úrad|práce)\p{L}*(?: (?:(?:v|ve|vo|pro|pre|na|nad|pod) )?\p{Lu}\p{L}+)*(?: \d{1,2}(?![\d./]))?/gu,
    () => KEYWORD,
  ),
];
