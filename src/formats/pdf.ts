import {
  applyPdfEdits,
  openPdfPreview,
  PdfVerifyError,
  pixelRectToUserRect,
  readPdf,
  userRectToPixelRect,
  writeAnonymizedPdfWithReport,
  type CanvasFactory,
  type PdfAssetPaths,
  type PdfExtraction,
  type PdfPageInfo,
  type PdfPreview,
  type VerifyFinding,
} from '@doccloak/core/pdf';
import { isDistinctive } from '../core/document';
import type { Area, Cut, Outcome } from '../core/review';
import { guessLanguage } from '../detect/language';
import type { Language } from '../i18n';
import type { Readers } from '../ocr/readers';
import { repair } from '../ocr/repair';
import { needsReading, readAgain, readScan } from '../ocr/scan';
import { blocksToMarkdown, markdownFile } from './markdown-file';
import { siteAssets } from './pdf-assets';
import { checkPdf, checkPictures } from './pdf-check';
import { back, isScan, layOut, measure, upright, type Glyphs } from './pdf-layout';
import { everyValue, LeakError, OpenError, valuesToReplace, type Box, type Doubt, type DrawnPage, type Pages, type Reading, type SourceDocument, type Unreadable, type WriteOptions } from './source';

const PDF = 'application/pdf';

/** What the engines need from around them. In the browser all of it comes from our site. */
export interface PdfHost {
  assets: PdfAssetPaths;
  canvasFactory?: CanvasFactory;
  startReaders(language: Language, pages: number): Promise<Readers>;
}
const site = (): PdfHost => ({ assets: siteAssets(), startReaders: async (language, pages) => (await import('../ocr/site')).siteReaders(language, pages) });

/** Measured: above 90 about one letter in a hundred is wrong, at 80 one in thirty, below 55 most of the page. */
const HARD_TO_READ = 88;
/** What comes out below this is no text any more. The page counts as not read. */
const NOT_READ = 60;

