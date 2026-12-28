import type { Entity } from '../../core/types';
import { declines, type TextLanguage } from '../language';
import { baseForms, decline, type Case, type Gender } from './decline';
import { ENGLISH, FEMALE, GERMAN_FEMALE, GERMAN_MALE, MALE, MALE_SHORT, SPANISH_FEMALE, SPANISH_MALE, SURNAMES } from './lists';
import { linkSpanish, spanishForms } from './spanish';

export interface Mention {
  /** Text of the mention in the normalised copy, without titles. */
  text: string;
  /** Gender from "pan", "paní", "Ms" and the like in front of it. */
  hint: Gender | null;
}

interface Reading {
  first: string | null;
  last: string | null;
  gender: Gender;
  score: number;
}

interface Person {
  mentions: number[];
  readings: Reading[];
  /** Middle parts, kept as found. */
  middle: string[];
  /** Fits more than one person, so it stays alone. */
  ambiguous: boolean;
}

export interface LinkedPerson {
  entity: Entity;
  mentions: number[];
  ambiguous: boolean;
}

export const TITLES =
  /^(?:(?:pan[aeu]?|panem|panovi|paní|pán[aeu]?|pánom|pánovi|pani|paniou|slečn\p{L}+|Ing|Mgr|JUDr|MUDr|MVDr|Bc|BcA|PhDr|RNDr|PaedDr|ThDr|doc|prof|Mr|Mrs|Ms|Miss|Dr|Prof|Sir|Herrn?|Frau|Fräulein|Familie|Dipl|Mag|DI|Univ|med|jur|rer|nat|phil|señor(?:a|ita)?|Sra|Srta|Sr|don|doña|D|D\.?ª|Dª|Dña|Dra|Lic|Licda|Abg|Arq)(?:\.|(?![\p{L}]))[ ,]*(?:arch\.? )?|Dipl\.-\p{L}+\.? )+/iu;
const DEGREES = /,? (?:Ph\.? ?D|CSc|DrSc|MBA|LL\.M|DiS|BSc|MSc|MA|BA|Jr|Sr|Esq)\.?$/u;

export function genderHint(before: string): Gender | null {
  if (/(?:^|[^\p{L}])(?:paní|pani|paniou|slečn\p{L}+|Mrs|Ms|Miss|Frau|Fräulein|señora|señorita|doña|Sra|Srta|Dña|Dª|D\.ª|doctora|Dra)\.? *(?:\p{L}+\. *)*$/iu.test(before)) return 'f';
  if (/(?:^|[^\p{L}])(?:pan|pan[aeu]|panem|panovi|pán|pán[aeu]|pánom|pánovi|Mr|Sir|Herrn?|señor|don|Sr|doctor)\.? *(?:\p{L}+\. *)*$/iu.test(before)) return 'm';
  return null;
}

/** Cuts titles, degrees and an English possessive from the edges. Returns offsets inside `text`. */
export function trimName(text: string): [number, number] {
  const start = TITLES.exec(text)?.[0].length ?? 0;
  let end = text.length;
  for (let shorter = true; shorter; ) {
    const rest = text.slice(start, end);
    const cut = /(?:'s|')$/u.exec(rest) ?? DEGREES.exec(rest) ?? /[\s,;:]+$/u.exec(rest) ?? (/\p{L}{2,}\.$/u.test(rest) ? /\.$/u.exec(rest) : null);
    if (cut) end -= cut[0].length;
    shorter = cut !== null;
  }
  return start < end ? [start, end] : [0, text.length];
}

