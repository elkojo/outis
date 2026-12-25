import {
  applyPdfEdits,
  openPdfPreview,
  PdfVerifyError,
  pixelRectToUserRect,
  readPdf,
  userRectToPixelRect,
  writeAnonymizedPdfWithReport,
  type PdfAssetPaths,
  type PdfExtraction,
  type PdfPreview,
} from '@doccloak/core/pdf';
import type { Area, Cut, Outcome } from '../core/review';
import { blocksToMarkdown, markdownFile } from './markdown-file';
import { siteAssets } from './pdf-assets';
import { checkPdf } from './pdf-check';
import { back, layOut, measure, type Glyphs } from './pdf-layout';
import { everyValue, LeakError, OpenError, valuesToReplace, type Box, type DrawnPage, type Pages, type SourceDocument, type Unreadable } from './source';

const PDF = 'application/pdf';

export async function openPdf(file: File, assets: PdfAssetPaths = siteAssets()): Promise<SourceDocument> {
  const read = await readPdf(file, { assets }).catch((error: unknown) => {
    const code = (error as { code?: string }).code;
    throw new OpenError(code === 'encrypted' ? 'pdf-locked' : code === 'too-large' ? 'too-large' : 'pdf-damaged');
  });
  if (read.empty) throw new OpenError(read.pages.some((p) => p.hasImages) ? 'pdf-scan' : 'empty');
  const glyphs = measure(read.plainText.length, read.runs, read.pages);
  const { text, blocks } = layOut(read.plainText, glyphs, read.pages);

  const write = async (outcome: Outcome, allowUnredactable: boolean): Promise<Blob> => {
    if (outcome.leaks.length) throw new LeakError(outcome.leaks.map((l) => ({ where: 'text', text: l.text })));
    const { pages, areas } = outcome.cut;
    const { extraction, kept } = applyPdfEdits(read, { removedPages: [...pages], regions: [...areas] });
    const [places, values, all] = [moved(outcome.replacements, kept), valuesToReplace(outcome), everyValue(outcome)];
    // The engine takes every remaining copy for a leak, also one that the user left visible. So it first proves on a trial
    // file with all copies hidden that nothing stays behind. The real file differs only in those copies, and our check counts them.
    const someShown = values.length < all.length;
    try {
      if (someShown) await writeAnonymizedPdfWithReport(extraction, places, all, { assets, allowUnredactable });
      const { blob } = await writeAnonymizedPdfWithReport(extraction, places, values, { assets, allowUnredactable, skipVerify: someShown });
      const problems = await checkPdf(new Uint8Array(await blob.arrayBuffer()), outcome.entries, outcome.visible, assets);
      if (problems.length) throw new LeakError(problems);
      return blob;
    } catch (error) {
      if (error instanceof PdfVerifyError) throw new LeakError(error.findings.map((f) => ({ where: f.where, text: f.needle })));
      throw error;
    }
  };

  return {
    kind: 'pdf',
    hardBreaks: true,
    text,
    blocks,
    unreadable: unreadableParts(read),
    pictures: read.pages.filter((p) => p.hasImages).length,
    deletions: 0,
    dropped: (['annotations', 'form-fields', 'attachments', 'signatures'] as const).filter((kind) => read.removed.some((r) => r.kind === kind)),
    pages: pagesOf(read, glyphs, assets),
    write: async (outcome, options) => ({ name: 'outis-document.pdf', type: PDF, data: await write(outcome, options?.includeUnreadable ?? false) }),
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
      const toBox = (rect: Area['rect']): Box => {
        const { x0, y0, x1, y1 } = userRectToPixelRect(transform, rect);
        return { left: x0 / widthPx, top: y0 / heightPx, width: (x1 - x0) / widthPx, height: (y1 - y0) / heightPx };
      };
      return {
        toBox,
        toRect: ({ left, top, width: w, height: h }) =>
          pixelRectToUserRect(transform, { x0: left * widthPx, y0: top * heightPx, x1: (left + w) * widthPx, y1: (top + h) * heightPx }),
        boxesOf: ({ start, end }) => {
          const { textStart, textEnd, rotate } = read.pages[index]!;
          return linesOf(glyphs, Math.max(start, textStart), Math.min(end, textEnd), rotate).map(toBox);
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
