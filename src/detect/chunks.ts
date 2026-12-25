export interface Chunk {
  start: number;
  text: string;
}

const CUTS = [/\n\s*\n/g, /\n/g, /[.!?] /g, / /g];

/** Splits a long text where it hurts least: at an empty line, then at a line end, a sentence, a word. */
export function splitText(text: string, size = 4000): Chunk[] {
  const chunks: Chunk[] = [];
  let start = 0;
  while (text.length - start > size) {
    const part = text.slice(start, start + size);
    let cut = size;
    for (const separator of CUTS) {
      const last = [...part.matchAll(separator)].at(-1);
      if (last && last.index > size / 2) {
        cut = last.index + last[0].length;
        break;
      }
    }
    chunks.push({ start, text: text.slice(start, start + cut) });
    start += cut;
  }
  if (start < text.length) chunks.push({ start, text: text.slice(start) });
  return chunks;
}
