import { FEMALE, MALE, MALE_SHORT } from './lists';

export type Gender = 'm' | 'f';
export type Part = 'first' | 'last';
/** Nominative, genitive, dative, accusative, vocative, locative, instrumental. */
export type Case = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type Forms = readonly (readonly string[])[];

const SOFT = /[žščřcjďťňľ]$/u;
const forms = (nom: string, gen: string[], dat: string[], acc: string[], voc: string[], loc: string[], ins: string[]): Forms => [
  [nom], gen, dat, acc, voc, loc, ins,
];
const add = (stem: string, ...endings: string[]) => endings.map((e) => stem + e);

/** Stems of a masculine noun ending in a consonant. Hájek: Hájk. Karel: Karl. Zdeněk: Zdeňk. Peter: Petr. */
function stems(name: string): string[] {
  const stem = [name];
  const short = /^(.+)[eě]([klcr])$/u.exec(name);
  if (short) {
    const [, start, last] = short as unknown as [string, string, string];
    const soft = name.at(-2) === 'ě' ? start.replace(/n$/, 'ň').replace(/d$/, 'ď').replace(/t$/, 'ť') : start;
    // After two consonants the vowel usually stays, and one syllable never loses it (Lev is an exception we accept).
    stem.push(soft + last);
  }
  return stem;
}

const softened = (stem: string) =>
  stem.replace(/k$/u, 'c').replace(/(g|h)$/u, 'z').replace(/ch$/u, 'š').replace(/r$/u, 'ř') + (/[kgh]$|ch$|r$/u.test(stem) ? 'e' : 'ě');

function masculine(name: string, part: Part): Forms {
  if (/ů$|[ýí]ch$/u.test(name)) return Array.from({ length: 7 }, () => [name]);
  if (/ý$/u.test(name) || (part === 'last' && /[^aeiouyáéíóúů]y$/u.test(name) && /[sck]ky$/u.test(name))) {
    const s = name.slice(0, -1);
    return forms(name, add(s, 'ého'), add(s, 'ému'), add(s, 'ého'), [name], add(s, 'ém', 'om'), add(s, 'ým'));
  }
  if (/í$/u.test(name)) {
    const s = name;
    return forms(name, add(s, 'ho'), add(s, 'mu'), add(s, 'ho'), [name], add(s, 'm', 'mu'), add(s, 'm'));
  }
  if (/a$/u.test(name)) {
    const s = name.slice(0, -1);
    return forms(name, add(s, 'y', 'i', 'u'), add(s, 'ovi'), add(s, 'u'), add(s, 'o', name.slice(-1)), add(s, 'ovi'), add(s, 'ou', 'om'));
  }
  if (/[eě]$/u.test(name)) {
    return forms(name, [name, name + 'ho'], [name + 'mu', name.slice(0, -1) + 'ovi'], [name, name + 'ho'], [name], [name + 'm'], [name + 'm']);
  }
  if (/[oiu]$/u.test(name)) {
    const s = /o$/u.test(name) ? name.slice(0, -1) : name;
    return forms(name, add(s, 'a'), add(s, 'ovi'), add(s, 'a'), [name], add(s, 'ovi'), add(s, 'em', 'om'));
  }
  const all = stems(name);
  const each = (...endings: string[]) => all.flatMap((s) => add(s, ...endings));
  const soft = SOFT.test(name) || /[sxz]$/u.test(name) || /(tel|el|[aá]l)$/u.test(name);
  return forms(
    name,
    each('a', ...(soft ? ['e', 'ě'] : [])),
    each('ovi', 'u', ...(soft ? ['i'] : [])),
    each('a', ...(soft ? ['e', 'ě'] : [])),
    [...each('e', 'u', 'i'), ...all.map(softened), ...all.map((s) => s.replace(/c$/u, 'č') + 'e'), name],
    each('ovi', 'u', ...(soft ? ['i'] : [])),
    each('em', 'om'),
  );
}

