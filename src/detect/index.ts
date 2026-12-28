import { CATEGORIES, type Category } from '../core/categories';
import { isCommonCapital } from '../check/words';
import { isDistinctive } from '../core/document';
import { normalise } from '../core/normalise';
import type { Entity, Occurrence } from '../core/types';
import { luhn } from './checks';
import { guessLanguage, type TextLanguage } from './language';
import { merge, widen } from './merge';
import type { DetectWithModel, ModelSpan } from './model';
import { firstNameLike, formsToSearch, genderHint, linkPeople, surnameLike, trimName, type LinkedPerson } from './names/people';
import { common } from './rules/common';
import { companies, holdings, partners } from './rules/companies';
import { czsk } from './rules/czsk';
import { german } from './rules/german';
import { spanish } from './rules/spanish';
import { GUESS, MODEL, SHAPE, type Candidate, type Rule } from './rules/rule';

export interface Detection {
  language: TextLanguage;
  entities: Entity[];
  /** Of all categories, also those that are off by default. Sorted, never overlapping, offsets in the original text. */
  occurrences: Occurrence[];
}

export interface DetectOptions {
  model: DetectWithModel;
  /** Chosen by the user. Without it, the text decides. */
  language?: TextLanguage;
  /** Words the user wants hidden everywhere. */
  custom?: string[];
  /** A line break is always the end of a paragraph or cell, as in Word. Without it, a name may go on in the next line. */
  hardBreaks?: boolean;
}

const RULES: Rule[] = [...common, partners, holdings];
/** The Czech and Slovak rules also run on English and unknown texts, because documents from both countries come in every language. */
const rulesFor = (language: TextLanguage): Rule[] => [...RULES, companies(language), ...(language === 'de' ? german : language === 'es' ? spanish : czsk)];

export async function detect(original: string, { model, language: chosen, custom = [], hardBreaks = false }: DetectOptions): Promise<Detection> {
  const { text, toOriginal } = normalise(original);
  const language = chosen ?? guessLanguage(text);

  const candidates = [
    ...custom.flatMap((word) => search(text, word).map((r) => ({ ...r, category: 'CUSTOM' as const, trust: 9, uncertain: false }))),
    ...rulesFor(language).flatMap((rule) => rule(text)),
    ...(await model(text))
      .flatMap((span) => (hardBreaks ? splitAtBreaks(text, span) : splitPeople(text, span)))
      .map((span) => fromModel(text, span))
      .map((c) => withoutListNumber(text, c))
      .filter((c) => !isReference(text, c) && !isOrdinary(text, c, language) && !isLabel(text.slice(c.start, c.end), c.category)),
    ...names(text, language),
  ];
  const all = alike(text, peopleNotCompanies(text, language, widen(text, merge(text, candidates)).map((c) => refine(text, c))));
  // Dates, amounts and offices stay visible by default, so they must not keep a name inside them from being hidden.
  const [found, content] = [all.filter((c) => CATEGORIES[c.category].on), all.filter((c) => !CATEGORIES[c.category].on)];

  const people = findPeople(text, language, found);
  const others = groupOthers(text, found.filter((c) => c.category !== 'PERSON'), people.places);
  const extra = groupOthers(text, content, [...people.places, ...others.places]);

  const entities = [...people.linked.map((p) => p.entity), ...others.entities, ...extra.entities];
  const places = [
    ...people.linked.flatMap((p, entity) =>
      p.mentions.map((m) => ({ ...people.places[m]!, entity, uncertain: people.places[m]!.uncertain || p.ambiguous || p.entity.valueUncertain })),
    ),
    ...others.places.map((p) => ({ ...p, entity: p.entity + people.linked.length })),
    ...extra.places.map((p) => ({ ...p, entity: p.entity + people.linked.length + others.entities.length })),
  ];
  const occurrences = places
    .map(({ start, end, entity, uncertain }) => {
      const [from, to] = toOriginal(start, end);
      return { start: from, end: to, entity, uncertain };
    })
    .sort((a, b) => a.start - b.start);
  return { language, entities, occurrences };
}

