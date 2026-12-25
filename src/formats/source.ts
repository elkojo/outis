import type { Outcome } from '../core/review';

export type PartName = 'body' | 'header' | 'footer' | 'footnotes' | 'comments' | 'other';

/** One paragraph on the review screen. */
export interface Block {
  start: number;
  end: number;
  kind: 'heading' | 'paragraph' | 'cell' | 'attribute';
  part: PartName;
  /** Cells with the same row number stand side by side. */
  row?: number;
}

/** A place in the file the engine cannot look into, for example an embedded sheet. */
export interface Unreadable {
  part: string;
  kind: 'embedded-object' | 'macros' | 'html-chunk' | 'printer-settings' | 'external-data' | 'unknown';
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

export type OpenProblem = 'unknown-type' | 'old-word' | 'encrypted' | 'damaged' | 'too-large' | 'empty';
export class OpenError extends Error {
  constructor(readonly problem: OpenProblem) {
    super(problem);
  }
}

/** An opened document, whatever its format. */
export interface SourceDocument {
  kind: 'text' | 'markdown' | 'docx';
  /** What the detection reads. All offsets refer to it. */
  text: string;
  blocks: Block[];
  unreadable: Unreadable[];
  pictures: number;
  /** Tracked deletions, which are left out of the result. */
  deletions: number;
  /**
   * Writes the anonymized document in its own format and checks it. Throws LeakError instead of returning a file that
   * still contains a hidden value.
   */
  write(outcome: Outcome, options?: { includeUnreadable?: boolean }): Promise<ExportedFile>;
  /** The anonymized document as Markdown, made from the already anonymized file. */
  writeMarkdown(outcome: Outcome): Promise<ExportedFile>;
}
