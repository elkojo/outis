import type { Category } from '../../core/categories';

export interface Candidate {
  start: number;
  end: number;
  category: Category;
  /** Higher wins where candidates overlap. */
  trust: number;
  uncertain: boolean;
}
export type Rule = (text: string) => Candidate[];
export type Verdict = { trust: number; uncertain: boolean };

/** A valid checksum on a clear format. */
export const VALID: Verdict = { trust: 5, uncertain: false };
/** A keyword right before the value. */
export const KEYWORD: Verdict = { trust: 4, uncertain: false };
/** A keyword, but the checksum fails. Real documents have typos, so it is hidden all the same. */
export const DOUBT: Verdict = { trust: 4, uncertain: true };
/** A format that speaks for itself. */
export const SHAPE: Verdict = { trust: 3, uncertain: false };
/** Could be it. */
export const GUESS: Verdict = { trust: 3, uncertain: true };
/** Findings of the model. */
export const MODEL: Verdict = { trust: 2, uncertain: false };
/** Only used if nothing else claims the place. */
export const WEAK: Verdict = { trust: 1, uncertain: false };

export interface Context {
  /** Up to 60 characters before the value. */
  before: string;
  /** Up to 20 characters after it. */
  after: string;
}

/** Finds a format, then lets `judge` decide with the surroundings. */
export function pattern(category: Category, regex: RegExp, judge: (value: string, context: Context) => Verdict | null): Rule {
  return (text) => {
    const found: Candidate[] = [];
    for (const match of text.matchAll(regex)) {
      const start = match.index;
      const end = start + match[0].length;
      const verdict = judge(match[0], { before: text.slice(Math.max(0, start - 60), start), after: text.slice(end, end + 20) });
      if (verdict) found.push({ start, end, category, ...verdict });
    }
    return found;
  };
}

const GAP = /[\s:.#=-]*(?:(?:č(?:ísl\p{L})?|no|nr|nummer|number|id|je|is|ist|lautet|n[ºo°]|n\.? ?[ºo°]|núm|número|es)(?![\p{L}\d])[\s:.#=-]*)*/iuy;

/**
 * Finds a keyword, skips "č.", "number", ":" and the like, and takes the value behind it.
 * `keyword` ignores case, `value` does not, so the two cannot be one expression.
 */
export function labelled(
  category: Category,
  keyword: string,
  value: RegExp,
  judge: (value: string, gap: string) => Verdict | null = () => KEYWORD,
): Rule {
  const word = new RegExp(`(?<![\\p{L}\\d])(?:${keyword})(?![\\p{L}\\d])`, 'giu');
  const sticky = new RegExp(value.source, 'uy');
  return (text) => {
    const found: Candidate[] = [];
    for (const match of text.matchAll(word)) {
      GAP.lastIndex = match.index + match[0].length;
      const gap = GAP.exec(text)?.[0] ?? '';
      sticky.lastIndex = match.index + match[0].length + gap.length;
      const hit = sticky.exec(text);
      const verdict = hit?.[0] ? judge(hit[0], gap) : null;
      if (hit && verdict) found.push({ start: hit.index, end: hit.index + hit[0].length, category, ...verdict });
    }
    return found;
  };
}

/** A reference such as 2025/048, UC-2023-117, HX 914 227 or KRPH-99120-7/ČJ-2025. Contains at least one digit. */
export const CODE = /(?=[\p{L}/._-]*\d|\p{Lu}{1,3} \d)[\p{L}\d]+(?:[/._-][\p{L}\d]+)*(?: \d+(?:[/-][\p{L}\d]+)*)*/u;
