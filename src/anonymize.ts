import type { Category } from './core/categories';
import { Review, type Outcome } from './core/review';
import { findTagLike } from './core/tags';
import { detect, findEverywhere, type Detection, type DetectOptions } from './detect';

export interface Analysis {
  language: Detection['language'];
  review: Review;
  /** Text in the source that looks like one of our tags. */
  tagLike: ReturnType<typeof findTagLike>;
  /** The same text with the rules of another language. A new review, without the decisions made so far. */
  again(language: Detection['language']): Promise<Analysis>;
}

export async function analyse(text: string, options: DetectOptions & { categories?: ReadonlySet<Category> }): Promise<Analysis> {
  // The model does not depend on the language, so what it found serves for every other one too.
  let spans: ReturnType<DetectOptions['model']> | undefined;
  const reused = { ...options, model: (t: string) => (spans ??= options.model(t)) };
  const detection = await detect(text, reused);
  const { language } = detection;
  return {
    language,
    review: new Review(text, detection, (t, value, category) => findEverywhere(t, value, category, language), options.categories),
    tagLike: findTagLike(text),
    again: (other) => analyse(text, { ...reused, language: other }),
  };
}

/** Everything in one step, without a person in between. Used by the tests. */
export async function anonymize(text: string, options: DetectOptions & { categories?: ReadonlySet<Category> }): Promise<Outcome & Analysis> {
  const analysis = await analyse(text, options);
  return { ...analysis, ...analysis.review.outcome() };
}
