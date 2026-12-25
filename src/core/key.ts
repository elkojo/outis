import { isCategory, type Category } from './categories';
import { formatTag } from './tags';
import type { KeyEntry } from './types';

export const KEY_VERSION = 1;

/** Wording of the key in one interface language. */
export interface KeyTexts {
  title: string;
  intro: string[];
  aiWarning: string[];
  handlingTitle: string;
  handling: string[];
  restoreTitle: string;
  /** Contains {url}. */
  restore: string;
  valuesTitle: string;
  columns: [string, string, string, string];
  categories: Record<Category, string>;
}

export type KeyProblem = 'not-a-key' | 'newer-version' | 'damaged-row' | 'duplicate-number';

export class KeyError extends Error {
  constructor(
    readonly problem: KeyProblem,
    /** Line in the key file, counted from 1. */
    readonly line: number | null = null,
  ) {
    super(line === null ? problem : `${problem} (line ${line})`);
  }
}

const escape = (value: string) => value.replace(/[\\|;]/g, '\\$&').replace(/\r?\n|\r/g, '\\n');
const unescape = (value: string) => value.replace(/\\(.)/gs, (_, c: string) => (c === 'n' ? '\n' : c));

/** Splits at a separator that is not escaped. */
function split(line: string, separator: string): string[] {
  const parts: string[] = [];
  let part = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') part += line.slice(i, ++i + 1);
    else if (line[i] === separator) {
      parts.push(part.trim());
      part = '';
    } else part += line[i];
  }
  return [...parts, part.trim()];
}

const two = (n: number) => String(n).padStart(2, '0');
const day = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export const keyFileName = (created: Date) =>
  `OUTIS-KEY-DO-NOT-SHARE_${day(created)}-${two(created.getHours())}${two(created.getMinutes())}.md`;

export function writeKey(entries: KeyEntry[], options: { created: Date; documents: number; siteUrl: string; texts: KeyTexts }): string {
  const { created, documents, siteUrl, texts } = options;
  const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [
    '---',
    `outis-key: ${KEY_VERSION}`,
    `created: ${day(created)}T${two(created.getHours())}:${two(created.getMinutes())}`,
    `documents: ${documents}`,
    '---',
    '',
    `# ${texts.title}`,
    '',
    ...texts.intro,
    '',
    ...texts.aiWarning.map((line) => `> ${line}`),
    '',
    `## ${texts.handlingTitle}`,
    ...texts.handling.map((line) => `- ${line}`),
    '',
    `## ${texts.restoreTitle}`,
    texts.restore.replace('{url}', `${siteUrl}restore/`),
    '',
    `## ${texts.valuesTitle}`,
    row(texts.columns),
    '|---|---|---|---|',
    ...entries.map((e) =>
      row([formatTag(e.category, e.number), texts.categories[e.category], escape(e.value), e.forms.map(escape).join('; ')]),
    ),
    '',
  ].join('\n');
}

const ROW_TAG = /^\\?\[([A-Z]+(?:\\?_[A-Z]+)*)\\?_(\d{4,6})\\?\]$/;

const versionOf = (lines: string[]) => lines.slice(0, 20).map((l) => /^\s*outis-key:\s*(\d+)\s*$/.exec(l)?.[1]).find(Boolean);
/** Whether a text is a key, readable or not. */
export const isKey = (file: string) => versionOf(file.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)) !== undefined;

/** Reads a key, also after it went through a text editor. The table is the only source of truth. */
export function parseKey(file: string): KeyEntry[] {
  const lines = file.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const version = versionOf(lines);
  if (!version) throw new KeyError('not-a-key');
  if (Number(version) > KEY_VERSION) throw new KeyError('newer-version');

  const ruler = lines.findIndex((l) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*){3}\|?\s*$/.test(l));
  if (ruler < 0) throw new KeyError('damaged-row', lines.length);

  const entries: KeyEntry[] = [];
  const seen = new Set<number>();
  for (let i = ruler + 1; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line) continue;
    // Some editors drop the outer bars.
    const cells = split(line.replace(/^\|/, ''), '|');
    if (cells.at(-1) === '' && cells.length > 4) cells.pop();
    const tag = ROW_TAG.exec(cells[0] ?? '');
    const category = tag?.[1]!.replaceAll('\\', '');
    if (!tag || cells.length < 3 || cells.length > 4 || !cells[2] || !category || !isCategory(category)) {
      throw new KeyError('damaged-row', i + 1);
    }
    const number = Number(tag[2]);
    if (seen.has(number)) throw new KeyError('duplicate-number', i + 1);
    seen.add(number);
    entries.push({
      number,
      category,
      value: unescape(cells[2]),
      forms: split(cells[3] ?? '', ';').filter(Boolean).map(unescape),
    });
  }
  return entries;
}
