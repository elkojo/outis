import { expect, test } from 'vitest';
import { LANGUAGES, TEXTS } from '../../src/i18n';

/** Every text with its path, so that a missing one is named. */
const flat = (value: unknown, path = ''): [string, string][] =>
  typeof value === 'string' ? [[path, value]]
  // Lines of one paragraph, broken where it suits the language.
  : path === '/key/aiWarning' ? [[path, (value as string[]).join(' ')]]
  : Object.entries(value as object).flatMap(([k, v]) => flat(v, `${path}/${k}`));
const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();

test.each(LANGUAGES)('%s has every text, with the same placeholders', (language) => {
  const own = new Map(flat(TEXTS[language]));
  const english = flat(TEXTS.en);
  expect([...own.keys()].sort()).toEqual(english.map(([path]) => path).sort());
  for (const [path, text] of english) {
    expect(own.get(path)!.trim(), path).not.toBe('');
    expect(placeholders(own.get(path)!), path).toEqual(placeholders(text));
  }
});

test.each(LANGUAGES)('%s promises nothing we cannot keep, and has no em dash', (language) => {
  const all = flat(TEXTS[language]).map(([, text]) => text).join('\n');
  expect(all).not.toMatch(/100\s?%|guarantee|garant|zaruč|\u2014/i);
});