export async function openPdf(file: File, reading: Reading, { startReaders, ...host }: PdfHost = site()): Promise<SourceDocument> {
  const { assets } = host;
  let read = await readPdf(file, host).catch((error: unknown) => {
    const code = (error as { code?: string }).code;
    throw new OpenError(code === 'encrypted' ? 'pdf-locked' : code === 'too-large' ? 'too-large' : 'pdf-damaged');
  });
  let gibberish: number[] = [];
  let doubts: Doubt[] = needsReading(read).map((page) => ({ page, kind: 'picture-unread' }));
  const language = doubts.length ? await reading.ask(doubts.map((d) => d.page), !read.empty) : null;
  if (language) {
    const readers = await startReaders(language, doubts.length);
    try {
      const scan = await readScan(file, read, readers, { ...host, onProgress: reading.onProgress, signal: reading.signal });
      read = scan.read;
      gibberish = [...scan.confidence].filter(([, sure]) => sure < NOT_READ).map(([page]) => page);
      doubts = [...scan.confidence].filter(([, sure]) => sure >= NOT_READ && sure < HARD_TO_READ).map(([page]) => ({ page, kind: 'hard-to-read' }));
    } finally {
      void readers.stop();
    }
  }
  if (read.empty) throw new OpenError(read.pages.some((p) => p.hasImages) ? 'pdf-scan' : 'empty');
  // A page that is a picture and nothing else is listed as unreadable, with a decision of its own.
  doubts = doubts.filter((d) => !read.pages[d.page]!.imageOnly || read.pages[d.page]!.ocrWholePage).sort((a, b) => a.page - b.page);
  const glyphs = measure(read.plainText.length, read.runs, read.pages);
  const scanned = read.pages.filter(isScan);
  const { text: laidOut, blocks } = layOut(read.plainText, glyphs, read.pages);
  const text = scanned.reduce((t, p) => t.slice(0, p.textStart) + repair(t.slice(p.textStart, p.textEnd)) + t.slice(p.textEnd), laidOut);

  const write = async (outcome: Outcome, { includeUnreadable: allowUnredactable = false, onCheck }: WriteOptions): Promise<Blob> => {
    if (outcome.leaks.length) throw new LeakError(outcome.leaks.map((l) => ({ where: 'text', text: l.text })));
    const { pages, areas } = outcome.cut;
    const { extraction, kept } = applyPdfEdits(read, { removedPages: [...pages], regions: [...areas] });
    const [places, values, all] = [moved(outcome.replacements, kept), valuesToReplace(outcome), everyValue(outcome)];
    // The engine takes every remaining copy for a leak, also one that the user left visible. So it first proves on a trial
    // file with all copies hidden that nothing stays behind. The real file differs only in those copies, and our check counts them.
    const someShown = values.length < all.length;
    const engine = async (wanted: typeof all, skipVerify: boolean) => (await writeAnonymizedPdfWithReport(extraction, places, wanted, { ...host, allowUnredactable, skipVerify })).blob;
    const proven = (wanted: typeof all) =>
      engine(wanted, false).catch((error: unknown) => {
        if (error instanceof PdfVerifyError && error.findings.length && error.findings.every(provesNothing)) return engine(wanted, true);
        throw error;
      });
    try {
      let blob = await proven(all);
      if (someShown) blob = await engine(values, true);
      const problems = await checkPdf(new Uint8Array(await blob.arrayBuffer()), outcome.entries, outcome.visible, assets);
      if (problems.length) throw new LeakError(problems);
      const painted = paintedPages(read, outcome);
      if (painted.length) await checkPainted(new Uint8Array(await blob.arrayBuffer()), painted, outcome, onCheck);
      return blob;
    } catch (error) {
      if (error instanceof PdfVerifyError) throw new LeakError(error.findings.filter((f) => !provesNothing(f)).map((f) => ({ where: f.where, text: f.needle })));
      throw error;
    }
  };

  /** Text cannot tell whether the right place in a picture was painted over. So the finished pages are read once more. */
  const checkPainted = async (bytes: Uint8Array, pages: number[], outcome: Outcome, onProgress: WriteOptions['onCheck']) => {
    const guess = guessLanguage(text);
    const readers = await startReaders(language ?? (guess === 'other' ? 'en' : guess), pages.length);
    try {
      const problems = checkPictures(await readAgain(bytes, pages, readers, { ...host, ...(onProgress && { onProgress }) }), outcome.entries, outcome.visible);
      if (problems.length) throw new LeakError(problems);
    } finally {
      void readers.stop();
    }
  };

  return {
    kind: 'pdf',
    hardBreaks: true,
    text,
    blocks,
    unreadable: [...unreadableParts(read), ...gibberish.map((page) => ({ part: `page ${page + 1}`, kind: 'scanned-page' as const, page }))],
    pictures: read.pages.filter((p) => p.hasImages).length,
    deletions: 0,
    dropped: (['annotations', 'form-fields', 'attachments', 'signatures'] as const).filter((kind) => read.removed.some((r) => r.kind === kind)),
    pages: pagesOf(read, glyphs, assets),
    scanned: scanned.map((p) => p.index),
    doubts,
    write: async (outcome, options = {}) => ({ name: 'outis-document.pdf', type: PDF, data: await write(outcome, options) }),
    writeMarkdown: async (outcome) => {
      if (outcome.leaks.length) throw new LeakError(outcome.leaks.map((l) => ({ where: 'text', text: l.text })));
      return markdownFile(blocksToMarkdown(blank(text, outcome.cut), blocks, outcome.replacements), outcome);
    },
  };
}

/** One entry per page. The engine sums them up in English sentences. */
function unreadableParts({ unredactablePages, unredactable }: PdfExtraction): Unreadable[] {
  return (unredactablePages ?? unredactable).map(({ part, kind }) => {
    const page = /^page (\d+)$/.exec(part)?.[1];
    return { part, kind, ...(page ? { page: Number(page) - 1 } : {}) };
  });
}

/**
 * The engine also searches the technical parts of the file. There "29" is found in every font table that says
 * "29 beginbfchar", so a short number alone proves nothing. The text of the pages is searched on its own, and a find there
 * always counts.
 */
export const provesNothing = ({ pass, needle }: Pick<VerifyFinding, 'pass' | 'needle'>) =>
  (pass === 'stream-bytes' || pass === 'string-bytes') && needle !== '' && !isDistinctive(needle);

/** Pages of the finished file on which a value was painted over in a picture. */
function paintedPages({ pages }: PdfExtraction, { cut, replacements }: Outcome): number[] {
  const left = pages.filter((p) => !cut.pages.includes(p.index));
  return left.flatMap((p, index) => ((isScan(p) || p.ocrReadWords) && replacements.some((r) => r.start < p.textEnd && r.end > p.textStart) ? [index] : []));
}

const blank = (text: string, { gone }: Cut) => gone.reduce((t, g) => t.slice(0, g.start) + ' '.repeat(g.end - g.start) + t.slice(g.end), text);

type Kept = ReturnType<typeof applyPdfEdits>['kept'];

/** Replacements at their place in the text that is left. If half a name lies under an area, the other half gets the tag. */
function moved(replacements: Outcome['replacements'], kept: Kept): Outcome['replacements'] {
  return replacements.flatMap(({ start, end, replacement }) => {
    const pieces = kept
      .map((k) => ({ start: Math.max(start, k.from) - k.from + k.to, end: Math.min(end, k.from + k.length) - k.from + k.to }))
      .filter((p) => p.end > p.start);
    return pieces.length ? [{ start: pieces[0]!.start, end: pieces.at(-1)!.end, replacement }] : [];
  });
}

