import init, { toMarkdownBytes } from '@firecrawl/anydoc-wasm';
import wasmUrl from '@firecrawl/anydoc-wasm/anydoc_wasm_bg.wasm?url';
import type { Outcome } from '../core/review';
import { markdownFile } from './markdown-file';
import type { ExportedFile } from './source';

let ready: Promise<unknown> | null = null;

/** Our tags are plain text for the converter, so it protects their brackets and underscores with backslashes. */
export const cleanTags = (markdown: string) =>
  markdown.replace(/\\?\[([A-Z]+(?:\\?_[A-Z]+)*)\\?_(\d{4,6})\\?\]/g, (_, label: string, number: string) => `[${label.replaceAll('\\', '')}_${number}]`);

/** Converts a file that is already anonymized. The converter never sees a real value. */
export async function toMarkdown(anonymized: Blob, format: 'docx', outcome: Outcome): Promise<ExportedFile> {
  ready ??= init({ module_or_path: wasmUrl });
  await ready;
  const markdown = cleanTags(toMarkdownBytes(new Uint8Array(await anonymized.arrayBuffer()), format));
  return markdownFile(markdown, outcome);
}
