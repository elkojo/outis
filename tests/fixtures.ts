import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Category } from '../src/core/categories';
import { createModel, MODEL_FILES, type DetectWithModel, type ModelFiles } from '../src/detect/model';

export interface Expected { start: number; end: number; category: Category; id: string; ambiguous: boolean }
export interface Fixture { name: string; text: string; expected: Expected[] }

export function loadFixtures(set: 'tuning' | 'heldout'): Fixture[] {
  const dir = join(import.meta.dirname, 'fixtures', set);
  return readdirSync(dir).sort().map((file) => {
    const expected: Expected[] = [];
    let text = '';
    let done = 0;
    const source = readFileSync(join(dir, file), 'utf8');
    for (const m of source.matchAll(/⟦([A-Z_]+):([^|]+)\|([^⟧]+)⟧/gu)) {
      text += source.slice(done, m.index);
      expected.push({ start: text.length, end: text.length + m[3]!.length, category: m[1] as Category, id: m[2]!.replace('?', ''), ambiguous: m[2]!.endsWith('?') });
      text += m[3];
      done = m.index + m[0].length;
    }
    return { name: file.replace('.txt', ''), text: text + source.slice(done), expected };
  });
}

/** The real model, read from disk instead of the site. */
/** The model gives the same answer for the same text, so each text is read only once. */
export async function loadModelFromDisk(): Promise<DetectWithModel> {
  const seen = new Map<string, ReturnType<DetectWithModel>>();
  const model = await readModel();
  return (text) => seen.get(text) ?? seen.set(text, model(text)).get(text)!;
}

function readModel(): Promise<DetectWithModel> {
  const read = (name: string) => new Uint8Array(readFileSync(join(import.meta.dirname, '../public/assets/model', name))).buffer;
  return createModel(Object.fromEntries(MODEL_FILES.map((name) => [name, read(name)])) as ModelFiles);
}
