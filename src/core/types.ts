import type { Category } from './categories';

/** One place in the text that should be hidden. Offsets are UTF-16 units of the original text. */
export interface Occurrence {
  start: number;
  end: number;
  /** Index into the list of entities. */
  entity: number;
  /** Hidden, but the user should look at it. */
  uncertain: boolean;
}

/** One real person or thing. It has one tag, whatever form it takes in the text. */
export interface Entity {
  category: Category;
  /** Base form, the one restored by default. */
  value: string;
  /** Every other form found in the text. */
  forms: string[];
  /** The base form is a guess, for example because only an inflected form occurs. */
  valueUncertain: boolean;
}

/** One row of the key. */
export interface KeyEntry {
  number: number;
  category: Category;
  value: string;
  forms: string[];
}
