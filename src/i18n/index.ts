import type { KeyTexts } from '../core/key';
import cs from './cs.json';
import en from './en.json';
import sk from './sk.json';

export const LANGUAGES = ['en', 'cs', 'sk'] as const;
export type Language = (typeof LANGUAGES)[number];
export type Texts = Omit<typeof en, 'key'> & { key: KeyTexts };

// JSON arrays come without a fixed length, so the columns need the cast. A missing entry still fails the type check.
const typed = (texts: typeof en) => texts as Texts;
export const TEXTS: Record<Language, Texts> = { en: typed(en), cs: typed(cs), sk: typed(sk) };
