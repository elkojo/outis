import type { PdfAssetPaths } from '@doccloak/core/pdf';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { excuseVisible, findLeaks } from '../core/document';
import type { KeyEntry } from '../core/types';

/**
 * Opens the finished file like a stranger would and searches everything in it that is text. The engine checks its own
 * work too. This check knows the other word forms, and looks at the places next to the page: notes, form fields,
 * bookmarks, attachments, properties. The finished file should have none of them.
 */
export async function checkPdf(bytes: Uint8Array, entries: KeyEntry[], visible: string[], assets: PdfAssetPaths): Promise<{ where: string; text: string }[]> {
  if (assets.pdfjsWorkerUrl) GlobalWorkerOptions.workerSrc = assets.pdfjsWorkerUrl;
  const task = getDocument({
    data: bytes.slice(),
    standardFontDataUrl: assets.standardFontDataUrl,
    wasmUrl: assets.wasmUrl,
    useSystemFonts: false,
    disableFontFace: true,
    useWorkerFetch: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  const unexcused = excuseVisible(visible);
  const problems: { where: string; text: string }[] = [];
  const search = (where: string, text: string) => {
    for (const leak of unexcused(findLeaks(text, entries))) problems.push({ where, text: leak.text });
  };
  try {
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      const { items } = await page.getTextContent({ includeMarkedContent: false });
      search(`${number}`, items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join(''));
      const notes = await page.getAnnotations();
      if (notes.length) search(`${number}`, everyText(notes));
    }
    const { info, metadata } = await doc.getMetadata();
    search('properties', `${everyText(info)}\n${metadata?.getRaw() ?? ''}`);
    search('bookmarks', everyText(await doc.getOutline()));
    const attachments = await doc.getAttachments();
    search('attachments', everyText(attachments));
    // The list has only the names. The content of each file comes on request.
    for (const id of attachments?.keys() ?? []) search('attachments', everyText(await doc.getAttachmentContent(id)));
    search('form', everyText(await doc.getFieldObjects()));
    search('scripts', everyText(await doc.getJSActions()));
  } finally {
    await task.destroy();
  }
  return problems;
}

/**
 * The same search in what was read from the finished pictures. A tag there is not always spelled right: the reader makes
 * "[PERSON 4829)" of it. Its number is known, so it is still no find.
 */
export function checkPictures(texts: Map<number, string>, entries: KeyEntry[], visible: string[]): { where: string; text: string }[] {
  const numbers = new Set(entries.map((e) => String(e.number)));
  const unexcused = excuseVisible(visible);
  return [...texts].sort(([a], [b]) => a - b).flatMap(([page, text]) => {
    const withoutTags = text.replace(/[A-Z]{3,}(?:[_ ][A-Z]{2,})*[_ ]?(\d{4,})/g, (tag, number: string) => (numbers.has(number) ? '\uFFFC'.repeat(tag.length) : tag));
    return unexcused(findLeaks(withoutTags, entries)).map((leak) => ({ where: `${page + 1}`, text: leak.text }));
  });
}

/** All strings inside a value, however deep. */
function everyText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Uint8Array) return new TextDecoder().decode(value);
  if (value instanceof Map) return everyText([...value]);
  if (value && typeof value === 'object') return Object.values(value).map(everyText).filter(Boolean).join('\n');
  return '';
}
