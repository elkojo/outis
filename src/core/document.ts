import { normalise } from './normalise';
import { formatTag } from './tags';
import type { Session } from './restore';
import type { Entity, KeyEntry, Occurrence } from './types';

/** Replaces every occurrence by its tag. */
export function render(original: string, occurrences: Occurrence[], numbers: number[], entities: Entity[]): Session {
  const tags: Session['tags'] = [];
  let anonymized = '';
  let done = 0;
  for (const { start, end, entity } of [...occurrences].sort((a, b) => a.start - b.start)) {
    if (start < done) throw new Error('Overlapping occurrences');
    anonymized += original.slice(done, start);
    const tag = formatTag(entities[entity]!.category, numbers[entity]!);
    tags.push({ start: anonymized.length, end: anonymized.length + tag.length, form: original.slice(start, end) });
    anonymized += tag;
    done = end;
  }
  return { original, anonymized: anonymized + original.slice(done), tags };
}

export const toKeyEntries = (entities: Entity[], numbers: number[]): KeyEntry[] =>
  entities.map((e, i) => ({ number: numbers[i]!, category: e.category, value: e.value, forms: e.forms }));

const quote = (s: string) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

/** Matches a value however it is spaced: "19-2000145399/0800" also as "19 - 2000145399 / 0800". */
function looseValue(value: string): RegExp {
  const plain = normalise(value).text.trim();
  const digits = plain.replace(/\D/g, '').length;
  const body =
    digits >= 6
      ? [...plain.replace(/\s/g, '')].map(quote).join('\\s?')
      : plain.split(/\s+/).map(quote).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'gu');
}

/**
 * Whether a value is worth searching for on its own. A parcel number "12" is not: it would hit every date. Detection and
 * the last check must agree on this, or the check would report what detection never looked for.
 */
export const isDistinctive = (value: string) => /\p{L}{2}/u.test(value) || value.replace(/\D/g, '').length >= 4;

export interface Leak {
  /** Index into the entries. */
  entry: number;
  start: number;
  end: number;
  /** What was found, in the normalised form. */
  text: string;
}

/**
 * Lets through what the user left visible on purpose. Each such place excuses one find, so a further copy still counts.
 * A surname found inside a full name that is excused is the same place, not a further copy.
 * For a file with many parts, use one filter for all of them.
 */
export function excuseVisible(visible: string[]): (leaks: Leak[]) => Leak[] {
  const left = visible.map((v) => normalise(v).text);
  return (leaks) => {
    const excused: Leak[] = [];
    for (const leak of [...leaks].sort((a, b) => b.end - b.start - (a.end - a.start))) {
      if (!excused.some((e) => e.start <= leak.start && e.end >= leak.end)) {
        const i = left.findIndex((v) => v.includes(leak.text));
        if (i < 0) continue;
        left[i] = left[i]!.replace(leak.text, '');
      }
      excused.push(leak);
    }
    return leaks.filter((leak) => !excused.includes(leak));
  };
}

/**
 * Last check before a file is offered: searches the finished text for every value and form in the key, also in capitals.
 * Apart from `isDistinctive` it shares no code with the detection on purpose.
 */
export function findLeaks(output: string, entries: KeyEntry[]): Leak[] {
  const { text: written, toOriginal } = normalise(output);
  // Our own tags are no leak: a hidden "ID" is not the ID in [CUSTOMER_ID_4821]. Only exact tags of this key are left out,
  // and what stands in for them is no space, so that nothing on both sides of a tag looks like one value.
  const tags = new Set(entries.map((e) => formatTag(e.category, e.number)));
  const text = written.replace(/\[[A-Z_]+_\d+\]/g, (tag) => (tags.has(tag) ? '\uFFFC'.repeat(tag.length) : tag));
  const leaks: Leak[] = [];
  entries.forEach(({ value, forms }, entry) => {
    const variants = new Set([value, ...forms].flatMap((f) => [f, f.toUpperCase()]));
    for (const variant of variants) {
      if (!isDistinctive(variant)) continue;
      for (const match of text.matchAll(looseValue(variant))) {
        const [start, end] = toOriginal(match.index, match.index + match[0].length);
        leaks.push({ entry, start, end, text: match[0] });
      }
    }
  });
  return leaks;
}
