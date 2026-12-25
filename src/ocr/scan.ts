import { openPdfPreview, readPdf, type PdfExtraction, type PdfPreview, type PdfReadOptions, type RecognizedLine } from '@doccloak/core/pdf';
import { grown, type Picture } from './prepare';
import type { Reading } from './read';
import type { Readers } from './readers';

type Host = Pick<PdfReadOptions, 'assets' | 'canvasFactory'>;
export interface ScanOptions extends Host {
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

/** The engine shows its pages at this resolution when it asks for their text. */
const DPI = 300;

/** Pages that hold a picture and no text at all. */
const pictures = (read: PdfExtraction) => read.pages.filter((p) => p.imageOnly && !p.ocrText).map((p) => p.index);
/** Pages with text that show more than their text says: a stamp, a table pasted as a picture, a scan read badly before. */
const incomplete = (read: PdfExtraction) => read.pages.filter((p) => !p.imageOnly && p.ocrMissingLines).map((p) => p.index);

export const needsReading = (read: PdfExtraction) => [...pictures(read), ...incomplete(read)].sort((a, b) => a - b);

export interface Scan {
  read: PdfExtraction;
  /** How sure the reader was, 0 to 100, by page. Only pages without text of their own. */
  confidence: Map<number, number>;
}

/** Reads the pages without text and hands the result to the engine, which from then on treats it like the text of the file. */
export async function readScan(file: File, first: PdfExtraction, readers: Readers, { onProgress, signal, ...host }: ScanOptions): Promise<Scan> {
  const whole = pictures(first);
  // The engine also goes through the pages that have text and a picture, and has their missing pieces read.
  const total = whole.length + first.pages.filter((p) => p.ocrText || (p.hasImages && !p.imageOnly)).length;
  let finished = 0;
  onProgress?.(finished, total);

  const readings = new Map<number, Reading>();
  await eachPage(first, whole, readers, host, signal, async (page, picture) => {
    readings.set(page, await readers.page(picture, DPI));
    onProgress?.(++finished, total);
  });

  // The engine paints level boxes over upright pages. So a crooked page is straightened in the file itself.
  const crooked = [...readings].filter(([, r]) => r.lines.length && (r.turned || r.leaned));
  const upright = crooked.length ? await straightenPages(file, crooked) : file;

  // The engine asks page after page, first for the pictures, and swallows what goes wrong on the way.
  let at = 0;
  let failure: unknown = null;
  const read = await readPdf(upright, {
    ...host,
    onOcrProgress: (done, all) => {
      // With other pages than ours, text would end up on the wrong page and the wrong places would be painted over.
      if (all !== total) failure ??= new Error(`The engine wants to read ${all} pages, not ${total}`);
      if (done > whole.length) onProgress?.(done, total);
      at = done;
    },
    recognizeText: async (canvas, region, dpi): Promise<RecognizedLine[]> => {
      try {
        signal?.throwIfAborted();
        if (at < whole.length) return readings.get(whole[at]!)!.lines;
        return await readers.piece(crop(canvas as Drawn, region), dpi);
      } catch (error) {
        failure ??= error;
        throw error;
      }
    },
  });
  if (failure) throw failure;
  return { read, confidence: new Map([...readings].filter(([, r]) => r.lines.length).map(([page, r]) => [page, r.confidence])) };
}

interface Drawn {
  getContext(type: '2d'): { getImageData(x: number, y: number, width: number, height: number): { data: Uint8ClampedArray } };
}
function crop(canvas: Drawn, { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }): Picture {
  const [width, height] = [x1 - x0, y1 - y0];
  return { width, height, data: canvas.getContext('2d').getImageData(x0, y0, width, height).data };
}

async function drawPage(preview: PdfPreview, page: number): Promise<Picture> {
  const { widthPx, heightPx, canvas } = await preview.render(page, DPI / 72);
  return { width: widthPx, height: heightPx, data: canvas.getImageData() };
}

/**
 * Reads the finished pictures once more, as a stranger could, and returns the text of the given pages. The engine has
 * painted over the values where it believes they stand. This shows whether they really stood there.
 */
export async function readAgain(bytes: Uint8Array, pages: number[], readers: Readers, { onProgress, signal, ...host }: ScanOptions): Promise<Map<number, string>> {
  const texts = new Map<number, string>();
  let finished = 0;
  onProgress?.(finished, pages.length);
  await eachPage({ bytes }, pages, readers, host, signal, async (page, picture) => {
    const { lines } = await readers.page(picture, DPI);
    texts.set(page, lines.map((l) => l.words.map((w) => w.text).join(' ')).join('\n'));
    onProgress?.(++finished, pages.length);
  });
  return texts;
}

/** Draws page after page and works on several at once. */
async function eachPage(file: Pick<PdfExtraction, 'bytes'>, pages: number[], readers: Readers, host: Host, signal: AbortSignal | undefined, work: (page: number, picture: Picture) => Promise<void>) {
  const preview = await openPdfPreview(file, host);
  try {
    let next = 0;
    // One more page than readers, so that no reader waits for a page to be drawn.
    await Promise.all(Array.from({ length: Math.min(readers.count + 1, pages.length) }, async () => {
      while (next < pages.length) {
        const page = pages[next++]!;
        signal?.throwIfAborted();
        await work(page, await drawPage(preview, page));
        signal?.throwIfAborted();
      }
    }));
  } finally {
    await preview.close();
  }
}

async function straightenPages(file: File, pages: [index: number, Reading][]): Promise<File> {
  const { concatTransformationMatrix, degrees, PDFDocument, popGraphicsState, pushGraphicsState, rectangle, clip, endPath } = await import('@cantoo/pdf-lib');
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  for (const [index, { turned, leaned }] of pages) {
    const page = doc.getPage(index);
    page.setRotation(degrees((page.getRotation().angle + turned) % 360));
    if (!leaned) continue;
    const { x, y, width, height } = page.getCropBox();
    const [cx, cy] = [x + width / 2, y + height / 2];
    const [sin, cos] = [Math.sin((leaned * Math.PI) / 180), Math.cos((leaned * Math.PI) / 180)];
    // What was cut off at the edge of the page before must not come into view because the page grows.
    const before = [pushGraphicsState(), concatTransformationMatrix(cos, sin, -sin, cos, cx - cx * cos + cy * sin, cy - cx * sin - cy * cos), rectangle(x, y, width, height), clip(), endPath()];
    const add = (operators: typeof before) => doc.context.register(doc.context.contentStream(operators));
    page.node.normalize();
    page.node.wrapContentStreams(add(before), add([popGraphicsState()]));
    const [w, h] = grown(width, height, leaned);
    page.setMediaBox(cx - w / 2, cy - h / 2, w, h);
    page.setCropBox(cx - w / 2, cy - h / 2, w, h);
  }
  return new File([(await doc.save()) as Uint8Array<ArrayBuffer>], file.name, { type: file.type });
}
