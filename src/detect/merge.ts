import type { Category } from '../core/categories';
import type { Candidate } from './rules/rule';

/**
 * Decides what each place is. The candidate with more trust keeps its extent. What sticks out of a weaker one is kept as
 * a finding of its own if it still contains something, because a missed value is worse than an extra tag.
 */
export function merge(text: string, candidates: Candidate[]): Candidate[] {
  // Only candidates that touch each other can compete, so each such group is settled on its own.
  const groups: Ranked[][] = [];
  let reach = -1;
  for (const candidate of candidates.map((c, i) => ({ ...c, i })).sort((a, b) => a.start - b.start)) {
    if (candidate.start >= reach) groups.push([]);
    groups.at(-1)!.push(candidate);
    reach = Math.max(reach, candidate.end);
  }
  return groups.flatMap((group) => settle(text, group));
}

/** A candidate with its place in the list of rules, which breaks ties. */
type Ranked = Candidate & { i: number };

function settle(text: string, group: Ranked[]): Candidate[] {
  const order = group
    .sort((a, b) => b.trust - a.trust || Number(a.uncertain) - Number(b.uncertain) || b.end - b.start - (a.end - a.start) || a.i - b.i);
  const kept: Candidate[] = [];
  for (const { i: _, ...raw } of order) {
    const candidate = trim(text, raw);
    if (!candidate) continue;
    let pieces: Candidate[] = [candidate];
    for (const strong of kept) {
      pieces = pieces.flatMap((piece) => {
        if (piece.end <= strong.start || piece.start >= strong.end) return [piece];
        // The same kind of thing, only longer: "2" of "+420 777 000 142".
        // Two halves of one address belong together too: "14 Harbour Lane, Bristol BS1" and "Bristol BS1 4QT".
        const whole = { start: Math.min(strong.start, piece.start), end: Math.max(strong.end, piece.end) };
        const covers = piece.start <= strong.start && piece.end >= strong.end;
        const free = kept.every((k) => k === strong || k.end <= whole.start || k.start >= whole.end);
        if (piece.category === strong.category && free && (covers || piece.category === 'ADDRESS')) {
          Object.assign(strong, whole);
          return [];
        }
        return [
          { ...piece, end: strong.start },
          { ...piece, start: strong.end },
        ].filter((p) => p.start < p.end);
      });
    }
    for (const piece of pieces) {
      const cut = piece.start !== candidate.start || piece.end !== candidate.end;
      const trimmed = trim(text, piece);
      if (trimmed && (!cut || worthKeeping(text.slice(trimmed.start, trimmed.end)))) kept.push(cut ? { ...trimmed, uncertain: true } : trimmed);
    }
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** Leftovers of a cut: a capitalised word or a number, not "nar." or "IČO". */
const worthKeeping = (rest: string) => /\p{Lu}\p{Ll}{2,}|\d{2,}/u.test(rest) && !/^(?:IČO?|DIČ|PSČ|tel|nar|č)\b/iu.test(rest);

/** Categories whose values can end with a full stop: "s.r.o.", "J. N.", a password. */
const KEEPS_STOP = new Set<Category>(['COMPANY', 'PERSON', 'SECRET', 'CUSTOM', 'AUTHORITY']);

function trim(text: string, piece: Candidate): Candidate | null {
  const value = text.slice(piece.start, piece.end);
  let lead = /^[\s,;:.()<>"„“”-]*/u.exec(value)![0].length;
  // "(01752) 496 0155": a bracket that closes inside the value belongs to it.
  if (value[lead - 1] === '(' && /^[^()]*\)/.test(value.slice(lead))) lead--;
  const tail = (KEEPS_STOP.has(piece.category) ? /[\s,;:<>"„“”-]*$/u : /[\s.,;:<>"„“”-]*$/u).exec(value)![0].length;
  return lead + tail >= value.length ? null : { ...piece, start: piece.start + lead, end: piece.end - tail };
}

/** Whole words and whole numbers or nothing: never "48 [CUSTOMER_ID_6941]" for "48 211". */
export function widen(text: string, found: Candidate[]): Candidate[] {
  const result = found.map((f) => ({ ...f }));
  result.forEach((piece, i) => {
    const floor = result[i - 1]?.end ?? 0;
    const ceiling = result[i + 1]?.start ?? text.length;
    if (/^[\p{L}\d]/u.test(text.slice(piece.start, piece.end))) {
      const left = text.slice(floor, piece.start);
      const word = /[\p{L}\d]+$/u.exec(left)?.[0] ?? '';
      const number = /^\d/.test(text[piece.start]!) ? (/(?:(?<![\p{L}\d.])\d{1,3} )+$/u.exec(left)?.[0] ?? '') : '';
      piece.start -= (word || number).length;
    }
    if (/[\p{L}\d]$/u.test(text.slice(piece.start, piece.end))) {
      const right = text.slice(piece.end, ceiling);
      const word = /^[\p{L}\d]+/u.exec(right)?.[0] ?? '';
      const number = /\d$/.test(text.slice(piece.start, piece.end)) ? (/^(?: \d{3}(?!\d)|[/-]\d+)+/u.exec(right)?.[0] ?? '') : '';
      piece.end += (word || number).length;
    }
  });
  return result;
}