interface Place {
  start: number;
  end: number;
  uncertain: boolean;
}

/** Remembers which characters are already hidden. */
class Coverage {
  private readonly hidden: Uint8Array;
  constructor(length: number, places: { start: number; end: number }[]) {
    this.hidden = new Uint8Array(length);
    places.forEach((p) => this.add(p));
  }
  add({ start, end }: { start: number; end: number }) {
    this.hidden.fill(1, start, end);
  }
  isFree(start: number, end: number) {
    return !this.hidden.subarray(start, end).includes(1);
  }
}

const OFFICE = /(?<!\p{L})(?:soud|súd|úřad|úrad|ministerstv|polici|polícia|správ[ay] (?:sociáln|daň)|\p{L}*gericht|\p{L}{3,}amt(?!\p{L})|\p{L}*behörde|ministerium|polizei|juzgado|tribunal|ministerio|ayuntamiento|agencia tributaria|audiencia|policía|fiscalía|seguridad social|court|ministry|police|council|tribunal|HMRC|IRS)/iu;

function fromModel(text: string, { start, end, label }: ModelSpan): Candidate {
  const value = text.slice(start, end);
  const category = ((): Category => {
    switch (label.replace(/_L2$/, '')) {
      case 'PERSON': return 'PERSON';
      case 'EMAIL': return 'EMAIL';
      case 'PHONE': return 'PHONE';
      case 'ADDRESS': return 'ADDRESS';
      case 'FINANCIAL': return luhn(value) ? 'CARD' : 'ACCOUNT';
      case 'ORG': return OFFICE.test(value) ? 'AUTHORITY' : 'COMPANY';
      case 'USERNAME': return 'USERNAME';
      case 'URL': return 'URL';
      case 'DATE_OF_BIRTH': return 'BIRTHDATE';
      case 'SECRET': return 'SECRET';
      default: return 'CUSTOMER_ID';
    }
  })();
  return { start, end, category, ...MODEL };
}

const LABELS = /^(?:IDs?|IČO?|DIČ|IČ DPH|RČ|OP|PSČ|VAT|TIN|SSN|DOB|IBAN|BIC|SWIFT|AHV|UID|USt|HRB|BLZ|IVA|DNI|NIE|NIF|CIF|RUT|RFC|RUC|NIT|CUIT|CUIL|CURP|CLABE|CBU|Ley)$/u;
/** Headings of a table. */
const QUESTION = /^(?:Who|Whom|Whose|What|When|Where|Why|How|Kdo|Kto|Kdy|Kedy|Kde|Proč|Prečo)$/u;
/** The model sometimes takes the label for the value: "LV", "OP", "IČO". */
const isLabel = (value: string, category: Category) =>
  LABELS.test(value) || QUESTION.test(value) || category !== 'PERSON' && category !== 'COMPANY' && category !== 'SECRET' && !/\d/.test(value) && value.replace(/[^\p{L}]/gu, '').length <= 3;

/** "8010 Graz\n\n1. Herr Ladstätter": the number of the next paragraph is not a part of the value. */
const withoutListNumber = (text: string, c: Candidate): Candidate => {
  const number = /\s*\n\s*\d{1,2}[.)]?$/u.exec(text.slice(c.start, c.end));
  return number && /^[.)]?\s/.test(text.slice(c.end, c.end + 2)) && /[.)]\s?$/.test(text.slice(c.end - 1, c.end + 1)) ? { ...c, end: c.start + number.index } : c;
};
/** The number of a paragraph, or of a law: "Ley 7/1998". */
const isReference = (text: string, { start, end }: Candidate) =>
  (/^\d{1,2}[.)]?$/.test(text.slice(start, end)) && /(?:^|\n)[^\S\n]*$/u.test(text.slice(0, start)) && /^[.)]\s/.test(text.slice(/[.)]/.test(text[end - 1]!) ? end - 1 : end, end + 2))) ||
  (/^\d{1,4}\/\d{2,4}$/.test(text.slice(start, end)) && /(?:Ley(?: Orgánica)?|Decreto(?:-ley| Legislativo)?|Orden|\((?:EU|UE|ES|EÚ|EG|CE)\))(?: (?:Nr\.|n\.?º|núm\.))? $/u.test(text.slice(Math.max(0, start - 40), start)));

