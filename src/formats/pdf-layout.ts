import type { GlyphRun, PdfPageInfo } from '@doccloak/core/pdf';
import type { Block } from './source';

/**
 * A PDF knows where each letter stands, but not what a paragraph is. This finds out: which line breaks are only the edge
 * of the page, what is a heading, and which words stand in columns. Detection, review and Markdown all rest on it.
 */
export interface Layout {
  /** As long as the text it came from, so every position stays valid. Breaks inside a paragraph are gone. */
  text: string;
  blocks: Block[];
}

interface Line {
  start: number;
  end: number;
  page: number;
  /** In points, from the left and the bottom of the page. Null if the text has no straight place on the page. */
  place: { left: number; right: number; y: number; size: number } | null;
  /** Usual distance to the next line for text of this size. */
  spacing: number;
  /** More than one if there are wide gaps between the words. */
  cells: { start: number; end: number }[];
}

const BULLET = /^\s*(?:[•●▪■◦‣∙·*–-]|\d{1,3}[.)]|\p{L}\))\s+(?!\d)/u;
/** Two characters that vanish for the detection: the hyphen at the end of a line, and the break after it. */
const [GONE_HYPHEN, GONE_BREAK] = ['\u00AD', '\u200B'];

export function layOut(plain: string, glyphs: Glyphs, pages: PdfPageInfo[]): Layout {
  const lines = findLines(plain, pages, glyphs);
  setSpacing(lines);
  // Scanned pages can each have their own scale, so there a heading is large compared with its page.
  const usual = bodySize(lines);
  const scans = new Map(pages.filter(isScan).map((p) => [p.index, bodySize(lines.filter((l) => l.page === p.index))]));
  const bodyOf = (l: Line) => scans.get(l.page) ?? usual;
  const sizeOf = (l: Line) => Math.round((l.place!.size * usual) / bodyOf(l));
  const headings = [...new Set(lines.filter((l) => isLarge(l, bodyOf(l))).map(sizeOf))].sort((a, b) => b - a);

  const text = plain.split('');
  // A space where the letters stand close together is not one: an invisible hyphen, or a word written in two pieces.
  // In a scan the places of the letters are too rough for that, and the reader knows its spaces.
  const read = pages.filter(isScan);
  for (const m of plain.matchAll(/(?<=\p{L}) (?=\p{L})/gu)) {
    if (read.some((p) => m.index >= p.textStart && m.index < p.textEnd)) continue;
    if (glyphs.left[m.index + 1]! - glyphs.right[m.index - 1]! < 0.05 * glyphs.size[m.index + 1]!) text[m.index] = GONE_BREAK;
  }
  const blocks: Block[] = [];
  let row = 0;
  lines.forEach((line, i) => {
    const last = blocks.at(-1);
    if (i > 0 && last && wraps(plain, lines, i - 1, glyphs)) {
      const at = lines[i - 1]!.end;
      if (/\p{Ll}-$/u.test(plain.slice(at - 2, at)) && /\p{Ll}/u.test(plain[line.start]!)) [text[at - 1], text[at]] = [GONE_HYPHEN, GONE_BREAK];
      // "19-" and "2000145399/0800" belong together as they are. A space before the break is enough of a space.
      else text[at] = /[\s/-]/.test(plain[at - 1]!) && !/\s-$/.test(plain.slice(at - 2, at)) ? GONE_BREAK : ' ';
      last.end = line.end;
      return;
    }
    if (line.cells.length > 1) {
      row++;
      for (const cell of line.cells) blocks.push({ ...cell, kind: 'cell', part: 'body', page: line.page, row });
      return;
    }
    const block: Block = { start: line.start, end: line.end, kind: 'paragraph', part: 'body', page: line.page };
    if (isLarge(line, bodyOf(line))) Object.assign(block, { kind: 'heading', level: Math.min(3, headings.indexOf(sizeOf(line)) + 1) });
    blocks.push(block);
  });
  return { text: text.join(''), blocks };
}

/** Position of each character, as the reader sees the page: turned upright, in points from the left and the bottom. */
export interface Glyphs {
  left: Float64Array;
  right: Float64Array;
  y: Float64Array;
  size: Float64Array;
}