function pagesOf(read: PdfExtraction, glyphs: Glyphs, assets: PdfAssetPaths): Pages {
  let preview: Promise<PdfPreview> | null = null;
  return {
    shapes: read.pages.map((p) => (p.rotate % 180 ? p.height / p.width : p.width / p.height)),

    async draw(index, canvas, width): Promise<DrawnPage> {
      const pages = await (preview ??= openPdfPreview(read, { assets }));
      const picture = await pages.render(index, width / (await pages.pageSize(index)).width);
      [canvas.width, canvas.height] = [picture.widthPx, picture.heightPx];
      canvas.getContext('2d')!.drawImage(picture.canvas.canvas as CanvasImageSource, 0, 0);

      const { widthPx, heightPx, transform } = picture;
      const page = read.pages[index]!;
      const toBox = (rect: Area['rect']): Box => {
        const { x0, y0, x1, y1 } = userRectToPixelRect(transform, rect);
        return { left: x0 / widthPx, top: y0 / heightPx, width: (x1 - x0) / widthPx, height: (y1 - y0) / heightPx };
      };
      return {
        toBox,
        toRect: ({ left, top, width: w, height: h }) =>
          pixelRectToUserRect(transform, { x0: left * widthPx, y0: top * heightPx, x1: (left + w) * widthPx, y1: (top + h) * heightPx }),
        boxesOf: ({ start, end }) => {
          const { textStart, textEnd, rotate } = page;
          // The reader sets the last letter of a word and the comma after it almost on the same spot.
          const comma = isScan(page) ? /^[^\p{L}\p{N}\s]*/u.exec(read.plainText.slice(end, textEnd))![0].length : 0;
          return linesOf(glyphs, Math.max(start, textStart), Math.min(end + comma, textEnd), rotate).map(toBox);
        },
        read: isScan(page) ? linesOf(glyphs, page.textStart, page.textEnd, page.rotate).map(toBox) : [],
        wordAt: (left, top) => {
          const { x0, y0 } = pixelRectToUserRect(transform, { x0: left * widthPx, y0: top * heightPx, x1: left * widthPx, y1: top * heightPx });
          return wordAt(read.plainText, glyphs, page, upright(page.rotate)(x0, y0));
        },
      };
    },

    cut(pages, areas) {
      const { kept } = applyPdfEdits(read, { removedPages: [...pages], regions: [...areas] });
      const gone: { start: number; end: number }[] = [];
      let at = 0;
      for (const k of kept) {
        if (k.from > at) gone.push({ start: at, end: k.from });
        at = k.from + k.length;
      }
      if (at < read.plainText.length) gone.push({ start: at, end: read.plainText.length });
      return { pages, areas, gone };
    },
  };
}

function wordAt(text: string, g: Glyphs, { textStart, textEnd }: PdfPageInfo, [x, y]: [number, number]): { start: number; end: number } | null {
  for (let at = textStart; at < textEnd; at++) {
    const [low, size] = [g.y[at]!, g.size[at]!];
    if (!(x >= g.left[at]! && x <= g.right[at]! && y >= low - 0.25 * size && y <= low + 0.85 * size) || /\s/.test(text[at]!)) continue;
    const start = at - /\S*$/.exec(text.slice(textStart, at))![0].length;
    const [word] = /^\S+/.exec(text.slice(start, textEnd))!;
    // Not the comma after the name.
    const [bare] = /[\p{L}\p{N}](?:.*[\p{L}\p{N}])?/u.exec(word) ?? [word];
    return { start: start + word.indexOf(bare), end: start + word.indexOf(bare) + bare.length };
  }
  return null;
}

/** Rectangles around the characters from `start` to `end`, one for each line. */
function linesOf(g: Glyphs, start: number, end: number, rotate: number): Area['rect'][] {
  const lines: { left: number; right: number; y: number; size: number }[] = [];
  for (let at = start; at < end; at++) {
    const [left, right, y, size] = [g.left[at]!, g.right[at]!, g.y[at]!, g.size[at]!];
    if (Number.isNaN(left)) continue;
    const line = lines.at(-1);
    if (line && Math.abs(line.y - y) < 0.5 * size && left > line.left - size) Object.assign(line, { right: Math.max(line.right, right), size: Math.max(line.size, size) });
    else lines.push({ left, right, y, size });
  }
  return lines.map(({ left, right, y, size }) => {
    const [a, b] = [back(rotate)(left - 0.05 * size, y - 0.25 * size), back(rotate)(right + 0.05 * size, y + 0.85 * size)];
    return { x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) };
  });
}
