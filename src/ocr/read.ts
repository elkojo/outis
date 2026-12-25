import type { RecognizedLine } from '@doccloak/core/pdf';
import type { Worker } from 'tesseract.js';
import type { Picture, Prepared, Quarter, Way } from './prepare';

export interface Reading {
  /** Lines with the position of every letter, in pixels of the picture after it was turned and straightened. */
  lines: RecognizedLine[];
  /** How sure the reader is, 0 to 100, long words counting more. */
  confidence: number;
  turned: Quarter;
  leaned: number;
}

/** Reads letters, and next to it something that prepares the pictures. In the browser each is a worker of its own. */
export interface Reader {
  letters: Worker;
  prepare(picture: Picture, way: Way): Promise<Prepared[]>;
  stop(): Promise<unknown>;
}

/** Page segmentation modes of Tesseract: a whole page, one column, one block. */
const [AUTO, COLUMN, BLOCK] = ['3', '4', '6'];
/** Below this, a page may stand on its head. Readable pages reach about 90. */
const DOUBTFUL = 65;

export async function readPage(reader: Reader, picture: Picture, dpi: number): Promise<Reading> {
  const tryAll = async (way: Way) => {
    const readings: Reading[] = [];
    for (const { file, turned, leaned } of await reader.prepare(picture, way)) readings.push({ ...(await readOnce(reader.letters, file, dpi, AUTO)), turned, leaned });
    return readings.reduce(surer);
  };
  const first = await tryAll('page');
  return first.turned || first.confidence >= DOUBTFUL || !first.lines.length ? first : surer(first, await tryAll('upside-down'));
}

/** Reads a piece cut out of a page. No single mode works for all of them, so the one that finds most letters wins. */
export async function readPiece(reader: Reader, picture: Picture, dpi: number): Promise<RecognizedLine[]> {
  const [prepared] = await reader.prepare(picture, 'piece');
  let best: RecognizedLine[] = [];
  for (const mode of [AUTO, COLUMN, BLOCK]) {
    const { lines } = await readOnce(reader.letters, prepared!.file, dpi, mode);
    if (letters(lines) > letters(best)) best = lines;
  }
  return best;
}

const letters = (lines: RecognizedLine[]) => lines.reduce((sum, l) => sum + l.words.reduce((n, w) => n + w.text.length, 0), 0);
const surer = (a: Reading, b: Reading) => (b.confidence > a.confidence ? b : a);

async function readOnce(worker: Worker, file: Uint8Array, dpi: number, mode: string): Promise<{ lines: RecognizedLine[]; confidence: number }> {
  await worker.setParameters({ tessedit_pageseg_mode: mode as never, user_defined_dpi: String(Math.round(dpi)) });
  // The library hands the bytes over to its worker, so every pass gets its own copy.
  const { data } = await worker.recognize(file.slice() as never, {}, { blocks: true });
  const lines: RecognizedLine[] = (data.blocks ?? [])
    .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
    .map(({ baseline, words }) => ({
      baseline: { x0: baseline.x0, y0: baseline.y0, x1: baseline.x1, y1: baseline.y1 },
      words: words
        .filter((w) => w.text.trim())
        .map((w) => ({ text: w.text.trim(), bbox: w.bbox, confidence: w.confidence, symbols: w.symbols.filter((s) => s.text.trim()).map((s) => ({ text: s.text, bbox: s.bbox })) })),
    }))
    .filter((l) => l.words.length);
  return { lines, confidence: confidenceOf(lines) };
}

function confidenceOf(lines: RecognizedLine[]): number {
  let [sum, weight] = [0, 0];
  for (const { words } of lines) for (const w of words) {
    // Dirt and lines of a table are read as single signs. They say nothing about the text.
    const size = w.text.replace(/[^\p{L}\d]/gu, '').length;
    if (size < 2) continue;
    sum += size * (w.confidence ?? 0);
    weight += size;
  }
  return weight ? sum / weight : 0;
}
