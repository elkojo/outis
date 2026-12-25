import type { Outcome } from '../core/review';
import { LeakError, type Block, type ExportedFile, type SourceDocument } from './source';

export function openText(text: string, kind: 'text' | 'markdown' = 'text'): SourceDocument {
  const blocks: Block[] = [];
  let start = 0;
  for (const line of text.split('\n')) {
    const heading = kind === 'markdown' && /^#{1,6} /.test(line);
    blocks.push({ start, end: start + line.length, kind: heading ? 'heading' : 'paragraph', part: 'body' });
    start += line.length + 1;
  }
  const file = (outcome: Outcome, extension: 'txt' | 'md'): ExportedFile => {
    if (outcome.leaks.length) throw new LeakError(outcome.leaks.map((l) => ({ where: 'text', text: l.text })));
    const type = extension === 'md' ? 'text/markdown' : 'text/plain';
    return { name: `outis-document.${extension}`, type, data: new Blob([outcome.session.anonymized], { type: `${type};charset=utf-8` }) };
  };
  return {
    kind, text, blocks, hardBreaks: false, dropped: [], unreadable: [], pictures: 0, deletions: 0,
    write: async (outcome) => file(outcome, kind === 'markdown' ? 'md' : 'txt'),
    writeMarkdown: async (outcome) => file(outcome, 'md'),
  };
}
