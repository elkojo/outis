import { findLeaks, render, toKeyEntries, type Leak } from './core/document';
import type { Session } from './core/restore';
import { createNumbers, findTagLike } from './core/tags';
import type { KeyEntry } from './core/types';
import { detect, type Detection, type DetectOptions } from './detect';

export interface Anonymized {
  detection: Detection;
  session: Session;
  entries: KeyEntry[];
  /** Hidden values that are still in the result. While there are any, the result must not be offered. */
  leaks: Leak[];
  /** Text in the source that looks like one of our tags. */
  tagLike: ReturnType<typeof findTagLike>;
}

export async function anonymize(original: string, options: DetectOptions): Promise<Anonymized> {
  const detection = await detect(original, options);
  const next = createNumbers([original]);
  const numbers = detection.entities.map(next);
  const session = render(original, detection.occurrences, numbers, detection.entities);
  const entries = toKeyEntries(detection.entities, numbers);
  return { detection, session, entries, leaks: findLeaks(session.anonymized, entries), tagLike: findTagLike(original) };
}
