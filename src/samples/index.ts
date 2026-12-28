import type { Language } from '../i18n';

const SAMPLES: Record<Language, () => Promise<{ default: string }>> = {
  en: () => import('./en.txt?raw'),
  cs: () => import('./cs.txt?raw'),
  sk: () => import('./sk.txt?raw'),
  de: () => import('./de.txt?raw'),
  es: () => import('./es.txt?raw'),
};

/** An invented contract, to see how the tool works before trusting it with a real one. */
export const loadSample = async (language: Language) => (await SAMPLES[language]()).default;
