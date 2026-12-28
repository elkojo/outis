import type { Category } from '../core/categories';
import { normalise } from '../core/normalise';
import type { Review } from '../core/review';
import type { KeyEntry } from '../core/types';
import { guessLanguage, type TextLanguage } from '../detect/language';
import { firstNameLike, surnameLike } from '../detect/names/people';
import { isCommonCapital, KEYWORDS, SENSITIVE } from './words';

/** Why a place is worth a look. Each reason has its own sentence in the interface. */
export type Reason = 'copy' | 'similar' | 'partial' | 'keyword' | 'name' | 'capital' | 'code' | 'number' | 'initials';

export interface Suggestion {
  /** Stays the same while the user works, so that a dismissed suggestion does not come back. */
  key: string;
  reason: Reason;
  text: string;
  /** Every place with the same text, offsets in the original. */
  places: { start: number; end: number }[];
  /** Best guess for the category if the user hides it. */
  category: Category;
}

const WEIGHT: Record<Reason, number> = { copy: 100, similar: 95, partial: 90, keyword: 80, name: 75, capital: 60, code: 50, number: 45, initials: 40 };
const LAW = /^ ?(?:Sb|Zb|Z\. ?z)/u;
/** Page 3, § 2079, Art. 5, 14 days, version 3.2: numbers that count or refer, not identify. */
const COUNTING = /(?:§§?|čl\.|článe?k\p{L}*|odst\.|ods\.|písm\.|bod\p{L}*|str\.|strana|verz\p{L}*|section|clause|article|art\.|page|version|step|Abs\.|Absatz|Artikel|Ziff(?:er|\.)|Seite|S\.|Buchstabe|artículo|apartado|párrafo|página|pág\.|ley(?: orgánica)?|decreto|\((?:EU|UE|ES|EÚ|EG|CE)\)(?: (?:Nr\.|č\.|n\.?º|No))?|zákon\p{L}* č\.) ?$/iu;

const TITLE = /(?<!\p{L})(?:Lic|Ing|Dra?|Mag|Sra?|Srta|Prof|Dipl)\. $/u;
const ARTICLE = /(?<!\p{L})(?:der|die|das|den|dem|des|(?:ein|kein|mein|dein|sein|ihr|unser|euer|dies|jed|jen|welch|all)(?:e[mnrs]?)?|zum|zur|im|am|ins|ans|beim|vom|aufs?|und|oder|ohne|per|pro) $/iu;

