import { createWorker, type Worker, type WorkerOptions } from 'tesseract.js';
import type { Language } from '../i18n';

/** English helps with the others: foreign company names, e-mail addresses, IBANs. Measured, not assumed. */
const DATA: Record<Language, string[]> = { en: ['eng'], cs: ['ces', 'eng'], sk: ['slk', 'eng'], de: ['deu', 'eng'], es: ['spa', 'eng'] };

/** Starts Tesseract. The browser caches the data files like any other file of our site, so nothing goes into its database. */
export function startLetters(language: Language, options: Partial<WorkerOptions>): Promise<Worker> {
  // The library rejects with plain strings, and reports some failures only to the handler.
  const toError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));
  return new Promise((resolve, reject) => {
    createWorker(DATA[language], 1, { gzip: false, cacheMethod: 'none', ...options, errorHandler: (e: unknown) => reject(toError(e)) }).then(resolve, (e: unknown) => reject(toError(e)));
  });
}