const capitals = (word: string) => /\p{L}{2}/u.test(word) && word === word.toUpperCase();
const titleCase = (word: string) => word.replace(/\p{L}+/gu, (w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase());
const tokens = (text: string) => text.split(/\s+/).map((t) => (capitals(t) ? titleCase(t) : t));
const isInitial = (token: string) => /^\p{Lu}\.$/u.test(token);

/** Holzapfels, Großkreutz', and nothing for a name that already is a genitive. */
export const germanForms = (name: string) => (/[sßxz]$/u.test(name) ? [name, `${name}'`] : [name, `${name}s`]);
/** Takes the ending off, if the text also has the name without it. */
const germanBase = (word: string, words: Set<string>) => (/\p{L}{3}s$/u.test(word) && words.has(word.slice(0, -1)) ? word.slice(0, -1) : word);
const germanGender = (first: string): Gender | null => (GERMAN_MALE.has(first) ? 'm' : GERMAN_FEMALE.has(first) ? 'f' : null);

/** Forms of one word that belong to the same name. Without declension only the name itself. */
const wordForms = (name: string, part: 'first' | 'last', gender: Gender, language: TextLanguage) =>
  language === 'de' ? germanForms(name) : !declines(language) ? [name] : [...new Set(decline(name, part, gender).flat())];

const isFirstName = (word: string, language: TextLanguage) =>
  (language === 'de' ? GERMAN_MALE.has(word) || GERMAN_FEMALE.has(word) : language === 'es' ? SPANISH_MALE.has(word) || SPANISH_FEMALE.has(word) : MALE.has(word) || FEMALE.has(word) || MALE_SHORT.has(word)) ||
  (ENGLISH.has(word) && !(language === 'de' && word === 'Mark')) ||
  (declines(language) && (baseForms(word, 'first', 'm').some((b) => MALE.has(b.base)) || baseForms(word, 'first', 'f').some((b) => FEMALE.has(b.base))));

export function firstNameLike(word: string, language: TextLanguage): boolean {
  return isFirstName(capitals(word) ? titleCase(word) : word, language);
}

/** A surname that can be recognised without any context. */
export function surnameLike(word: string, language: TextLanguage): boolean {
  if (!declines(language)) return false;
  const name = capitals(word) ? titleCase(word) : word;
  if (/^\p{Lu}\p{Ll}+(?:ová|ové|ovou|ovej|ovú)$/u.test(name) && name.length > 5) return true;
  return baseForms(name, 'last', 'm').some((b) => SURNAMES.has(b.base));
}

export function linkPeople(mentions: Mention[], text: string, language: TextLanguage): LinkedPerson[] {
  if (language === 'es') return linkSpanish(mentions);
  const wordsInText = new Set(text.match(/\p{Lu}[\p{L}'-]+/gu)?.map((w) => (capitals(w) ? titleCase(w) : w)));

  const scoreFirst = (base: string, gender: Gender) => ((gender === 'm' ? MALE : FEMALE).has(base) ? 4 : ENGLISH.has(base) || MALE_SHORT.has(base) ? 2 : 0) + (wordsInText.has(base) ? 1 : 0);
  const scoreLast = (base: string, gender: Gender) =>
    (wordsInText.has(base) ? 1.5 : 0) +
    (gender === 'm' ? (SURNAMES.has(base) ? 2 : 0) : /(ová|[^o]á)$/u.test(base) ? 2 : /(ů|ých)$/u.test(base) ? 1 : -3) -
    // Few surnames end like this. Usually it is a case ending: "Nováka" is Novák.
    (/[eěiou]$/u.test(base) ? 1.5 : /a$/u.test(base) && !SURNAMES.has(base) ? 1 : 0);

  function readFull(first: string, last: string, hint: Gender | null): Reading[] {
    if (language === 'de') {
      const gender = germanGender(first) ?? hint;
      last = germanBase(last, wordsInText);
      return (gender ? [gender] : (['m', 'f'] as const)).map((g) => ({ first, last, gender: g, score: 0 }));
    }
    if (!declines(language)) {
      return (hint ? [hint] : (['m', 'f'] as const)).map((gender) => ({ first, last, gender, score: 0 }));
    }
    const readings: Reading[] = [];
    for (const gender of ['m', 'f'] as const) {
      if (hint && hint !== gender) continue;
      const lasts = baseForms(last, 'last', gender);
      const firsts = isInitial(first) ? [{ base: first, cases: [0, 1, 2, 3, 4, 5, 6] as Case[] }] : baseForms(first, 'first', gender);
      for (const f of firsts) {
        for (const l of lasts) {
          const shared = f.cases.filter((c) => l.cases.includes(c));
          if (!shared.length) continue;
          const score = scoreFirst(f.base, gender) + scoreLast(l.base, gender) + (shared.includes(0) ? 1.5 : 0);
          readings.push({ first: f.base, last: l.base, gender, score });
        }
      }
    }
    if (!readings.length) readings.push({ first, last, gender: hint ?? 'm', score: 0 });
    return best(readings);
  }

  const best = (readings: Reading[]) => {
    const top = Math.max(...readings.map((r) => r.score));
    return readings.filter((r) => r.score >= top - 2.5).sort((a, b) => b.score - a.score);
  };

  const same = (a: Reading, b: Reading) => a.first === b.first && a.last === b.last && a.gender === b.gender;
  const people: Person[] = [];
  const single: number[] = [];

  // 1. Full names. Those with the fewest possible readings go first and pin down the others.
  const full: { index: number; readings: Reading[]; middle: string[] }[] = [];
  mentions.forEach(({ text: found, hint }, index) => {
    let parts = tokens(found);
    if (parts.length < 2 || isInitial(parts[0]!)) return void single.push(index);
    if (!isFirstName(parts[0]!, language) && isFirstName(parts.at(-1)!, language)) parts = [parts.at(-1)!, ...parts.slice(0, -1)];
    full.push({ index, readings: readFull(parts[0]!, parts.at(-1)!, hint), middle: parts.slice(1, -1) });
  });
  full.sort((a, b) => a.readings.length - b.readings.length || a.index - b.index);
  for (const { index, readings, middle } of full) {
    const fits = people.filter((p) => p.middle.join(' ') === middle.join(' ') && p.readings.some((a) => readings.some((b) => same(a, b))));
    if (fits.length === 1) {
      const person = fits[0]!;
      person.mentions.push(index);
      person.readings = person.readings
        .flatMap((a) => readings.filter((b) => same(a, b)).map((b) => ({ ...a, score: a.score + b.score })))
        .sort((a, b) => b.score - a.score);
    } else people.push({ mentions: [index], readings, middle, ambiguous: fits.length > 1 });
  }

  // 2. Single words and initials, linked only if exactly one person fits.
  const known = [...people];
  const fitsPerson = (person: Person, word: string, part: 'first' | 'last', hint: Gender | null, initial: string | null) =>
    person.readings.some(
      (r) => (!hint || (!declines(language) && language !== 'de') || r.gender === hint) && r[part] && (!initial || r.first?.startsWith(initial)) &&
        wordForms(r[part], part, r.gender, language).includes(word),
    );
  const rest: { index: number; word: string; initial: string | null; ambiguous: boolean }[] = [];
  for (const index of single) {
    const parts = tokens(mentions[index]!.text);
    const { hint } = mentions[index]!;
    const word = parts.at(-1)!;
    const initial = parts.length > 1 && isInitial(parts[0]!) ? parts[0]![0]! : null;
    const byLast = known.filter((p) => fitsPerson(p, word, 'last', hint, initial));
    const fits = byLast.length ? byLast : initial ? [] : known.filter((p) => fitsPerson(p, word, 'first', hint, null));
    if (fits.length === 1) fits[0]!.mentions.push(index);
    else rest.push({ index, word, initial, ambiguous: fits.length > 1 });
  }

  // 3. What is left: lone names nobody introduced in full. Same word, same tag.
  const lone: (Person & { initial: string | null })[] = [];
  const readSingle = (word: string, hint: Gender | null): Reading[] => {
    if (language === 'de') return (hint ? [hint] : (['m', 'f'] as const)).map((gender) => ({ first: null, last: germanBase(word, wordsInText), gender, score: 0 }));
    if (!declines(language)) return [{ first: null, last: word, gender: hint ?? 'm', score: 0 }];
    const readings: Reading[] = [];
    for (const gender of ['m', 'f'] as const) {
      if (hint && hint !== gender) continue;
      for (const { base, cases } of baseForms(word, 'last', gender)) {
        readings.push({ first: null, last: base, gender, score: scoreLast(base, gender) + (cases.includes(0) ? 1 : 0) });
      }
      for (const { base, cases } of baseForms(word, 'first', gender)) {
        const inList = (gender === 'm' ? MALE : FEMALE).has(base);
        if (inList) readings.push({ first: base, last: null, gender, score: 2.5 + (cases.includes(0) ? 1 : 0) });
      }
    }
    return readings.length ? best(readings) : [{ first: null, last: word, gender: hint ?? 'm', score: 0 }];
  };
  for (const { index, word, initial, ambiguous } of rest) {
    const readings = readSingle(word, mentions[index]!.hint);
    const fits = lone.filter((p) => p.ambiguous === ambiguous && p.initial === initial && p.readings.some((a) => readings.some((b) => same(a, b))));
    if (fits.length === 1) {
      const person = fits[0]!;
      person.mentions.push(index);
      person.readings = person.readings.filter((a) => readings.some((b) => same(a, b)));
    } else lone.push({ mentions: [index], readings, middle: [], ambiguous, initial });
  }

  return [...people, ...lone].map((person) => {
    const [top, second] = person.readings as [Reading, Reading | undefined];
    const initial = 'initial' in person && person.initial ? `${String(person.initial)}.` : null;
    const value = [initial ?? top.first, ...person.middle, top.last].filter(Boolean).join(' ');
    const forms = [...new Set(person.mentions.map((m) => mentions[m]!.text.replace(/\s+/g, ' ')))].filter((f) => f !== value);
    const seen = person.mentions.some((m) => tokens(mentions[m]!.text).join(' ') === value);
    return {
      entity: { category: 'PERSON', value, forms, valueUncertain: !seen && (person.ambiguous || (second !== undefined && second.score > top.score - 1.5)) },
      mentions: person.mentions,
      ambiguous: person.ambiguous,
    };
  });
}

/** Words to look for in the rest of the text once a person is known. */
export function formsToSearch(entity: Entity, language: TextLanguage): { full: string[]; surname: string[] } {
  if (language === 'es') return spanishForms(entity);
  const parts = entity.value.split(' ');
  const last = parts.at(-1)!;
  const known = [entity.value, ...entity.forms];
  if (parts.length < 2) {
    const part = MALE.has(last) || FEMALE.has(last) ? 'first' : 'last';
    const gender = FEMALE.has(last) || (part === 'last' && /(?:ová|[^o]á)$/u.test(last)) ? 'f' : 'm';
    return { full: [], surname: [...new Set([...known.filter((f) => !f.includes(' ')), ...wordForms(last, part, gender, language)])] };
  }
  const first = parts[0]!;
  // Also "Jan" alone, if it stands somewhere for Jan Novák. Otherwise a further "Jan" would stay visible.
  const full = new Set(known);
  const surname = new Set([last]);
  const genders: Gender[] = MALE.has(first) ? ['m'] : FEMALE.has(first) || /ová$/u.test(last) ? ['f'] : !declines(language) ? ['m'] : ['m', 'f'];
  for (const gender of genders) {
    wordForms(last, 'last', gender, language).forEach((f) => surname.add(f));
    if (language === 'de') germanForms(last).forEach((l) => full.add([...parts.slice(0, -1), l].join(' ')));
    if (declines(language) && !isInitial(first)) {
      const [firsts, lasts] = [decline(first, 'first', gender), decline(last, 'last', gender)];
      firsts.forEach((fs, c) => fs.forEach((f) => lasts[c]!.forEach((l) => full.add([f, ...parts.slice(1, -1), l].join(' ')))));
    }
  }
  return { full: [...full], surname: [...surname] };
}