/** "Článek II", "Artikel 5": a heading, whatever the model takes it for. */
const HEADING = /^(?:Článe?k|Článok|Čl\.|Oddíl|Příloha|Príloha|Bod|Article|Section|Clause|Schedule|Annex|Appendix|Artikel|Abschnitt|Anlage|Anhang|Ziffer|Artículo|Cláusula|Anexo|Apartado|Capítulo) (?:[IVXLC]+|\d{1,3})\.?$/iu;
/**
 * "kupující", "Zhotoviteľ": the role in a contract is no name. A miss is worse than an extra tag, and nothing would point to
 * this one. So the text has to show that it is an ordinary word: the same word with a small letter, or a colon behind it ("Kupující:").
 * English has too many surnames among its words (Price, Law), so there it stays hidden.
 */
const isOrdinary = (text: string, { start, end, category }: Candidate, language: TextLanguage) => {
  const value = text.slice(start, end);
  const words = value.match(/[\p{L}\d]+/gu) ?? [];
  const small = new Set(text.match(/(?<![\p{L}\d])\p{Ll}+(?![\p{L}\d])/gu));
  const plain = text.includes(`${value}:`) || words.every((word) => small.has(word.toLowerCase()));
  return HEADING.test(value) || (category === 'PERSON' && language !== 'en' && language !== 'other' && plain && genderHint(text.slice(Math.max(0, start - 30), start)) === null &&
    words.every((word) => isCommonCapital(word, language) && !surnameLike(word, language) && !firstNameLike(word, language)));
};

/** The model joins a name and the street below it. Each line stands for itself, and "Lipová 482/7" is no person. */
function splitAtBreaks(text: string, span: ModelSpan): ModelSpan[] {
  if (!span.label.startsWith('PERSON')) return [span];
  let start = span.start;
  return text.slice(span.start, span.end).split('\n').flatMap((part, i) => {
    const piece = { ...span, start, end: start + part.length };
    start = piece.end + 1;
    if (!part.trim()) return [];
    if (i > 0 && /^ \d/.test(text.slice(piece.end, piece.end + 2))) return [{ ...piece, label: 'ADDRESS' }];
    return splitPeople(text, piece);
  });
}

/** The model joins neighbours: a greeting and the first line, or two signatures. A name over two lines stays whole. */
function splitPeople(text: string, span: ModelSpan): ModelSpan[] {
  if (!span.label.startsWith('PERSON')) return [span];
  const value = text.slice(span.start, span.end);
  const words = (part: string) => part.match(/\p{L}{2,}/gu)?.length ?? 0;
  for (const gap of value.matchAll(/\s*,\s+|\s*\n\s*/gu)) {
    const [left, right] = [value.slice(0, gap.index), value.slice(gap.index + gap[0].length)];
    const separate = /,\s*\n|\n\s*\n/u.test(gap[0]) || (words(left) >= 2 && words(right) >= 2);
    if (!separate || !left || !right) continue;
    return [{ ...span, end: span.start + left.length }, ...splitPeople(text, { ...span, start: span.end - right.length })];
  }
  return [span];
}

