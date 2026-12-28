import type { KeyEntry } from '../../core/types';
import { declines, type TextLanguage } from '../language';
import { decline, type Case, type Gender, type Part } from './decline';
import { FEMALE, MALE } from './lists';
import { germanForms } from './people';

/** Genitive, dative, accusative, instrumental. The locative of names looks like the dative. */
const CASES: Case[] = [1, 2, 3, 6];
const LOSES_VOWEL = /[eě]k$|ec$|^(Karel|Pavel|Havel|Peter)$/u;

/** The one usual form. `decline` lists every form that occurs, which is right for searching but not for offering. */
function usual(name: string, part: Part, gender: Gender, at: Case, language: TextLanguage): string {
  let options = [...decline(name, part, gender)[at]!];
  const prefer = (test: (form: string) => boolean) => {
    const fitting = options.filter(test);
    if (fitting.length) options = fitting;
  };
  if (gender === 'm' && /[klcr]$/u.test(name)) {
    const kept = (form: string) => form.startsWith(name);
    prefer(LOSES_VOWEL.test(name) ? (form) => !kept(form) : kept);
  }
  if (language === 'sk') {
    if (/á$/u.test(name)) prefer((form) => (at === 3 ? /ú$/u : /(ej|ou)$/u).test(form));
    else if (gender === 'm' && at === 6) prefer((form) => /om$/u.test(form));
    else if (gender === 'f' && at === 2) prefer((form) => /[ei]$/u.test(form) && form.slice(0, -1) === name.slice(0, -1));
  } else if (gender === 'm' && (at === 1 || at === 3) && /([žščřcjďťňsxz]|tel|[aá]l)$/u.test(name) && !/^Michal$/u.test(name)) {
    prefer((form) => /e$/u.test(form));
  }
  return options[0]!;
}

/** Forms of a name for the user to choose from: those of the key first, then the usual ones in Czech, Slovak or German. */
export function caseForms({ category, value, forms }: KeyEntry, language: TextLanguage): string[] {
  const all = new Set([value, ...forms]);
  const parts = value.split(' ');
  if (category === 'PERSON' && language === 'de') germanForms(value).forEach((form) => all.add(form));
  if (category === 'PERSON' && declines(language) && parts.length <= 3 && parts.every((p) => /^\p{Lu}\p{Ll}+$/u.test(p))) {
    const [first, last] = [parts[0]!, parts.at(-1)!];
    const lone = parts.length === 1;
    const female = FEMALE.has(first) || /á$/u.test(last);
    const gender: Gender = !MALE.has(first) && female ? 'f' : 'm';
    for (const at of CASES) {
      const inflected = parts.map((p, i) => usual(p, i === parts.length - 1 && !(lone && (MALE.has(p) || FEMALE.has(p))) ? 'last' : 'first', gender, at, language));
      all.add(inflected.join(' '));
    }
  }
  return [...all];
}
