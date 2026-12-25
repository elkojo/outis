export interface Normalised {
  text: string;
  /** Range in the original text for a range in the normalised text. */
  toOriginal(start: number, end: number): [number, number];
}

const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF\r]/;
const REPLACE: [RegExp, string][] = [
  [/[\t\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/, ' '],
  [/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/, '-'],
  [/[\u2018\u2019\u02BC\u00B4]/, "'"],
];

/** A copy that is easier to search: plain spaces, dashes and apostrophes, composed accents, nothing invisible. */
export function normalise(original: string): Normalised {
  const starts: number[] = [];
  const ends: number[] = [];
  let text = '';
  let at = 0;
  for (const cluster of original.match(/\P{M}\p{M}*|\p{M}+/gsu) ?? []) {
    const from = at;
    at += cluster.length;
    if (INVISIBLE.test(cluster[0]!) && cluster.length === 1) continue;
    let plain = cluster.length > 1 ? cluster.normalize('NFC') : cluster;
    for (const [pattern, replacement] of REPLACE) if (pattern.test(plain)) plain = replacement;
    text += plain;
    for (let i = 0; i < plain.length; i++) {
      starts.push(from);
      ends.push(at);
    }
  }
  return {
    text,
    toOriginal: (start, end) => (start >= end ? [starts[start] ?? at, starts[start] ?? at] : [starts[start]!, ends[end - 1]!]),
  };
}
