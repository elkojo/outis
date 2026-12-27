import type { Segment } from '../core/restore';
import { openFiles } from './open';
import { OpenError, type ExportedFile } from './source';

/** What the AI sent back, whatever its format. */
export interface Answer {
  kind: 'text' | 'markdown' | 'docx' | 'pdf';
  text: string;
  /** Puts the values in. `restoreText` does the same for places outside the text, such as links and file properties. */
  write(edits: Edit[], restoreText: (text: string) => string): Promise<Written>;
}
export interface Edit {
  start: number;
  end: number;
  replacement: string;
}
export interface Written {
  file: ExportedFile;
  /** The finished text of every part, read again from the file. The caller looks for tags that stayed. */
  parts: string[];
}

export const editsOf = (segments: Segment[]): Edit[] =>
  segments.flatMap((s) => (s.kind === 'value' || s.kind === 'bracket' ? [{ start: s.start, end: s.end, replacement: s.text }] : []));

export function textAnswer(text: string, kind: 'text' | 'markdown' = 'text'): Answer {
  return {
    kind,
    text,
    write: async (edits) => {
      let out = '';
      let done = 0;
      for (const { start, end, replacement } of edits) {
        out += text.slice(done, start) + replacement;
        done = end;
      }
      return written(out + text.slice(done), kind);
    },
  };
}

function written(text: string, kind: 'text' | 'markdown'): Written {
  const [extension, type] = kind === 'markdown' ? ['md', 'text/markdown'] : ['txt', 'text/plain'];
  return { file: { name: `outis-restored.${extension}`, type, data: new Blob([text], { type: `${type};charset=utf-8` }) }, parts: [text] };
}

export async function openAnswer(file: File): Promise<Answer> {
  if (/\.docx$/i.test(file.name)) return (await import('./docx')).openDocxAnswer(file);
  // An answer consists of text. Pictures of pages have nothing to put a name into.
  if (!/\.(pdf|txt|md|markdown|docx?|rtf|odt)$/i.test(file.name)) throw new OpenError('unknown-type');
  const source = await openFiles([file], {
    ask: async (_, optional) => {
      if (optional) return null;
      throw new OpenError('pdf-scan');
    },
    onProgress: () => {},
    signal: new AbortController().signal,
  });
  if (source.kind !== 'pdf') return textAnswer(source.text, source.kind === 'markdown' ? 'markdown' : 'text');
  const { blocksToMarkdown } = await import('./markdown-file');
  return { kind: 'pdf', text: source.text, write: async (edits) => written(blocksToMarkdown(source.text, source.blocks, edits), 'markdown') };
}
