import { isUnsupportedDocumentError, readDocx, writeAnonymizedDocxWithReport, writeRestoredDocxWithReport, type DocxExtraction } from '@doccloak/core/dom';
import type { Outcome } from '../core/review';
import type { Answer } from './answer';
import { checkDocx, wordParts } from './docx-check';
import { picturesOf, removePictures } from './docx-pictures';
import { toMarkdown } from './markdown';
import { LeakError, OpenError, valuesToReplace, type Block, type PartName, type SourceDocument, type WriteOptions } from './source';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const partName = (path: string): PartName =>
  /document\d*\.xml$/.test(path) ? 'body'
  : /header/.test(path) ? 'header'
  : /footer/.test(path) ? 'footer'
  : /(foot|end)notes/.test(path) ? 'footnotes'
  : /comments/.test(path) ? 'comments'
  : 'other';

function ancestor(element: Element | null, ...names: string[]): Element | null {
  for (let at = element; at; at = at.parentElement) if (names.includes(at.localName)) return at;
  return null;
}

/** Text of a tracked deletion or of the old place of a move. The result does not contain it. */
const isDeleted = (element: Element) => element.localName === 'delText' || ancestor(element, 'del', 'moveFrom') !== null;

function describe(extraction: DocxExtraction): Pick<SourceDocument, 'text' | 'blocks' | 'deletions'> {
  const { plainText, contentParts } = extraction;
  // Blanked, not cut out, so that all offsets stay valid. Otherwise "Zdeněk Kolář" deleted and "Lucie Říhová" inserted
  // would be read as one name.
  let text = plainText;
  const deleted = new Set<Element>();
  const rows = new Map<Element, number>();
  const blocks: Block[] = [];

  for (const part of contentParts) {
    const nodes = part.textNodes;
    for (const node of nodes) {
      if (node.attr || !isDeleted(node.element)) continue;
      text = text.slice(0, node.flatStart) + ' '.repeat(node.flatEnd - node.flatStart) + text.slice(node.flatEnd);
      deleted.add(ancestor(node.element, 'del', 'moveFrom') ?? node.element);
    }
    let start = part.flatTextStart;
    let next = 0;
    for (const line of plainText.slice(part.flatTextStart, part.flatTextEnd).split('\n')) {
      const end = start + line.length;
      while (next < nodes.length && nodes[next]!.flatEnd <= start) next++;
      const node = nodes[next];
      if (line.trim() && node && node.flatStart < end) {
        const block: Block = { start, end, kind: 'paragraph', part: partName(part.path) };
        const paragraph = ancestor(node.element, 'p');
        const style = [...(paragraph?.children ?? [])].find((c) => c.localName === 'pPr');
        const styleName = [...(style?.children ?? [])].find((c) => c.localName === 'pStyle');
        const row = ancestor(node.element, 'tr');
        if (node.attr) block.kind = 'attribute';
        else if (/^(heading|title|nadpis|n[aá]zev)/i.test([...(styleName?.attributes ?? [])].find((a) => a.localName === 'val')?.value ?? '')) block.kind = 'heading';
        else if (row) {
          block.kind = 'cell';
          if (!rows.has(row)) rows.set(row, rows.size);
          block.row = rows.get(row)!;
        }
        blocks.push(block);
      }
      start = end + 1;
    }
  }
  return { text, blocks: blocks.filter((b) => text.slice(b.start, b.end).trim()), deletions: deleted.size };
}

/** Reads the file, and gives a way to read it again: the writers change what they are given. */
async function readFresh(file: File): Promise<{ first: DocxExtraction; read: () => Promise<DocxExtraction> }> {
  const bytes = await file.arrayBuffer();
  const read = () => readDocx(new File([bytes], 'document.docx', { type: DOCX }));
  let first: DocxExtraction;
  try {
    first = await read();
  } catch (error) {
    const start = new Uint8Array(bytes.slice(0, 4));
    if (start[0] === 0xd0 && start[1] === 0xcf) throw new OpenError('encrypted');
    throw new OpenError(isUnsupportedDocumentError(error) && error.code === 'too-large' ? 'too-large' : 'damaged');
  }
  if (first.empty) throw new OpenError('empty');
  return { first, read };
}

/** A Word file with tags, into which the values go back. Formatting stays. */
export async function openDocxAnswer(file: File): Promise<Answer> {
  const { first, read } = await readFresh(file);
  return {
    kind: 'docx',
    text: first.plainText,
    write: async (edits, restoreText) => {
      const { blob, outsideText } = await writeRestoredDocxWithReport(await read(), edits, { restoreText });
      const parts = await wordParts(await blob.arrayBuffer());
      return {
        file: { name: 'outis-restored.docx', type: DOCX, data: blob },
        // Inside XML tags only with brackets: bookmark names are made from tags too, and nobody sees them.
        parts: [...parts.map((p) => p.text), ...parts.flatMap((p) => p.attributes.filter((a) => a.includes('['))), ...outsideText],
      };
    },
  };
}

export async function openDocx(file: File): Promise<SourceDocument> {
  const { first, read } = await readFresh(file);
  const pictureList = await picturesOf(first.zip);

  const write = async (outcome: Outcome, options: WriteOptions = {}): Promise<Blob> => {
    if (outcome.leaks.length) throw new LeakError(outcome.leaks.map((l) => ({ where: 'text', text: l.text })));
    const { blob: written } = await writeAnonymizedDocxWithReport(await read(), outcome.replacements, valuesToReplace(outcome), {
      acceptTrackedChanges: true,
      allowUnredactable: options.includeUnreadable ?? false,
    });
    const blob = await removePictures(written, options.removePictures ?? []);
    const problems = await checkDocx(await blob.arrayBuffer(), outcome.entries, outcome.visible);
    if (problems.length) throw new LeakError(problems);
    return blob;
  };

  return {
    kind: 'docx',
    hardBreaks: true,
    dropped: [],
    ...describe(first),
    unreadable: first.unredactable.map(({ part, kind }) => ({ part, kind })),
    pictures: pictureList.length,
    pictureList,
    write: async (outcome, options) => ({ name: 'outis-document.docx', type: DOCX, data: await write(outcome, options) }),
    // Markdown never contains the embedded parts, so they do not stand in its way.
    writeMarkdown: async (outcome) => toMarkdown(await write(outcome, { includeUnreadable: true }), 'docx', outcome),
  };
}
