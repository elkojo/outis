import { excuseVisible, findLeaks } from '../core/document';
import type { Outcome } from '../core/review';
import { LeakError, type Block, type ExportedFile } from './source';

/** The last step of every Markdown export: searched once more, handed out only if clean. */
export function markdownFile(markdown: string, outcome: Outcome): ExportedFile {
  const leaks = excuseVisible(outcome.visible)(findLeaks(markdown, outcome.entries));
  if (leaks.length) throw new LeakError(leaks.map((l) => ({ where: 'Markdown', text: l.text })));
  return { name: 'outis-document.md', type: 'text/markdown', data: new Blob([markdown], { type: 'text/markdown;charset=utf-8' }) };
}

/** Markdown from the paragraphs the user saw on the review screen, with the tags already in place. */
export function blocksToMarkdown(text: string, blocks: Block[], replacements: Outcome['replacements']): string {
  const parts: string[] = [];
  let rows: string[][] = [];
  let list = false;
  const endTable = () => {
    if (!rows.length) return;
    const width = Math.max(...rows.map((r) => r.length));
    const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, i) => (cells[i] ?? '').replaceAll('|', '\\|')).join(' | ')} |`;
    parts.push([line(rows[0]!), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n'));
    rows = [];
  };
  let row: number | undefined;
  for (const block of blocks) {
    const content = withTags(text, block, replacements);
    if (block.kind === 'cell') {
      if (block.row === row && rows.length) rows.at(-1)!.push(content);
      else rows.push([content]);
      row = block.row;
      list = false;
      continue;
    }
    endTable();
    row = undefined;
    if (!content) continue;
    const bullet = /^[•●▪■◦‣∙·–-]\s+/u.exec(content)?.[0];
    if (block.kind === 'heading') parts.push(`${'#'.repeat(block.level ?? 1)} ${content}`);
    else if (bullet && list) parts.push(`${parts.pop()}\n- ${content.slice(bullet.length)}`);
    else parts.push(bullet ? `- ${content.slice(bullet.length)}` : content.replace(/^([#>])/, '\\$1'));
    list = Boolean(bullet);
  }
  endTable();
  return `${parts.join('\n\n')}\n`;
}

/** One paragraph with its values replaced. A tag stands where its value starts, even if that runs on into the next one. */
function withTags(text: string, { start, end }: Block, replacements: Outcome['replacements']): string {
  let out = '';
  let at = start;
  for (const r of replacements) {
    if (r.end <= at || r.start >= end) continue;
    out += text.slice(at, Math.max(at, r.start)) + (r.start >= start ? r.replacement : '');
    at = r.end;
  }
  return (out + text.slice(at, Math.max(at, end))).replace(/[\u00AD\u200B]/g, '').replace(/\s+/g, ' ').trim();
}
