import { isCategory } from './categories';
import { formatTag } from './tags';
import type { KeyEntry } from './types';

export type Segment =
  | { kind: 'text'; text: string }
  /** What the AI left of a tag it wrote words into: the bracket of "[PERSON_4829, wife]". Taken out. */
  | { kind: 'bracket'; text: ''; start: number; end: number }
  /** A number that is not in the key. Left as it is. */
  | { kind: 'unknown'; text: string; start: number; end: number }
  | {
      kind: 'value';
      text: string;
      /** The stretch of the answer it replaces. */
      start: number;
      end: number;
      entry: KeyEntry;
      /** What the answer contained. */
      found: string;
      /** The AI changed the tag, for example translated its label. */
      altered: boolean;
      /** The word form is not certain: an ending was attached, or the document used several forms and nothing tells which. */
      check: boolean;
      /** The ending that was removed, without a hyphen. A hint which form is meant. */
      ending: string;
    };
export type Value = Extract<Segment, { kind: 'value' }>;

export interface Restored {
  text: string;
  segments: Segment[];
  /** In the key, but not in the answer. */
  missing: KeyEntry[];
  /** The answer has tags, but none is in the key. */
  wrongKey: boolean;
  /** The answer has nothing that looks like a tag. */
  noTags: boolean;
}

/** What the page remembers while it is open. Brings back the exact word form of each place, which the key cannot do. */
export interface Session {
  original: string;
  anonymized: string;
  tags: { start: number; end: number; form: string }[];
}

const LABEL = String.raw`\p{L}+(?:\\?_\p{L}+)*`;
const TAG = new RegExp(
  // In brackets: any label, or none, and any separator. [PERSON_4829], \[PERSON\_4829\], [osoba 4829], [4829]
  String.raw`\\?\[\s*(?:(?<labelA>\p{L}[\p{L}\s_\\-]*?)(?<separator>[\s_\\:#-]*))?(?<numberA>\d{4,6})\s*\\?\](?<endingA>-?\p{Ll}+)?` +
    // Without brackets, or with one of them lost: label, underscore, number.
    String.raw`|(?:\\?\[\s*)?(?<![\p{L}\p{N}_])(?<labelB>${LABEL})\\?_(?<numberB>\d{4,6})(?!\d)(?:\s*\\?\])?(?<endingB>-?\p{Ll}+)?`,
  'gu',
);

/** Czech and Slovak endings an AI may attach to a tag. Anything else after a tag stays in the text. */
const ENDINGS = new Set(
  ('a e ě i o u y á é í ú ů ou ovi ové em om ém ým ím ův ova ovo ovy ově ovu ovým ových ovou ovej ého ému ího ímu ho mu ej ú ' +
    'ie ii ií iu iou ia ka ce ku kou ky ám ách ami ům ech ích ích mi').split(' '),
);

/** The closing bracket of a tag the AI wrote words into. */
const REST = /^[^[\]\n]{1,60}?(\\?\])/u;

/** "Finch" and "Oliver Finch" are different wordings, "BWL-00482" and "BWL 00482" are not. */
const flat = (value: string) => value.replace(/[^\p{L}\d]/gu, '').toLowerCase();
const severalForms = ({ value, forms }: KeyEntry) => forms.some((form) => flat(form) !== flat(value));

const CONTEXT = 12;
/** Spacing and invisible characters change on the way through Word, PDF and Markdown. */
const plain = (text: string) => text.replace(/[\u00AD\u200B]/g, '').replace(/\s+/g, ' ');
const around = (text: string, start: number, end: number) =>
  JSON.stringify([
    plain(text.slice(Math.max(0, start - 4 * CONTEXT), start)).slice(-CONTEXT),
    plain(text.slice(start, end + 4 * CONTEXT)).slice(0, end - start + CONTEXT),
  ]);

/** Places whose surroundings the AI left alone keep the form they had in the document. */
function rememberForms(session: Session | undefined): Map<string, string | null> {
  const forms = new Map<string, string | null>();
  for (const { start, end, form } of session?.tags ?? []) {
    const key = around(session!.anonymized, start, end);
    forms.set(key, forms.has(key) && forms.get(key) !== form ? null : form);
  }
  return forms;
}

export function restore(answer: string, entries: KeyEntry[], session?: Session): Restored {
  const byNumber = new Map(entries.map((e) => [e.number, e]));
  const remembered = rememberForms(session);
  // Nothing edited: every place gets back exactly what stood there.
  const untouched = session !== undefined && plain(answer).trim() === plain(session.anonymized).trim();
  const matches = [...answer.matchAll(TAG)];
  const known = matches.filter((m) => byNumber.has(Number(m.groups!.numberA ?? m.groups!.numberB)));
  const inOrder = untouched && known.length === session.tags.length ? session.tags.map((t) => t.form) : null;
  const segments: Segment[] = [];
  const present = new Set<number>();
  let done = 0;
  let at = 0;
  const text = (upTo: number) => {
    if (upTo > done) segments.push({ kind: 'text', text: answer.slice(done, upTo) });
    done = upTo;
  };

  for (const match of matches) {
    const { labelA, labelB, separator = '_', numberA, numberB, endingA, endingB } = match.groups!;
    const label = (labelA ?? labelB ?? '').replaceAll('\\', '');
    const number = Number(numberA ?? numberB);
    const ending = endingA ?? endingB ?? '';
    const tagEnd = match.index + match[0].length - ending.length;
    const entry = byNumber.get(number);

    if (!entry) {
      const ours = isCategory(label.toUpperCase()) && (numberA !== undefined || label === label.toUpperCase());
      const looksOurs = numberA !== undefined && separator.includes('_') && label !== '' && label === label.toUpperCase();
      if (!ours && !looksOurs) continue;
      text(match.index);
      segments.push({ kind: 'unknown', text: answer.slice(match.index, tagEnd), start: match.index, end: tagEnd });
      done = tagEnd;
      continue;
    }

    text(match.index);
    present.add(number);
    const found = answer.slice(match.index, tagEnd);
    const removable = ENDINGS.has(ending.replace('-', ''));
    done = removable ? tagEnd + ending.length : tagEnd;
    const exact = inOrder?.[at] ?? remembered.get(around(answer, match.index, tagEnd));
    segments.push({
      kind: 'value',
      text: exact ?? entry.value,
      start: match.index,
      end: done,
      entry,
      found: found + (removable ? ending : ''),
      altered: found.replaceAll('\\', '') !== formatTag(entry.category, number),
      check: ending !== '' || (exact == null && severalForms(entry)),
      ending: removable ? ending.replace('-', '') : '',
    });
    at++;
    if (!found.includes('[') || found.endsWith(']')) continue;
    const rest = REST.exec(answer.slice(done));
    if (!rest) continue;
    const end = done + rest[0].length;
    text(end - rest[1]!.length);
    segments.push({ kind: 'bracket', text: '', start: done, end });
    done = end;
  }
  text(answer.length);

  return {
    text: segments.map((s) => s.text).join(''),
    segments,
    missing: entries.filter((e) => !present.has(e.number)),
    wrongKey: present.size === 0 && segments.some((s) => s.kind === 'unknown'),
    noTags: segments.every((s) => s.kind === 'text'),
  };
}
