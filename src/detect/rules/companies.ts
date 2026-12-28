import { isCommonCapital } from '../../check/words';
import type { TextLanguage } from '../language';
import { firstNameLike } from '../names/people';
import { GUESS, SHAPE, type Rule } from './rule';

const forms = (more: string) => new RegExp(
  String.raw`,? ?(?<!\p{L})(?:${more}spol\. ?s ?r\. ?o\.|s\. ?r\. ?o\.|a\. ?s\.|k\. ?s\.|v\. ?o\. ?s\.|o\. ?p\. ?s\.|z\. ?s\.|z\. ?ú\.|o\. ?z\.|n\. ?o\.` +
    String.raw`|Ltd\.?|Limited|LLC|L\.L\.C\.|Inc\.?|Corp\.?|Corporation|PLC|plc|LLP|(?:g?GmbH|UG(?: \(haftungsbeschränkt\))?|AG) ?& ?Co\. ?(?:KGaA|KG|OHG)|g?GmbH|Ges\.? ?m\.? ?b\.? ?H\.?|AG|SE|S\.A\.|B\.V\.)(?!\p{L})`,
  'gu',
);
/** Short forms that are ordinary letters elsewhere: "5 KG", "SA" for Saturday. */
const LEGAL_FORMS: Partial<Record<TextLanguage, RegExp>> & { other: RegExp } = {
  other: forms(''),
  de: forms(String.raw`UG(?: \(haftungsbeschränkt\))?|KGaA|KG|OHG|OG|GbR|e\. ?V\.|e\. ?K\.|e\. ?U\.|eG|SA|Sàrl|`),
  es: forms(String.raw`S\. ?A\. ?(?:de C\. ?V\.|B\. ?de C\. ?V\.|U\.|C\.|S\.|A\.)|S\. ?de R\. ?L\.(?: de C\. ?V\.)?|S\. ?L\.(?: ?[UPL]\.)?|S\. ?R\. ?L\.|S\. ?C\.(?: ?[PA]\.)?|E\. ?I\. ?R\. ?L\.|C\. ?A\.|C\. ?B\.|S\. ?Coop\.|SLU|SL|SAU|SAS|SAC|SRL|SA|SpA|Ltda\.?|y C[íi]a\.?|`),
};
/** Words in front of a name that say what the company is, not what it is called. */
const ROLE =
  /^(?:Společnost\p{L}*|Spoločnosť|Spoločnost\p{L}*|Firm\p{L}*|Prodávající\p{L}*|Kupující\p{L}*|Predávajúc\p{L}*|Kupujúc\p{L}*|Zaměstnavatel\p{L}*|Zamestnávateľ\p{L}*|Objednatel\p{L}*|Objednávateľ\p{L}*|Zhotovitel\p{L}*|Dodavatel\p{L}*|Dodávateľ\p{L}*|Company|The|Between|Dear|Signed|Client|Supplier|Firma|Vermieter(?:in)?|Mieter(?:in)?|Verkäufer(?:in)?|Käufer(?:in)?|Auftraggeber(?:in)?|Auftragnehmer(?:in)?|Arbeitgeber(?:in)?|Gesellschaft|Kund(?:e|in)|Die|Der|Das|Empresa|Sociedad|Mercantil|Compañía|Vendedora?|Compradora?|Arrendadora?|Arrendataria?|Proveedora?|Cliente|La|El|Entre) /u;
/** A word of a name, or a country in brackets: "Alfa (Czech) Ltd". */
const NAME = /^(?:[\p{Lu}\d][\p{L}\d&.'+-]*|\(\p{Lu}[^()]{1,29}\))$/u;
/** Words after which a company is named, so that a small word inside the name can be told from the sentence before it. */
const NAMED = /(?:(?<!\p{L})(?:společnost\p{L}*|spoločnos\p{L}*|firm\p{L}*|podnik\p{L}*|company|firma|gesellschaft|empresa|sociedad|mercantil|dodavatel\p{L}*|dodávateľ\p{L}*|zhotovitel\p{L}*|zhotoviteľ\p{L}*|objednatel\p{L}*|objednávateľ\p{L}*)|:) *$/iu;
const LINK = /^(?:&|a|and|of|und|y|e|de|del|\+)$/u;

/** Reads backwards from the legal form: capitalised words, or a few small ones that end at a capitalised word. */
/** In Spanish "a" is no "and": "corresponde a Costa Clara, S.L." */
const LINKS: Partial<Record<TextLanguage, RegExp>> = { es: /^(?:&|y|e|de|del|la|las|los|\+)$/u };

export const companies = (language: TextLanguage): Rule => (text) => {
  const link = LINKS[language];
  const found = [];
  for (const match of text.matchAll(LEGAL_FORMS[language] ?? LEGAL_FORMS.other)) {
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
      } else if ((link ?? LINK).test(word) || (!link && /^\p{Ll}+$/u.test(word) && small < 3 && (from === words.length || small > 0))) small++;
      else break;
    }
    if (from === words.length) continue;
    // "společnost Domovní servis Morava s.r.o."
    const inner = /(?:^| )(\p{Lu}\p{L}+(?: \p{Ll}+){1,2}) $/u.exec(`${words.slice(0, from).join(' ')} `);
    if (inner && NAMED.test(line.slice(0, inner.index + inner[0].indexOf(inner[1]!)))) from -= inner[1]!.split(' ').length;
    let name = words.slice(from).join(' ');
    for (let role; (role = ROLE.exec(name)); ) name = name.slice(role[0].length);
    if (!/[\p{L}\d]{2}/u.test(name)) continue;
    // "25 KG" is a weight.
    if (language === 'de' && !/\p{L}{2}/u.test(name)) continue;
    found.push({ start: match.index - name.length, end: match.index + match[0].length, category: 'COMPANY' as const, ...SHAPE });
  }
  return found;
};

const PAIR = /(?<![\p{L}\d'-])(?<!& ?)(\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+)?) & (\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+)?)(?![\p{L}\d])/gu;
const GENERAL = /^(?:Terms|Conditions|Health|Safety|Research|Development|Sales|Marketing|Food|Drink|Beverage|Questions|Answers|Bed|Breakfast|Profit|Loss|Mergers|Acquisitions|Arts|Crafts|Design|Build|Repair|Maintenance|Parts|Labour|Labor|Training|Education|Science|Technology|Finance|Legal|Compliance|Risk|Operations|Support|Services?|Tips|Tricks|Black|White|North|South|East|West)$/iu;

/** "Marlow & Finch Carpentry". Two first names are a couple, two ordinary words a heading. */
export const partners: Rule = (text) =>
  [...text.matchAll(PAIR)].flatMap((m) => {
    const sides = [m[1]!, m[2]!].map((side) => side.split(' '));
    const ordinary = (word: string) => GENERAL.test(word) || isCommonCapital(word);
    if (sides.some((side) => side.every(ordinary)) || sides.every((side) => firstNameLike(side[0]!, 'en'))) return [];
    return [{ start: m.index, end: m.index + m[0].length, category: 'COMPANY' as const, ...GUESS }];
  });

/** "Pemberton Holdings" says what it is without a legal form. */
export const holdings: Rule = (text) =>
  [...text.matchAll(/(?<![\p{L}\d])(?:\p{Lu}[\p{L}'-]+ ){1,3}(?:Holdings?|Enterprises|Industries)(?![\p{L}\d])/gu)].flatMap((m) =>
    m[0].split(' ').slice(0, -1).every((word) => isCommonCapital(word)) ? [] : [{ start: m.index, end: m.index + m[0].length, category: 'COMPANY' as const, ...SHAPE }]);
