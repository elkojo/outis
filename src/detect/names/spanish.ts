import type { Entity } from '../../core/types';
import { SPANISH_FEMALE, SPANISH_MALE } from './lists';
import type { Gender } from './decline';
import type { LinkedPerson, Mention } from './people';

/** "María Fernanda Olmedo Ruiz": one or more given names, the father's surname, the mother's surname. */
export interface SpanishName {
  given: string[];
  surname: string | null;
  second: string | null;
}

const PARTICLE = /^(?:de|del|la|las|los|y|e|i|van|von|da|das|do|dos|di)$/iu;
const title = (word: string) => (/\p{L}{2}/u.test(word) && word === word.toUpperCase() ? word.replace(/\p{L}+/gu, (w) => w[0]! + w.slice(1).toLowerCase()) : word);
const known = (word: string) => SPANISH_MALE.has(word) || SPANISH_FEMALE.has(word);
/** "Cruz" of "de la Cruz". */
const bare = (surname: string | null) => surname?.split(' ').at(-1) ?? null;
const isInitial = (word: string) => /^\p{Lu}\.$/u.test(word);

/** Words with their particles: "de la Cruz" is one surname, and so is "Ortega y Gasset". */
function chunks(text: string): string[] {
  const parts: string[] = [];
  let open = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (PARTICLE.test(word) && (parts.length || open || word === word.toLowerCase())) open += `${word.toLowerCase()} `;
    else if (/(?:^| )[yei] $/u.test(open)) {
      parts.push(`${parts.pop()} ${open}${title(word)}`);
      open = '';
    } else {
      parts.push(open + title(word));
      open = '';
    }
  }
  return parts;
}

export function readSpanish(text: string): SpanishName {
  const [family, givenLast] = text.split(/,\s*/);
  if (givenLast) {
    const [surname = null, second = null] = chunks(family!);
    return { given: chunks(givenLast), surname, second };
  }
  const parts = chunks(text);
  if (parts.length === 1) return known(parts[0]!) ? { given: parts, surname: null, second: null } : { given: [], surname: parts[0]!, second: null };
  let count = 1;
  // "Rocío del Carmen": the particle belongs to a given name if the word behind it is one.
  while (count < parts.length - 1 && known(parts[count]!.split(' ').at(-1)!)) count++;
  // Two surnames at most, the rest are given names nobody has in a list.
  count = Math.max(count, parts.length - 2);
  return { given: parts.slice(0, count), surname: parts[count]!, second: parts[count + 1] ?? null };
}

const genderOf = (name: SpanishName): Gender | null => (SPANISH_FEMALE.has(name.given[0] ?? '') ? 'f' : SPANISH_MALE.has(name.given[0] ?? '') ? 'm' : null);
const sameGiven = (a: string, b: string) => a === b || (isInitial(a) && b.startsWith(a[0]!)) || (isInitial(b) && a.startsWith(b[0]!));

/** The shorter form may leave out the second surname and further given names. */
function fits(a: SpanishName, b: SpanishName): boolean {
  if (a.surname !== b.surname || (a.second && b.second && a.second !== b.second)) return false;
  const [short, long] = a.given.length <= b.given.length ? [a.given, b.given] : [b.given, a.given];
  return short.every((name, i) => sameGiven(name, long[i]!)) || (short.length === 1 && long.some((name) => sameGiven(short[0]!, name)));
}

interface Person { name: SpanishName; gender: Gender | null; mentions: number[]; ambiguous: boolean }

export function linkSpanish(mentions: Mention[]): LinkedPerson[] {
  const read = mentions.map(({ text, hint }, index) => ({ index, hint, name: readSpanish(text), size: chunks(text).length }));
  const people: Person[] = [];
  const isFull = ({ name }: (typeof read)[number]) => name.given.length > 0 && name.surname !== null;
  const add = (one: (typeof read)[number], ambiguous: boolean, group = people) => group.push({ name: one.name, gender: genderOf(one.name) ?? one.hint, mentions: [one.index], ambiguous });

  // The fullest names first, so that the shorter ones find them.
  const rest: typeof read = [];
  for (const one of read.filter(isFull).sort((a, b) => b.size - a.size || a.index - b.index)) {
    // "Olmedo Ruiz" reads like a given name and a surname, but these are the two surnames of somebody known.
    const pair = people.filter((p) => one.name.given.length === 1 && !one.name.second && p.name.surname === one.name.given[0] && p.name.second === one.name.surname);
    const found = pair.length ? pair : people.filter((p) => fits(p.name, one.name));
    if (found.length === 1) found[0]!.mentions.push(one.index);
    else add(one, found.length > 1);
  }
  const lone: Person[] = [];
  for (const one of read.filter((r) => !isFull(r))) {
    const word = one.name.surname ?? one.name.given[0]!;
    const choose = (test: (p: Person) => boolean) => people.filter((p) => test(p) && (!one.hint || !p.gender || p.gender === one.hint));
    const found = [choose((p) => p.name.surname === word || bare(p.name.surname) === word), choose((p) => p.name.second === word), choose((p) => p.name.given.includes(word))].find((f) => f.length) ?? [];
    if (found.length === 1) found[0]!.mentions.push(one.index);
    else rest.push(Object.assign(one, { size: found.length }));
  }
  for (const one of rest) {
    const same = lone.find((p) => p.ambiguous === one.size > 1 && p.name.surname === one.name.surname && p.name.given[0] === one.name.given[0]);
    if (same) same.mentions.push(one.index);
    else add(one, one.size > 1, lone);
  }

  return [...people, ...lone].map(({ name, mentions: own, ambiguous }) => {
    const value = [...name.given, name.surname, name.second].filter(Boolean).join(' ');
    const forms = [...new Set(own.map((m) => mentions[m]!.text.replace(/\s+/g, ' ')))].filter((f) => f !== value);
    return { entity: { category: 'PERSON', value, forms, valueUncertain: false }, mentions: own.sort((a, b) => a - b), ambiguous };
  });
}

export function spanishForms(entity: Entity): { full: string[]; surname: string[] } {
  const { given, surname, second } = readSpanish(entity.value);
  const single = entity.forms.filter((f) => !f.includes(' '));
  if (!surname || !given.length) return { full: [], surname: [entity.value, ...single] };
  const full = [entity.value, ...entity.forms, `${given[0]} ${surname}`, `${given.join(' ')} ${surname}`, ...(second ? [`${given[0]} ${surname} ${second}`, `${surname} ${second}`] : [])];
  // A short second surname, such as "Paz" or "Sol", is more often an ordinary word.
  return { full: [...new Set(full)], surname: [...new Set([surname, ...(bare(surname)!.length > 3 ? [bare(surname)!] : [])]), ...(second && second.length > 3 ? [second] : [])] };
}
