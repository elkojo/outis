import { defaultCanvasFactory, readPdf, type CanvasFactory, type PdfAssetPaths, type PdfExtraction } from '@doccloak/core/pdf';
import { AnnotationMode, getDocument, GlobalWorkerOptions, OPS, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { siteAssets } from './pdf-assets';
import { openProblem } from './pdf-problem';
import { OpenError } from './source';

/** Text that is in the file, but that nobody sees on the page. */
export interface HiddenText {
  /** Counted from 0. */
  page: number;
  text: string;
  /** Under something dark, or without any contrast: white on white, or beside the page. */
  look: 'covered' | 'invisible';
}
export interface Inspection {
  pages: number;
  hidden: HiddenText[];
  /** Pages on which a picture goes on below a dark area. */
  pictures: number[];
  /** Pages that are only pictures. They have no text to find, and what they show was not read. */
  unread: number[];
  /** What the file says next to its pages. */
  beside: { where: 'properties' | 'notes' | 'bookmarks' | 'attachments'; text: string }[];
  /** Words of an earlier version that is still stored in the file, and that the last version does not have. */
  older: string[];
}

export interface InspectHost {
  assets: PdfAssetPaths;
  canvasFactory?: CanvasFactory;
}
export interface InspectOptions {
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

/** Pixels per point. Small print needs enough of them to tell a letter from a plain area. */
const SCALE = 2;
const MOST_PIXELS = 24e6;
/** Spread of the brightness, 0 to 127. Letters reach 60 and more, a plain area in a compressed scan stays below 5. */
const PLAIN = 8;
const DARK = 110;
/** Older versions to look at, the latest first. */
const VERSIONS = 10;

/**
 * Checks a PDF somebody has already blacked out. It does not matter how the cover was made. A word that is in the file has
 * to be visible on the finished page. Where it should stand and there is only a plain area, it is covered.
 */
export async function inspectPdf(file: File, { onProgress, signal }: InspectOptions = {}, host: InspectHost = { assets: siteAssets() }): Promise<Inspection> {
  const read = await readPdf(file, host).catch((error: unknown) => {
    throw new OpenError(openProblem(error));
  });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { assets, canvasFactory = defaultCanvasFactory() } = host;
  const result: Inspection = { pages: read.pages.length, hidden: [], pictures: [], unread: read.pages.filter((p) => p.imageOnly).map((p) => p.index), beside: [], older: [] };
  await withPdf(bytes, assets, async (doc) => {
    for (let index = 0; index < doc.numPages; index++) {
      signal?.throwIfAborted();
      onProgress?.(index, doc.numPages);
      const page = await doc.getPage(index + 1);
      const shown = await draw(page, canvasFactory);
      result.hidden.push(...hiddenWords(read, index, shown));
      if (read.pages[index]!.hasImages && (await pictureBelow(page, shown, canvasFactory))) result.pictures.push(index);
      page.cleanup();
    }
    result.beside = await besidePages(doc);
    result.older = await olderWords(doc, bytes, assets);
  });
  onProgress?.(result.pages, result.pages);
  return result;
}

async function withPdf<T>(bytes: Uint8Array, assets: PdfAssetPaths, work: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
  if (assets.pdfjsWorkerUrl) GlobalWorkerOptions.workerSrc = assets.pdfjsWorkerUrl;
  const task = getDocument({
    data: bytes.slice(),
    standardFontDataUrl: assets.standardFontDataUrl,
    wasmUrl: assets.wasmUrl,
    useSystemFonts: false,
    disableFontFace: true,
    useWorkerFetch: false,
    verbosity: 0,
  });
  try {
    return await work(await task.promise);
  } finally {
    await task.destroy();
  }
}

// ------------------------------------------------------------------ the page as a reader sees it

interface Shown {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  scale: number;
  /** From the file to the pixels. */
  transform: number[];
}

async function draw(page: PDFPageProxy, factory: CanvasFactory, only?: (index: number) => boolean): Promise<Shown> {
  const size = page.getViewport({ scale: 1 });
  const scale = Math.min(SCALE, Math.sqrt(MOST_PIXELS / (size.width * size.height)));
  const viewport = page.getViewport({ scale });
  const [width, height] = [Math.ceil(viewport.width), Math.ceil(viewport.height)];
  const { canvas, context, getImageData } = factory.create(width, height);
  await page.render({
    canvas: (canvas ?? null) as HTMLCanvasElement | null,
    canvasContext: context as unknown as CanvasRenderingContext2D,
    viewport,
    // Boxes are often drawn as notes, which every reader shows and anybody can take away again.
    annotationMode: only ? AnnotationMode.DISABLE : AnnotationMode.ENABLE,
    background: 'rgb(255,255,255)',
    ...(only && { operationsFilter: only }),
  }).promise;
  return { width, height, data: getImageData(), scale, transform: viewport.transform as number[] };
}

/** Mean and spread of the brightness at some points. Colours count by their strongest difference. */
function look(points: number[], data: Uint8ClampedArray): { mean: number; spread: number } {
  let mean = 0;
  let spread = 0;
  for (const channel of [0, 1, 2]) {
    let [sum, squares] = [0, 0];
    for (const p of points) {
      const v = data[p + channel]!;
      sum += v;
      squares += v * v;
    }
    const average = sum / points.length;
    mean += average / 3;
    spread = Math.max(spread, Math.sqrt(Math.max(0, squares / points.length - average * average)));
  }
  return { mean, spread };
}

function hiddenWords(read: PdfExtraction, index: number, shown: Shown): HiddenText[] {
  const { textStart, textEnd } = read.pages[index]!;
  const text = read.plainText;
  const [a, b, c, d, e, f] = shown.transform as [number, number, number, number, number, number];
  const looks = new Map<number, HiddenText['look'] | null>();
  for (const run of read.runs) {
    // Text inside a pattern has no place on the page.
    if (run.page !== index || run.space) continue;
    run.glyphs.forEach((glyph, i) => {
      const at = run.textOffsets[i]!;
      if (!(at >= textStart && at < textEnd) || !/[\p{L}\p{N}]/u.test(text[at]!)) return;
      // The band in which every letter has ink: just above the line, up to the height of an "x".
      const points: number[] = [];
      for (let row = 0; row < 6; row++) for (let column = 0; column < 12; column++) {
        const along = (((column + 0.5) / 12) * glyph.width) / 1000;
        const up = 0.06 + row * 0.075;
        const x = glyph.x + along * run.emX[0] + up * run.emY[0];
        const y = glyph.y + along * run.emX[1] + up * run.emY[1];
        const [px, py] = [Math.floor(a * x + c * y + e), Math.floor(b * x + d * y + f)];
        if (px >= 0 && py >= 0 && px < shown.width && py < shown.height) points.push(4 * (py * shown.width + px));
      }
      if (points.length < 24) return void looks.set(at, 'invisible');
      const { mean, spread } = look(points, shown.data);
      looks.set(at, spread >= PLAIN ? null : mean < DARK ? 'covered' : 'invisible');
    });
  }

  const found: (HiddenText & { end: number })[] = [];
  for (const { 0: word, index: from } of text.slice(textStart, textEnd).matchAll(/\S+/gu)) {
    const start = textStart + from;
    const letters = [...word].map((_, i) => looks.get(start + i)).filter((l) => l !== undefined);
    const hidden = letters.filter((l) => l !== null);
    // A box that only touches the first letter hides no word.
    if (!hidden.length || hidden.length < 0.6 * letters.length) continue;
    const kind = hidden.filter((l) => l === 'covered').length * 2 >= hidden.length ? 'covered' : 'invisible';
    const last = found.at(-1);
    if (last?.look === kind && !text.slice(last.end, start).includes('\n')) Object.assign(last, { text: `${last.text} ${word}`, end: start + word.length });
    else found.push({ page: index, text: word, look: kind, end: start + word.length });
  }
  return found.map(({ end: _, ...h }) => h);
}

/** Draws only the pictures of a page. Where one shows something that a dark area hides on the finished page, it can be taken out. */
async function pictureBelow(page: PDFPageProxy, shown: Shown, factory: CanvasFactory): Promise<boolean> {
  const { fnArray, argsArray } = await page.getOperatorList({ annotationMode: AnnotationMode.DISABLE });
  const text = new Set<number>([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText, OPS.shadingFill]);
  // A path that only cuts out a shape has to stay, or the picture would be drawn in the wrong place.
  const bare = await draw(page, factory, (i) => !text.has(fnArray[i]!) && !(fnArray[i] === OPS.constructPath && (argsArray[i] as unknown[])[0] !== OPS.endPath));
  const cell = Math.round(3 * shown.scale);
  let cells = 0;
  for (let y = 0; y + cell <= shown.height; y += cell) for (let x = 0; x + cell <= shown.width; x += cell) {
    // Most of a page is white. One bright pixel, all colours together, is enough to go on.
    const first = 4 * (y * shown.width + x);
    if (shown.data[first]! + shown.data[first + 1]! + shown.data[first + 2]! > 3 * (DARK + 50)) continue;
    const points: number[] = [];
    for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) points.push(4 * ((y + j) * shown.width + x + i));
    const above = look(points, shown.data);
    if (above.mean < DARK && above.spread < PLAIN && look(points, bare.data).spread > 25) cells++;
  }
  return cells >= 10;
}

// ------------------------------------------------------------------ next to the pages

async function besidePages(doc: PDFDocumentProxy): Promise<Inspection['beside']> {
  const found: Inspection['beside'] = [];
  const add = (where: Inspection['beside'][number]['where'], text: unknown) => {
    const clean = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
    if (clean && !found.some((f) => f.where === where && f.text === clean)) found.push({ where, text: clean });
  };
  const info = (await doc.getMetadata()).info as Record<string, unknown>;
  for (const name of ['Title', 'Author', 'Subject', 'Keywords']) add('properties', info[name]);
  for (let number = 1; number <= doc.numPages; number++) {
    for (const note of await (await doc.getPage(number)).getAnnotations()) {
      // A form field and a link are visible, or lead somewhere. A note has an author and a text of its own.
      if (note.subtype === 'Widget' || note.subtype === 'Link') continue;
      for (const part of [note.titleObj, note.contentsObj]) add('notes', part?.str);
    }
  }
  type Outline = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>;
  const bookmarks = (items: Outline | undefined): void => (items ?? []).forEach((item) => {
    add('bookmarks', item.title);
    bookmarks(item.items as Outline);
  });
  bookmarks(await doc.getOutline());
  for (const id of (await doc.getAttachments())?.keys() ?? []) add('attachments', id);
  return found;
}

async function textOf(doc: PDFDocumentProxy): Promise<string> {
  const pages: string[] = [];
  for (let number = 1; number <= doc.numPages; number++) {
    const { items } = await (await doc.getPage(number)).getTextContent({ includeMarkedContent: false });
    pages.push(items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join(''));
  }
  return pages.join('\n');
}

/** Many programs only append their changes. Cut off at an earlier end, the file opens as it was before. */
async function olderWords(doc: PDFDocumentProxy, bytes: Uint8Array, assets: PdfAssetPaths): Promise<string[]> {
  const ends: number[] = [];
  const mark = [...'%%EOF'].map((c) => c.charCodeAt(0));
  for (let at = bytes.indexOf(mark[0]!); at >= 0; at = bytes.indexOf(mark[0]!, at + 1)) if (mark.every((c, i) => bytes[at + i] === c)) ends.push(at + mark.length);
  if (ends.length < 2) return [];
  const words = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];
  const now = new Set(words(await textOf(doc)));
  const found = new Set<string>();
  for (const end of ends.slice(0, -1).slice(-VERSIONS)) {
    // Not every such mark ends a whole file. What does not open is no version.
    const before = await withPdf(bytes.subarray(0, end), assets, textOf).catch(() => '');
    for (const line of before.split('\n')) {
      const gone = [...line.matchAll(/\S+/gu)].filter(([word]) => words(word).some((w) => !now.has(w)));
      let [phrase, last] = ['', -1];
      for (const m of gone) {
        if (last >= 0 && line.slice(last, m.index).trim() === '') phrase += ` ${m[0]}`;
        else {
          if (phrase) found.add(phrase);
          phrase = m[0];
        }
        last = m.index + m[0].length;
      }
      if (phrase) found.add(phrase);
    }
  }
  return [...found];
}