/** Rules, not the model: they look at everything that stays visible and ask whether it should. */
export function suggest(review: Review, { scanned = false, language: chosen }: { scanned?: boolean; language?: TextLanguage } = {}): Suggestion[] {
  const { text, toOriginal } = normalise(review.remaining);
  const language = chosen ?? guessLanguage(text);

  // Offsets of the places refer to the original, so the visible copy is built there and normalised once more by position.
  const state = new Uint8Array(text.length);
  const HIDDEN = 1;
  const KNOWN = 2;
  const position = new Map<number, number>();
  for (let i = 0; i < text.length; i++) position.set(toOriginal(i, i + 1)[0], i);
  const inCopy = (at: number) => {
    for (let i = at; i <= review.text.length; i++) if (position.has(i)) return position.get(i)!;
    return text.length;
  };
  // A visible place was found and left visible, by the user or by a switched off category. No need to ask again.
  for (const p of review.places) state.fill(p.hidden ? HIDDEN : KNOWN, inCopy(p.start), inCopy(p.end));
  const free = (start: number, end: number) => !state.subarray(start, end).some(Boolean);
  const hiddenIn = (start: number, end: number) => state.subarray(start, end).includes(HIDDEN);

  const found: { start: number; end: number; reason: Reason; category: Category }[] = [];
  const add = (start: number, end: number, reason: Reason, category: Category) => {
    if (end > start && free(start, end)) found.push({ start, end, reason, category });
  };

  // Still visible although the same value is hidden elsewhere. These block the download, so every one of them is listed,
  // also if a part of it was left visible on purpose.
  const { leaks, entries, session } = review.outcome();
  for (const leak of leaks) {
    let shift = 0;
    for (const tag of session.tags) if (tag.end <= leak.start) shift += tag.form.length - (tag.end - tag.start);
    const start = inCopy(leak.start + shift);
    found.push({ start, end: start + leak.text.length, reason: 'copy', category: entries[leak.entry]!.category });
  }

  // Text read from a picture: "Dvofákové" is a hidden name with one letter misread, and still tells who it is.
  if (scanned) for (const { start, end, category } of misread(text, entries)) add(start, end, 'similar', category);

  // "48 [CUSTOMER_ID_6941]"
  for (const m of text.matchAll(/\d+/gu)) {
    const [start, end] = [m.index, m.index + m[0].length];
    const digitHidden = (at: number) => state[at] === HIDDEN && /\d/.test(text[at] ?? '');
    const gap = (at: number, step: number) => (/[ /-]/.test(text[at] ?? '') ? at + step : at);
    if (digitHidden(gap(end, 1)) || (digitHidden(gap(start - 1, -1)) && !/^[.,)]/.test(text.slice(end, end + 1)) && m[0].length >= 2)) add(start, end, 'partial', 'CUSTOMER_ID');
  }

  // "[VEHICLE_4821] SMR"
  for (const m of text.matchAll(/(?<=\d ?)[A-Z]{2,3}(?![\p{L}\d])/gu)) {
    const before = text[m.index - 1] === ' ' ? m.index - 2 : m.index - 1;
    if (state[before] === HIDDEN) add(m.index, m.index + m[0].length, 'partial', 'CUSTOMER_ID');
  }

  for (const m of text.matchAll(KEYWORDS)) {
    if (!free(m.index, m.index + m[0].length)) continue;
    const from = m.index + m[0].length;
    const line = /^[^\n;,]{0,40}/u.exec(text.slice(from))![0];
    if (hiddenIn(from, from + line.length + 2)) continue;
    // Only if something follows that could be a value: a capital, a digit, or text after a colon.
    const value = /^(?:[ .:]*(?:č\. ?|number |no\.? |je |is )?)([^\n;,]*(?:\p{Lu}|\d)[^\n;,]*|(?<=:\s*)[^\n;,]+)/u.exec(line);
    if (!value || /^\P{L}*$/u.test(value[1]!.replace(/\d{2,}/g, 'x'))) continue;
    const start = from + value[0].length - value[1]!.length;
    // Not into the next sentence. A short word before the stop is an abbreviation, as in "nám. Míru".
    const word = value[1]!.replace(/(\p{L}{4,})\. \p{Lu}.*$/u, '$1').trimEnd();
    if (/^\p{Ll}/u.test(word) && !/\d|\p{Lu}/u.test(word)) continue;
    add(start, start + word.length, 'keyword', /^\D*$/.test(word) ? 'PERSON' : 'CUSTOM');
  }

  // Capitalised words. What also appears in small letters is an ordinary word.
  const small = new Set([...text.matchAll(/(?<![\p{L}\d.@/_-])\p{Ll}{4,}(?![\p{L}\d@/_]|[.-]\p{L})/gu)].map((m) => m[0].slice(0, Math.max(4, m[0].length - 3))));
  const ordinary = (word: string) => (isCommonCapital(word, language) && !surnameLike(word, language)) || (word.length >= 4 && small.has(word.toLowerCase().slice(0, Math.max(4, word.length - 3))));
  for (const m of text.matchAll(/(?<![\p{L}\d@._-])\p{Lu}[\p{L}'-]*\p{L}(?: \p{Lu}[\p{L}'-]*\p{L})*(?![\p{L}\d@])/gu)) {
    const lineBreak = text.lastIndexOf('\n', m.index) + 1;
    const lineStart = lineBreak + /^\s*/.exec(text.slice(lineBreak, m.index))![0].length;
    const lineEnd = text.indexOf('\n', m.index) < 0 ? text.length : text.indexOf('\n', m.index);
    const line = text.slice(lineStart, lineEnd);
    const heading = line === line.toUpperCase();
    const opens = !TITLE.test(text.slice(lineStart, m.index)) && /(?:^|[.!?:•*]["“”„)]*\s+|["“”„(-]\s*|^\s*(?:\d+\.)+\s*|^\s*§+ ?\d+[a-z]?\.? |^\s*\p{Lu}{1,3}\.\s*)$/u.test(text.slice(lineStart, m.index)) || m.index === lineStart;
    // German writes every noun like this. Names seldom have an article.
    const noun = language === 'de' && !opens && ARTICLE.test(text.slice(lineStart, m.index));
    let at = m.index;
    const words = m[0].split(' ').map((word) => {
      const place = { word, start: at, end: at + word.length };
      at += word.length + 1;
      return place;
    });
    // One capitalised word at the start of a sentence says nothing. Two in a row do: "Omar Haddad", "Horní Lhotka".
    if (opens && words.length === 1 && !likelyName(words[0]!.word)) continue;
    while (words.length && ordinary(words[0]!.word)) words.shift();
    while (words.length && ordinary(words.at(-1)!.word)) words.pop();
    if (!words.length) continue;
    const caps = words.every((w) => w.word === w.word.toUpperCase());
    const name = words.some((w) => likelyName(w.word));
    const shouting = heading || (line.match(/(?<!\p{L})\p{Lu}{4,}(?!\p{L})/gu)?.length ?? 0) >= 2;
    if (noun && !name && words.length === 1 && words[0]!.start === m.index) continue;
    if (caps && !name && (shouting || words.every((w) => w.word.length <= 4))) continue;
    if (opens && words.length === 1 && !name && words[0]!.start === m.index) continue;
    add(words[0]!.start, words.at(-1)!.end, name ? 'name' : 'capital', 'PERSON');
  }
  function likelyName(word: string) {
    return firstNameLike(word, language) || (surnameLike(word, language) && !/^\p{Lu}\p{Ll}+[ýáéí]$/u.test(word));
  }

  for (const m of text.matchAll(/(?<![\p{L}\d@.])(?=[\p{L}\d/_-]*\d)(?=[\p{L}\d/_-]*\p{L})[\p{L}\d]+(?:[/_-][\p{L}\d]+)*(?![\p{L}\d@])/gu)) {
    if (m[0].length < 5 || /^\d+(?:st|nd|rd|th|x|km|kg|ks|cm|mm|m2|kWh|MB|GB|let|dn[íůi])$/iu.test(m[0])) continue;
    add(m.index, m.index + m[0].length, 'code', 'CUSTOMER_ID');
  }
  // "7B4 9921", "TT 914 KL", then e-mail and network addresses, user_names.
  const shapes = [
    /(?<![\p{L}\d])(?:(?=\d*[A-Z])[A-Z\d]{2,4}[ -]\d{3,4}(?:[ -]?[A-Z]{2})?|[A-Z]{2}[ -]?\d{3}[ -]?[A-Z]{2})(?![\p{L}\d])/gu,
    // An AHV number that lost its rule, and a Spanish plate.
    /(?<![\d.])756(?:\.\d{2,4}){3}(?!\d)/gu,
    ...(language === 'es' ? [/(?<![\p{L}\d])\d{4}[ -]?[B-DF-HJ-NPR-TV-Z]{3}(?![\p{L}\d])/gu] : []),
    /[^\s<>()]+@[^\s<>()]+\.\p{L}{2,}/gu,
    /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])|(?:[\dA-F]{2}[:-]){5}[\dA-F]{2}/giu,
    /(?<![\p{L}\d])\p{L}+(?:_[\p{L}\d]+)+/gu,
  ];
  for (const shape of shapes) for (const m of text.matchAll(shape)) add(m.index, m.index + m[0].length, 'code', 'CUSTOMER_ID');
  for (const m of text.matchAll(/(?<![\p{L}\d.,/-])\d+(?:(?: ?[/-] ?| )\d+)*(?![\p{L}\d/])/gu)) {
    const digits = m[0].replace(/\D/g, '').length;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 12);
    if (digits < 5 && !(/\//.test(m[0]) && digits >= 3)) continue;
    if (LAW.test(after) || COUNTING.test(text.slice(Math.max(0, m.index - 16), m.index)) || /^ ?(?:Kč|€|EUR|Euros?|CHF|Franken|pesos|euros|soles|CZK|£|\$|%|km|kg|ks|m2|m²)/u.test(after)) continue;
    add(m.index, m.index + m[0].length, 'number', 'CUSTOMER_ID');
  }
  for (const m of text.matchAll(/(?<![\p{L}\d.])\p{Lu}\. ?\p{Lu}\.(?! ?\p{L}\.)|(?<!\p{L})(?:p|pí|sl)\. \p{Lu}\.(?!\p{L})/gu)) {
    add(m.index, m.index + m[0].length, 'initials', 'PERSON');
  }

  return group(found, text, toOriginal);
}