type Turn = (x: number, y: number) => [number, number];
const KEEP: Turn = (x, y) => [x, y];
/** From the file to the upright page, and back. A page can be stored lying on its side. */
const UPRIGHT: Record<number, Turn> = { 90: (x, y) => [y, -x], 180: (x, y) => [-x, -y], 270: (x, y) => [-y, x] };
const BACK: Record<number, Turn> = { 90: (x, y) => [-y, x], 180: (x, y) => [-x, -y], 270: (x, y) => [y, -x] };
export const upright = (rotate: number) => UPRIGHT[rotate] ?? KEEP;
export const back = (rotate: number) => BACK[rotate] ?? KEEP;

/** Its text was read from the picture, by us or by the program that made the file. */
export const isScan = (page: PdfPageInfo) => page.ocrText || Boolean(page.ocrWholePage);

export function measure(length: number, runs: GlyphRun[], pages: PdfPageInfo[]): Glyphs {
  const make = () => new Float64Array(length).fill(NaN);
  const out = { left: make(), right: make(), y: make(), size: make() };
  for (const run of runs) {
    const turn = upright(pages[run.page]?.rotate ?? 0);
    const [along, across] = turn(run.emX[0], run.emX[1]);
    // Only upright text of the page itself. The rest keeps its own lines.
    if (run.space || run.vertical || along <= 0 || Math.abs(across) > 0.01 * along) continue;
    const size = Math.hypot(run.emY[0], run.emY[1]);
    run.glyphs.forEach((glyph, i) => {
      const at = run.textOffsets[i]!;
      if (!(at >= 0 && at < length)) return;
      const [x, y] = turn(glyph.x, glyph.y);
      out.left[at] = x;
      out.right[at] = x + (along * glyph.width) / 1000;
      out.y[at] = y;
      out.size[at] = size;
    });
  }
  for (const page of pages.filter(isScan)) evenSizes(out.size.subarray(page.textStart, page.textEnd));
  return out;
}

/** In a scan, size is guessed from the tallest letter of a line, so "a" on its own looks small. */
function evenSizes(sizes: Float64Array) {
  const known = sizes.filter((s) => !Number.isNaN(s)).sort();
  const usual = known[known.length >> 1]!;
  sizes.forEach((s, i) => s > 0.5 * usual && s < 1.3 * usual && (sizes[i] = usual));
}

function findLines(plain: string, pages: PdfPageInfo[], g: Glyphs): Line[] {
  const lines: Line[] = [];
  for (const page of pages) {
    let start = page.textStart;
    for (const content of plain.slice(page.textStart, page.textEnd).split('\n')) {
      const end = start + content.length;
      if (content.trim()) lines.push(readLine(plain, start, end, page.index, g));
      start = end + 1;
    }
  }
  return lines;
}

function readLine(plain: string, start: number, end: number, page: number, g: Glyphs): Line {
  let place: Line['place'] = null;
  const gaps: { after: number; before: number; width: number }[] = [];
  let before = -1;
  for (let at = start; at < end; at++) {
    if (Number.isNaN(g.left[at]) || /\s/.test(plain[at]!)) continue;
    const [left, right, y, size] = [g.left[at]!, g.right[at]!, g.y[at]!, g.size[at]!];
    if (before >= 0 && at - before > 1 && !BULLET.test(`${plain.slice(start, at)}x`)) gaps.push({ after: before + 1, before: at, width: left - g.right[before]! });
    place = place ? { left: Math.min(place.left, left), right: Math.max(place.right, right), y: place.y, size: Math.max(place.size, size) } : { left, right, y, size };
    before = at;
  }
  const cells: Line['cells'] = [{ start, end }];
  const widths = gaps.map((gap) => gap.width);
  // A narrow justified column stretches all its gaps alike. A table does not.
  const stretched = gaps.length > 1 && Math.max(...widths) < 4 * (place?.size ?? 0) && Math.max(...widths) < 1.04 * Math.min(...widths);
  if (place && !stretched) for (const gap of gaps) {
    if (gap.width < 2 * place.size) continue;
    cells.at(-1)!.end = gap.after;
    cells.push({ start: gap.before, end });
  }
  return { start, end, page, place, spacing: 0, cells };
}

