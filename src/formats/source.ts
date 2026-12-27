import { normalise } from '../core/normalise';
import type { Area, Cut, Outcome } from '../core/review';
import type { Language } from '../i18n';
import { formatTag } from '../core/tags';

export type PartName = 'body' | 'header' | 'footer' | 'footnotes' | 'comments' | 'other';

/** One paragraph on the review screen. */
export interface Block {
  start: number;
  end: number;
  kind: 'heading' | 'paragraph' | 'cell' | 'attribute';
  part: PartName;
  /** Cells with the same row number stand side by side. */
  row?: number;
  /** Of a heading, 1 to 3. */
  level?: number;
  /** Counted from 0, in a file with pages. */
  page?: number;
}

/** A place in the file the engine cannot look into, for example an embedded sheet. */
export interface Unreadable {
  part: string;
  kind: 'embedded-object' | 'macros' | 'html-chunk' | 'printer-settings' | 'external-data' | 'scanned-page' | 'undecodable-text' | 'unknown';
  /** Counted from 0, if it is a page. */
  page?: number;
}

export interface ExportedFile {
  name: string;
  type: string;
  data: Blob;
}

/** A hidden value was found in the finished file. The file is never handed out. */
export class LeakError extends Error {
  constructor(readonly places: { where: string; text: string }[]) {
    super(`Hidden values left in: ${places.map((p) => p.where).join(', ')}`);
  }
}

export type OpenProblem = 'unknown-type' | 'old-word' | 'encrypted' | 'damaged' | 'too-large' | 'empty' | 'pdf-locked' | 'pdf-damaged' | 'pdf-scan' | 'photo' | 'several-files';
export class OpenError extends Error {
  constructor(readonly problem: OpenProblem) {
    super(problem);
  }
}

/** Pages without text have to be read first. This is how opening a file asks for it and reports how far it is. */
export interface Reading {
  /** In which language the pages are. Null leaves them unread, which `optional` says is possible. */
  ask(pages: number[], optional: boolean): Promise<Language | null>;
  onProgress(done: number, total: number): void;
  signal: AbortSignal;
}

/** A page whose text may be wrong or incomplete, counted from 0. */
export interface Doubt {
  page: number;
  kind: 'hard-to-read' | 'picture-unread';
}

/** A rectangle on a page as shown, in shares of its width and height from the top left corner. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A page that has been drawn, and with that knows how screen and file positions belong together. */
export interface DrawnPage {
  /** Where a stretch of text stands, one box per line. */
  boxesOf(range: { start: number; end: number }): Box[];
  /** Where text was read from a picture, one box per line. */
  read: Box[];
  /** The word at a point, in shares of the page. */
  wordAt(left: number, top: number): { start: number; end: number } | null;
  toBox(rect: Area['rect']): Box;
  toRect(box: Box): Area['rect'];
}

/** The pages as pictures, for what no text search can find. */
export interface Pages {
  /** Width divided by height of each page as shown. */
  shapes: number[];
  draw(page: number, canvas: HTMLCanvasElement, width: number): Promise<DrawnPage>;
  /** Works out which text goes away with the pages and areas. */
  cut(pages: readonly number[], areas: readonly Area[]): Cut;
}

/** A picture inside a Word file. No tool can read a signature or a face, so a person decides about each one. */
export interface Picture {
  /** Every file that shows it: Word can keep a second version for older programs, or the original of an edited one. */
  files: string[];
  data: Blob;
}

export interface WriteOptions {
  includeUnreadable?: boolean;
  /** Files of the pictures to take out. */
  removePictures?: string[];
  /** The finished pictures are read once more, which takes a while. */
  onCheck?: (done: number, total: number) => void;
}

/** An opened document, whatever its format. */
export interface SourceDocument {
  kind: 'text' | 'markdown' | 'docx' | 'pdf';
  /** What the detection reads. All offsets refer to it. */
  text: string;
  blocks: Block[];
  /** Line breaks in the text are ends of paragraphs. In a text file they can be anything. */
  hardBreaks: boolean;
  unreadable: Unreadable[];
  /** How many pictures no search can look into. */
  pictures: number;
  /** The same pictures to show and to take out. Only in Word files, a PDF has its pages for that. */
  pictureList?: Picture[];
  pages?: Pages;
  /** Pages whose text was read from a picture, counted from 0. */
  scanned?: number[];
  doubts?: Doubt[];
  /** Things next to the page that the result will not contain. */
  dropped: ('annotations' | 'form-fields' | 'attachments' | 'signatures')[];
  /** Tracked deletions, which are left out of the result. */
  deletions: number;
  /**
   * Writes the anonymized document in its own format and checks it. Throws LeakError instead of returning a file that
   * still contains a hidden value.
   */
  write(outcome: Outcome, options?: WriteOptions): Promise<ExportedFile>;
  /** The anonymized document as Markdown, made from the already anonymized file. */
  writeMarkdown(outcome: Outcome): Promise<ExportedFile>;
}

/**
 * Values for the engines, which replace every further copy they meet. What the user left visible somewhere is not among
 * them, or the engine would hide it again. Our own check still finds a copy that nobody decided about.
 */
export const valuesToReplace = (outcome: Outcome) => listValues(outcome, outcome.visible);
/** The same list with nothing left out. */
export const everyValue = (outcome: Outcome) => listValues(outcome, []);

function listValues({ entries }: Outcome, visible: string[]): { value: string; replacement: string }[] {
  const shown = visible.map((v) => normalise(v).text);
  return entries.flatMap((entry) =>
    [entry.value, ...entry.forms]
      .filter((value) => !shown.some((v) => v.includes(normalise(value).text)))
      .map((value) => ({ value, replacement: formatTag(entry.category, entry.number) })),
  );
}