/** Words that differ from a word of a hidden name in one letter, or two in a long word. */
function misread(text: string, entries: KeyEntry[]): { start: number; end: number; category: Category }[] {
  const known = new Map<string, Category>();
  for (const { category, value, forms } of entries) {
    if (category !== 'PERSON' && category !== 'COMPANY') continue;
    for (const form of [value, ...forms]) for (const [word] of form.matchAll(/\p{L}{5,}/gu)) known.set(word.toLowerCase(), category);
  }
  const answers = new Map<string, Category | undefined>();
  const similarTo = (word: string) => {
    for (const [name, category] of known) if (Math.abs(name.length - word.length) <= 1 && name !== word && distance(name, word) <= (name.length >= 9 ? 2 : 1)) return category;
    return undefined;
  };
  return [...text.matchAll(/(?<![\p{L}\d])\p{Lu}[\p{L}\d]{4,}(?![\p{L}\d])/gu)].flatMap((m) => {
    const word = m[0].toLowerCase();
    if (!answers.has(word)) answers.set(word, similarTo(word));
    const category = answers.get(word);
    return category ? [{ start: m.index, end: m.index + m[0].length, category }] : [];
  });
}

/** Letters to change, add or leave out to get from one word to the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

function group(found: { start: number; end: number; reason: Reason; category: Category }[], text: string, toOriginal: (s: number, e: number) => [number, number]): Suggestion[] {
  const byText = new Map<string, Suggestion>();
  const taken: { start: number; end: number }[] = [];
  for (const f of found.sort((a, b) => WEIGHT[b.reason] - WEIGHT[a.reason] || a.start - b.start)) {
    if (taken.some((t) => t.start < f.end && t.end > f.start)) continue;
    taken.push(f);
    const value = text.slice(f.start, f.end);
    const [start, end] = toOriginal(f.start, f.end);
    const same = byText.get(value);
    if (same) same.places.push({ start, end });
    else byText.set(value, { key: value, reason: f.reason, text: value, places: [{ start, end }], category: f.category });
  }
  return [...byText.values()];
}

/** What no tool can see. Which of the lines fit depends on the file. */
export type Blind = 'pages' | 'descriptions' | 'combinations' | 'ending' | 'sensitive';
export function blindSpots(text: string, file: { pages?: unknown }): Blind[] {
  const spots: Blind[] = ['descriptions', 'combinations'];
  // In a PDF a signature can also be drawn with lines, which no count of pictures shows.
  if (file.pages) spots.unshift('pages');
  if (text.length > 6000) spots.push('ending');
  if (SENSITIVE.test(text)) spots.push('sensitive');
  return spots;
}