/** The most frequent distance between lines of one size. A paragraph with a little space above it has a larger one. */
function setSpacing(lines: Line[]) {
  const counts = new Map<number, Map<number, number>>();
  const key = (l: Line) => Math.round(l.place!.size * 2);
  lines.forEach((a, i) => {
    const b = lines[i + 1];
    if (!a.place || !b?.place || a.page !== b.page || key(a) !== key(b)) return;
    const step = Math.round((a.place.y - b.place.y) * 2) / 2;
    if (step <= 0.8 * a.place.size || step > 2.2 * a.place.size) return;
    const of = counts.get(key(a)) ?? counts.set(key(a), new Map()).get(key(a))!;
    of.set(step, (of.get(step) ?? 0) + 1);
  });
  for (const l of lines) if (l.place) l.spacing = [...(counts.get(key(l)) ?? [])].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 1.2 * l.place.size;
}

/** The size most of the text is set in. */
function bodySize(lines: Line[]): number {
  const count = new Map<number, number>();
  for (const { place, start, end } of lines) if (place) count.set(Math.round(place.size), (count.get(Math.round(place.size)) ?? 0) + end - start);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}
const isLarge = (line: Line, body: number) => line.place !== null && line.cells.length === 1 && line.place.size >= body * 1.15 && line.end - line.start < 160;

/** Whether the paragraph goes on in the next line, because its next word did not fit any more. */
function wraps(plain: string, lines: Line[], i: number, g: Glyphs): boolean {
  const [a, b] = [lines[i]!, lines[i + 1]!];
  if (!neighbours(a, b) || !a.place || !b.place || BULLET.test(plain.slice(b.start, b.end))) return false;
  const size = a.place.size;
  // Short lines are an address or a signature, whatever stands around them.
  if (a.place.right - a.place.left < 15 * size) return false;
  const line = plain.slice(a.start, a.end);
  if (/[.:;!?]\s*$/u.test(line) && b.place.left - a.place.left > 0.8 * size && !BULLET.test(line)) return false;
  return !fits(plain, a, b, edgeAround(plain, lines, i, g), g);
}

/** Directly below each other, in the same column and size, without an empty line between them. */
function neighbours(a: Line, b: Line): boolean {
  if (!a.place || !b.place || a.page !== b.page || b.start !== a.end + 1 || a.cells.length > 1 || b.cells.length > 1) return false;
  const [size, step] = [a.place.size, a.place.y - b.place.y];
  return Math.abs(b.place.size - size) <= 0.05 * size && step > 0 && step <= 1.15 * a.spacing && Math.abs(a.place.left - b.place.left) <= 3 * size;
}

/** Whether the first word of `b` would have had room at the end of `a`. */
function fits(plain: string, a: Line, b: Line, edge: number, g: Glyphs): boolean {
  const word = /^\s*(\S+)/.exec(plain.slice(b.start, b.end))!;
  const [first, last] = [b.start + word[0].length - word[1]!.length, b.start + word[0].length - 1];
  return a.place!.right + g.right[last]! - g.left[first]! <= edge - 0.5 * a.place!.size;
}

/** The right edge of the column line `i` stands in, as far as the text shows it. */
function edgeAround(plain: string, lines: Line[], i: number, g: Glyphs): number {
  const { page, place } = lines[i]!;
  const right = (some: Line[]) => Math.max(0, ...some.map((l) => l.place!.right));
  const sameLeft = lines.filter((l) => l.place && l.cells.length === 1 && Math.abs(l.place.left - place!.left) < 3 * place!.size);
  const near = sameLeft.filter((l) => l.page === page);
  const wide = right(near.length < 4 ? sameLeft : near);

  // Text in columns has a nearer edge. It counts if most of the lines here end where the next word did not fit.
  let [from, to] = [i, i];
  while (from > 0 && neighbours(lines[from - 1]!, lines[from]!)) from--;
  while (to + 1 < lines.length && neighbours(lines[to]!, lines[to + 1]!)) to++;
  const own = right(lines.slice(from, to + 1));
  if (to - from < 2 || wide - own < 2 * place!.size) return wide;
  let full = 0;
  for (let k = from; k < to; k++) if (!fits(plain, lines[k]!, lines[k + 1]!, own, g)) full++;
  return full >= 0.6 * (to - from) ? own : wide;
}