function feminine(name: string, part: Part): Forms {
  if (/ová$/u.test(name)) {
    const s = name.slice(0, -1);
    return forms(name, add(s, 'é', 'ej'), add(s, 'é', 'ej'), add(s, 'ou', 'ú'), [name], add(s, 'é', 'ej'), add(s, 'ou'));
  }
  if (/á$/u.test(name)) {
    const s = name.slice(0, -1);
    return forms(name, add(s, 'é', 'ej'), add(s, 'é', 'ej'), add(s, 'ou', 'ú'), [name], add(s, 'é', 'ej'), add(s, 'ou'));
  }
  if (/ia$/u.test(name)) {
    const s = name.slice(0, -1);
    return forms(name, add(s, 'e'), add(s, 'i'), add(s, 'u'), [name], add(s, 'i'), add(s, 'ou'));
  }
  if (/ie$/u.test(name)) {
    const s = name.slice(0, -1);
    return forms(name, [name], add(s, 'i'), add(s, 'i'), [name], add(s, 'i'), add(s, 'í'));
  }
  if (part === 'first' && /a$/u.test(name)) {
    const s = name.slice(0, -1);
    const soft = SOFT.test(s);
    const dative = soft ? add(s, 'i', 'e') : [softened(s), ...add(s, 'e', 'ě')];
    return forms(name, add(s, 'y', ...(soft ? ['i', 'e'] : [])), dative, add(s, 'u'), add(s, 'o', 'a'), dative, add(s, 'ou'));
  }
  if (part === 'first' && /e$/u.test(name)) {
    const s = name.slice(0, -1);
    return forms(name, [name], add(s, 'i'), add(s, 'i'), [name], add(s, 'i'), add(s, 'í'));
  }
  if (part === 'first' && FEMALE.has(name)) {
    return forms(name, add(name, 'y', 'i', 'e'), add(name, 'e', 'i'), [name], [name], add(name, 'e', 'i'), add(name, 'ou', 'í'));
  }
  // Foreign surnames and those in -ů or -ých do not change.
  return Array.from({ length: 7 }, () => [name]);
}

const cache = new Map<string, Forms>();
export function decline(name: string, part: Part, gender: Gender): Forms {
  const key = `${part}${gender}${name}`;
  let result = cache.get(key);
  if (!result) cache.set(key, (result = gender === 'm' ? masculine(name, part) : feminine(name, part)));
  return result;
}

const ENDINGS = [
  '', 'a', 'e', 'ě', 'i', 'o', 'u', 'y', 'ou', 'ovi', 'em', 'om', 'ého', 'ému', 'ém', 'ým', 'ího', 'ímu', 'ím', 'é', 'ej', 'ú', 'í',
  'ho', 'mu', 'm',
];
const BASES = ['', 'a', 'o', 'ý', 'y', 'í', 'á', 'e', 'ě', 'i'];
const HARDER: [RegExp, string][] = [[/c$/u, 'k'], [/z$/u, 'h'], [/z$/u, 'g'], [/š$/u, 'ch'], [/ř$/u, 'r'], [/č$/u, 'c']];

export interface BaseForm {
  base: string;
  cases: Case[];
}

const baseCache = new Map<string, BaseForm[]>();
/** Every nominative the found form can belong to, checked by declining it again. Includes the form itself. */
export function baseForms(found: string, part: Part, gender: Gender): BaseForm[] {
  const key = `${part}${gender}${found}`;
  let result = baseCache.get(key);
  if (!result) baseCache.set(key, (result = findBaseForms(found, part, gender)));
  return result;
}

function findBaseForms(found: string, part: Part, gender: Gender): BaseForm[] {
  const stemsFound = new Set<string>();
  for (const ending of ENDINGS) {
    if (!found.endsWith(ending) || found.length - ending.length < 2) continue;
    const stem = found.slice(0, found.length - ending.length);
    stemsFound.add(stem);
    for (const [soft, hard] of HARDER) if (soft.test(stem)) stemsFound.add(stem.replace(soft, hard));
  }
  const bases = new Set<string>();
  for (const stem of stemsFound) {
    for (const ending of BASES) bases.add(stem + ending);
    const cluster = /^(.+)([klcr])$/u.exec(stem);
    if (cluster) {
      const [, start, last] = cluster as unknown as [string, string, string];
      bases.add(`${start}e${last}`);
      if (/[ňďť]$/u.test(start)) bases.add(`${start.replace(/ň$/u, 'n').replace(/ď$/u, 'd').replace(/ť$/u, 't')}ě${last}`);
    }
  }
  const result: BaseForm[] = [];
  for (const base of bases) {
    if (!plausible(base, part, gender)) continue;
    const cases = decline(base, part, gender).flatMap((f, i) => (f.includes(found) ? [i as Case] : []));
    if (cases.length) result.push({ base, cases });
  }
  return result;
}

/** Keeps guesses that no real name would have out of the candidates. */
function plausible(base: string, part: Part, gender: Gender): boolean {
  if (part === 'first') {
    if (MALE.has(base) || FEMALE.has(base)) return (gender === 'm' ? MALE : FEMALE).has(base);
    if (MALE_SHORT.has(base)) return gender === 'm';
    return true;
  }
  if (gender === 'm') return !/(ová|á|ou|ovi|ého|ému|ým|em)$/u.test(base);
  return !/(ovou|ové|ovej|ou|é|ého)$/u.test(base);
}
