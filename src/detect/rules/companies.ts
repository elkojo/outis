import { SHAPE, type Rule } from './rule';

const LEGAL_FORM = new RegExp(
  String.raw`,? ?(?<!\p{L})(?:spol\. ?s ?r\. ?o\.|s\. ?r\. ?o\.|a\. ?s\.|k\. ?s\.|v\. ?o\. ?s\.|o\. ?p\. ?s\.|z\. ?s\.|z\. ?ú\.|o\. ?z\.|n\. ?o\.` +
    String.raw`|Ltd\.?|Limited|LLC|L\.L\.C\.|Inc\.?|Corp\.?|Corporation|PLC|plc|LLP|GmbH|AG|SE|S\.A\.|B\.V\.)(?!\p{L})`,
  'gu',
);
/** Words in front of a name that say what the company is, not what it is called. */
const ROLE =
  /^(?:Společnost\p{L}*|Spoločnosť|Spoločnost\p{L}*|Firm\p{L}*|Prodávající\p{L}*|Kupující\p{L}*|Predávajúc\p{L}*|Kupujúc\p{L}*|Zaměstnavatel\p{L}*|Zamestnávateľ\p{L}*|Objednatel\p{L}*|Objednávateľ\p{L}*|Zhotovitel\p{L}*|Dodavatel\p{L}*|Dodávateľ\p{L}*|Company|The|Between|Dear|Signed|Client|Supplier) /u;
/** A word of a name, or a country in brackets: "Alfa (Czech) Ltd". */
const NAME = /^(?:[\p{Lu}\d][\p{L}\d&.'+-]*|\(\p{Lu}[^()]{1,29}\))$/u;
const LINK = /^(?:&|a|and|of|und|\+)$/u;

/** Reads backwards from the legal form: capitalised words, or a few small ones that end at a capitalised word. */
export const companies: Rule = (text) => {
  const found = [];
  for (const match of text.matchAll(LEGAL_FORM)) {
    // The line up to here, or what follows an open bracket: "Jan Novák (Alfa Stavby s.r.o.)".
    const line = /(?:[^()\n]|\([^()\n]*\))*$/u.exec(text.slice(Math.max(0, match.index - 200), match.index))![0];
    // What stands in closed brackets stays together.
    const words = line.split(/ (?![^(]*\))/u);
    let from = words.length;
    let small = 0;
    for (let i = words.length - 1; i >= 0 && words.length - i <= 8; i--) {
      const word = words[i]!;
      if (NAME.test(word)) {
        // A capitalised word that ends a sentence is not part of the name.
        if (from < words.length && /\p{Ll}{2,}\.$/u.test(word)) break;
        from = i;
        small = 0;
      } else if (LINK.test(word) || (/^\p{Ll}+$/u.test(word) && small < 3 && (from === words.length || small > 0))) small++;
      else break;
    }
    if (from === words.length) continue;
    let name = words.slice(from).join(' ');
    for (let role; (role = ROLE.exec(name)); ) name = name.slice(role[0].length);
    if (!/[\p{L}\d]{2}/u.test(name)) continue;
    found.push({ start: match.index - name.length, end: match.index + match[0].length, category: 'COMPANY' as const, ...SHAPE });
  }
  return found;
};