const SEAT = /(?:sídl\p{L}*|registered office|míst\p{L}* podnikání|miest\p{L}* podnikania|place of business|Sitz|Geschäftsanschrift|domicilio social|sede)[^\n]{0,20}$/iu;
const AFTER_COMPANY = /(?:r\. ?o\.|a\. ?s\.|Ltd\.?|Limited|LLC|Inc\.?|GmbH|KG|AG|S\. ?L\.(?:U\.)?|S\. ?A\.(?:S\.)?),?[ ,]*\n?$/u;

/** Tells the seat of a company from the home of a person. */
function refine(text: string, c: Candidate): Candidate {
  if (c.category !== 'ADDRESS') return c;
  const before = text.slice(Math.max(0, c.start - 60), c.start);
  return SEAT.test(before) || AFTER_COMPANY.test(before) ? { ...c, category: 'COMPANY_ADDRESS' } : c;
}

const LIVES = /^,? (?:trvale )?(?:bytem|bytom|nar\.|narozen|naroden|wohnhaft|geb\.|geboren|con domicilio|domiciliad|nacid|residing|born)/u;

/** "Okafor's previous employer": a single word the model calls a company is a person if a full name contains it. */
function peopleNotCompanies(text: string, language: TextLanguage, all: Candidate[]): Candidate[] {
  // "Käuferin: Gerlinde Steinhilber": a first name and one more word, without a legal form.
  const fullName = (value: string) => /^\p{Lu}[\p{L}'-]+ \p{Lu}[\p{L}'-]+$/u.test(value) && (language === 'de' || language === 'es') && firstNameLike(value.split(' ')[0]!, language) && !isCommonCapital(value.split(' ')[1]!, language);
  const found = all.map((c) => (c.category === 'COMPANY' && fullName(text.slice(c.start, c.end)) ? { ...c, category: 'PERSON' as const } : c));
  const names = new Set(found.filter((c) => c.category === 'PERSON').map((c) => text.slice(c.start, c.end).split(/\s+/)).filter((words) => words.length > 1).flat());
  // "JOAQUÍN PEÑALVER SOTO" below a contract, whose first lines have the name in small letters.
  const lower = new Set([...names].map((word) => word.toLowerCase()));
  const signature = (value: string) => value === value.toUpperCase() && /\p{L}{2}/u.test(value) && value.toLowerCase().split(/\s+/).every((word) => lower.has(word));
  // "Želmíra Belanská, bytom Školská 9": a place without a number in front of an address is the person who lives there.
  const resident = new Set(found.filter((c) => c.category === 'ADDRESS' && !/\d/.test(text.slice(c.start, c.end)) && LIVES.test(text.slice(c.end, c.end + 30))).map((c) => text.slice(c.start, c.end)));
  const people = found.map((c) => (c.category === 'ADDRESS' && (resident.has(text.slice(c.start, c.end)) || (names.has(text.slice(c.start, c.end)) && firstNameLike(/(\p{L}+) $/u.exec(text.slice(Math.max(0, c.start - 30), c.start))?.[1] ?? '', language))) ? { ...c, category: 'PERSON' as const } : c)).map((c) => (c.category === 'COMPANY' && (names.has(text.slice(c.start, c.end).replace(/'s?$/u, '')) || signature(text.slice(c.start, c.end))) ? { ...c, category: 'PERSON' as const } : c));
  // The same name can arrive in two pieces.
  return people.reduce<Candidate[]>((joined, c) => {
    const last = joined.at(-1);
    const [left, right] = last ? [text.slice(last.start, last.end), text.slice(c.start, c.end)] : ['', ''];
    if (last?.category === 'PERSON' && c.category === 'PERSON' && c.start === last.end + 1 && text[last.end] === ' ' && signature(left) && signature(right)) last.end = c.end;
    else joined.push({ ...c });
    return joined;
  }, []);
}

/**
 * The model finds some numbers of a kind and misses others: "parcel 13360", but not "parcel 61912". What stands after the
 * same word and is equally long gets the same treatment.
 */
function alike(text: string, found: Candidate[]): Candidate[] {
  const kinds = new Map<string, Candidate[]>();
  for (const c of found) {
    const value = text.slice(c.start, c.end);
    const word = /(?<!\p{L})(\p{L}{3,}) $/u.exec(text.slice(Math.max(0, c.start - 30), c.start))?.[1];
    if (!CATEGORIES[c.category].on || !word || !/^\d{4,}$/.test(value)) continue;
    const kind = `${word} ${value.length}`;
    kinds.get(kind)?.push(c) ?? kinds.set(kind, [c]);
  }
  const covered = new Coverage(text.length, found);
  const added: Candidate[] = [];
  for (const [kind, examples] of kinds) {
    // One hit can be a slip of the model, two are a pattern.
    if (new Set(examples.map((c) => text.slice(c.start, c.end))).size < 2) continue;
    const [word, length] = kind.split(' ');
    for (const m of text.matchAll(new RegExp(`(?<=(?<!\\p{L})${word} )\\d{${length}}(?![\\p{L}\\d.,/-]*\\d)`, 'gu'))) {
      const place = { start: m.index, end: m.index + m[0].length };
      if (covered.isFree(place.start, place.end)) added.push({ ...place, category: examples[0]!.category, ...MODEL });
    }
  }
  return [...found, ...added].sort((a, b) => a.start - b.start);
}

const WORD = /(?<![\p{L}\d@._-])\p{Lu}[\p{L}'-]*\p{L}(?![\p{L}\d@])/gu;
const startsSentence = (text: string, at: number) => /(?:^|[.!?:]["“”)]*\s+|\n\s*|^[-*•]\s*)$/u.test(text.slice(Math.max(0, at - 6), at)) || at === 0;

/** Names our own lists can see without the model: "Jan Vrzal", "paní Vrzalová", "jednal Novák". */
function names(text: string, language: TextLanguage): Candidate[] {
  const found: Candidate[] = [];
  const words = [...text.matchAll(WORD)].filter((m) => !LABELS.test(m[0])).map((m) => ({ word: m[0], start: m.index, end: m.index + m[0].length }));
  words.forEach(({ word, start, end }, i) => {
    const next = words[i + 1];
    // "036 01 Martin", and "Zhotoviteľ" on the next line: the town is no first name of the contractor.
    const follows = next && /^\s$/u.test(text.slice(end, next.start)) && !((language === 'de' || language === 'es' || text[end] === '\n') && isCommonCapital(next.word, language) && !surnameLike(next.word, language));
    // "Frau Vermieterin", "Señor Juez": the word behind the title is not always a name.
    const office = (language === 'de' || language === 'es') && isCommonCapital(word, language);
    const titled = !office && genderHint(text.slice(Math.max(0, start - 30), start)) !== null;
    if (firstNameLike(word, language)) {
      if (follows && (firstNameLike(next.word, language) || surnameLike(next.word, language))) found.push({ start, end: next.end, category: 'PERSON', ...SHAPE });
      else if (titled || !startsSentence(text, start)) found.push({ start, end: follows ? next.end : end, category: 'PERSON', ...GUESS, trust: 1 });
    } else if (titled) found.push({ start, end, category: 'PERSON', ...SHAPE, trust: 1 });
    else if (surnameLike(word, language) && (!startsSentence(text, start) || !/[ýáéí]$/u.test(word))) found.push({ start, end, category: 'PERSON', ...GUESS, trust: 1 });
  });
  return found;
}

function findPeople(text: string, language: TextLanguage, found: Candidate[]): { linked: LinkedPerson[]; places: Place[] } {
  const places: Place[] = found
    .filter((c) => c.category === 'PERSON')
    .map(({ start, end, uncertain }) => {
      const [from, to] = trimName(text.slice(start, end));
      return { start: start + from, end: start + to, uncertain };
    })
    .filter(({ start, end }) => /\p{L}{2}/u.test(text.slice(start, end)));
  const covered = new Coverage(text.length, [...found.filter((c) => c.category !== 'PERSON'), ...places]);
  const extend = (place: Place) => {
    const left = /(?<![\p{L}\d])(\p{Lu}[\p{L}'-]*\p{L}|\p{Lu}\.)\s$/u.exec(text.slice(Math.max(0, place.start - 30), place.start));
    if (!left || !(left[1]!.endsWith('.') ? !/\s/.test(text.slice(place.start, place.end)) : firstNameLike(left[1]!, language))) return;
    const start = place.start - left[0].length;
    if (!covered.isFree(start, place.start)) return;
    place.start = start;
    covered.add(place);
  };
  places.forEach(extend);
  // "Baltasar Arizmendi" is only a part of "Baltasar Arizmendi Coll".
  if (language === 'es') for (const place of places) {
    const right = /^ (?:(?:de la|de los|de|del|y) )?(\p{Lu}[\p{L}'-]*\p{L})(?![\p{L}\d@])/u.exec(text.slice(place.end, place.end + 40));
    const words = text.slice(place.start, place.end).split(/\s+/).length;
    if (!right || words < 2 || words > 4 || isCommonCapital(right[1]!, language) || !covered.isFree(place.end, place.end + right[0].length)) continue;
    place.end += right[0].length;
    covered.add(place);
  }

  const link = () =>
    linkPeople(
      places.map(({ start, end }) => ({ text: text.slice(start, end), hint: genderHint(text.slice(Math.max(0, start - 30), start)) })),
      text,
      language,
    );

  // Known people are searched in the whole text. The new places are linked like all others, so "Novák" stays ambiguous
  // when there are two of them.
  // A new place can bring a new form of the name, so this goes on until nothing is added.
  for (let linked = link(); ; ) {
    const before = places.length;
    for (const { entity } of linked) {
      const { full, surname } = formsToSearch(entity, language);
      for (const form of [...full, ...surname]) {
        for (const { start, end } of [...search(text, form), ...search(text, form.toUpperCase())]) {
          if (!covered.isFree(start, end)) continue;
          const place = { start, end, uncertain: false };
          places.push(place);
          covered.add(place);
          extend(place);
        }
      }
    }
    if (places.length === before) return { linked, places };
    linked = link();
  }
}

/** The same value written in another way gets the same tag. */
function canonical(category: Category, value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim().toLowerCase();
  switch (category) {
    case 'PHONE': return flat.replace(/\D/g, '').slice(-9);
    case 'COMPANY': return companyName(value).toLowerCase();
    case 'ADDRESS': case 'COMPANY_ADDRESS': case 'AUTHORITY': case 'CUSTOM': case 'SECRET': return flat;
    default: return flat.replace(/[\s-]/g, '');
  }
}
const companyName = (value: string) =>
  value.replace(/,?\s*(?:spol\. ?s ?r\. ?o\.|s\. ?r\. ?o\.|[akzo]\. ?[sz]\.|v\. ?o\. ?s\.|o\. ?p\. ?s\.|z\. ?ú\.|n\. ?o\.|Ltd\.?|Limited|LLC|Inc\.?|Corp\.?|PLC|LLP|(?:g?GmbH|UG|AG) ?& ?Co\. ?(?:KGaA|KG|OHG)|g?GmbH|UG(?: \(haftungsbeschränkt\))?|KGaA|KG|OHG|OG|GbR|e\. ?[VKU]\.|AG|SE|S\. ?A\. ?(?:B\. ?)?(?:de C\. ?V\.|[UCSA]\.)?|S\. ?de R\. ?L\.(?: de C\. ?V\.)?|S\. ?L\.(?: ?[UPL]\.)?|S\. ?R\. ?L\.|E\. ?I\. ?R\. ?L\.|SLU?|SAS|SAC|SRL|SA|Ltda\.?)$/iu, '').trim();

function groupOthers(text: string, found: Candidate[], taken: Place[]) {
  const entities: Entity[] = [];
  const places: (Place & { entity: number })[] = [];
  const byValue = new Map<string, number>();
  const before = new Coverage(text.length, taken);
  for (const { start, end, category, uncertain } of found) {
    if (!before.isFree(start, end)) continue;
    const value = text.slice(start, end).replace(/[^\S\n]+/g, ' ');
    const key = canonical(category, value);
    // One real number, one tag, even if two rules disagree on what it is.
    const id = key.replace(/\D/g, '').length >= 6 ? key : `${category} ${key}`;
    let entity = byValue.get(id);
    if (entity === undefined) {
      entity = entities.push({ category, value, forms: [], valueUncertain: false }) - 1;
      byValue.set(id, entity);
    } else if (value !== entities[entity]!.value && !entities[entity]!.forms.includes(value)) entities[entity]!.forms.push(value);
    places.push({ start, end, uncertain, entity });
  }

  const covered = new Coverage(text.length, [...taken, ...places]);
  entities.forEach((entity, index) => {
    const wanted = new Set([entity.value, ...entity.forms, ...(entity.category === 'COMPANY' ? [companyName(entity.value)] : [])]);
    for (const value of wanted) {
      if (!isDistinctive(value)) continue;
      for (const { start, end } of [...search(text, value), ...search(text, value.toUpperCase())]) {
        if (!covered.isFree(start, end)) continue;
        covered.add({ start, end });
        const form = text.slice(start, end);
        if (form !== entity.value && !entity.forms.includes(form)) entity.forms.push(form);
        places.push({ start, end, uncertain: CATEGORIES[entity.category].group === 'references', entity: index });
      }
    }
  });
  return { entities, places };
}

export interface Found {
  /** Base form for the key. */
  value: string;
  /** Every place it occurs in, in all its forms. */
  places: { start: number; end: number }[];
}

/** For a word the user hides by hand: its base form and all places, offsets in the original text. */
export function findEverywhere(original: string, value: string, category: Category, chosen?: TextLanguage): Found {
  const { text, toOriginal } = normalise(original);
  const wanted = normalise(value).text.replace(/\s+/g, ' ').trim();
  const language = chosen ?? guessLanguage(text);
  let base = wanted;
  let forms = [wanted, wanted.toUpperCase()];
  if (category === 'PERSON' && /^\p{Lu}/u.test(wanted)) {
    const [person] = linkPeople([{ text: wanted, hint: null }], text, language);
    base = person!.entity.value;
    const { full, surname } = formsToSearch(person!.entity, language);
    // Longest first, so that "Jan Novák" is one place and not a visible "Jan" with a hidden "Novák".
    forms = [...full, ...surname, wanted].flatMap((f) => [f, f.toUpperCase()]).sort((a, b) => b.length - a.length);
  } else if (category === 'COMPANY') forms.push(companyName(wanted));
  const covered = new Coverage(text.length, []);
  const places: Found['places'] = [];
  for (const form of new Set(forms)) {
    for (const place of form ? search(text, form) : []) {
      if (!covered.isFree(place.start, place.end)) continue;
      covered.add(place);
      const [start, end] = toOriginal(place.start, place.end);
      places.push({ start, end });
    }
  }
  return { value: base, places: places.sort((a, b) => a.start - b.start) };
}

/** Finds a value as a whole word. Long numbers are found in any spacing. */
function search(text: string, value: string): { start: number; end: number }[] {
  const quote = (s: string) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  const number = value.replace(/\D/g, '').length >= 6 && !/\p{L}{3}/u.test(value);
  const body = number ? [...value.replace(/[\s]/g, '')].map(quote).join('[ ]?') : value.trim().split(/\s+/).map(quote).join('\\s+');
  return [...text.matchAll(new RegExp(`(?<![\\p{L}\\d])${body}(?![\\p{L}\\d])`, 'gu'))].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}
