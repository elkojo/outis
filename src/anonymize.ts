import type { Category } from './core/categories';
import { Review, type Outcome } from './core/review';
import { findTagLike } from './core/tags';
import { detect, findEverywhere, type Detection, type DetectOptions } from './detect';

export interface Analysis {
  language: Detection['language'];
  review: Review;
  /** Text in the source that looks like one of our tags. */
  tagLike: ReturnType<typeof findTagLike>;
}

export async function analyse(text: string, options: DetectOptions & { categories?: ReadonlySet<Category> }): Promise<Analysis> {
  const detection = await detect(text, options);
  return { language: detection.language, review: new Review(text, detection, findEverywhere, options.categories), tagLike: findTagLike(text) };
}

/** Everything in one step, without a person in between. Used by the tests. */
export async function anonymize(text: string, options: DetectOptions & { categories?: ReadonlySet<Category> }): Promise<Outcome & Analysis> {
  const analysis = await analyse(text, options);
  return { ...analysis, ...analysis.review.outcome() };
}
