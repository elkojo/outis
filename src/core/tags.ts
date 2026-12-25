import type { Category } from './categories';

export const formatTag = (category: Category, number: number) => `[${category}_${number}]`;

/** Text in a source document that would be mistaken for one of our tags later. */
const TAG_LIKE = /\[\s*\p{L}[\p{L}_]*_(\d{4,6})\s*\]/gu;
export const findTagLike = (text: string) =>
  [...text.matchAll(TAG_LIKE)].map((m) => ({ start: m.index, end: m.index + m[0].length, number: Number(m[1]) }));

export type RandomBelow = (limit: number) => number;

const secureRandom: RandomBelow = (limit) => {
  const box = new Uint32Array(1);
  const top = Math.floor(2 ** 32 / limit) * limit;
  do crypto.getRandomValues(box);
  while (box[0]! >= top);
  return box[0]! % limit;
};

/**
 * Hands out numbers that are unique across the whole key and do not occur in the documents. Four digits as long as there
 * is plenty of room, then five, then six.
 */
export function createNumbers(documents: string[], random: RandomBelow = secureRandom): () => number {
  const used = new Set<number>();
  for (const text of documents) for (const run of text.match(/\d+/g) ?? []) if (run.length <= 6) used.add(Number(run));
  return () => {
    for (let digits = 4; digits <= 6; digits++) {
      const low = 10 ** (digits - 1);
      for (let attempt = 0; attempt < 200; attempt++) {
        const number = low + random(9 * low);
        if (used.has(number)) continue;
        used.add(number);
        return number;
      }
    }
    throw new Error('No free tag number left');
  };
}
