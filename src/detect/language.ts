export type TextLanguage = 'cs' | 'sk' | 'en' | 'de' | 'es' | 'other';

const whole = (words: string) => `(?<!\\p{L})(?:${words})(?!\\p{L})`;
const COMMON: Record<Exclude<TextLanguage, 'other'>, RegExp> = {
  cs: new RegExp(`[ěřů]|${whole('je|se|že|podle|dne|který|která|nebo|byl|jsem|prosím|také|při')}`, 'giu'),
  sk: new RegExp(`[ľĺŕôä]|${whole('je|sa|že|podľa|dňa|ktorý|ktorá|alebo|bol|som|prosím|aj|pri|zo')}`, 'giu'),
  en: new RegExp(whole('the|and|of|to|is|for|with|on|by|shall|will|was|has|this'), 'giu'),
  de: new RegExp(`ß|${whole('der|die|das|und|ist|nicht|mit|für|von|dem|den|ein|eine|wird|auf|bei|zum|zur|nach|wir|ich|sie|herr|herrn|frau')}`, 'giu'),
  // Words that French, Italian and Portuguese do not share, as far as possible.
  es: new RegExp(`[ñ¿¡]|${whole('el|los|las|del|una|por|con|para|y|su|se|que|en|señora?|don|doña')}`, 'giu'),
};

const RELATED = new RegExp(whole('le|les|et|est|du|dans|pour|avec|une|il|di|che|è|della|sono|per|gli|não|uma|com|do|da|os|em|são|ao|het|een|van|niet|zijn|voor|op|te'), 'giu');

/** Decides how names behave in the text, and which national rules apply. For any other language there is only the model. */
export function guessLanguage(text: string): TextLanguage {
  const sample = text.slice(0, 20_000);
  const count = (l: keyof typeof COMMON) => sample.match(COMMON[l])?.length ?? 0;
  const [cs, sk, en, es] = [count('cs'), count('sk'), count('en'), count('es')];
  // Swedish, Finnish, Hungarian and Turkish have the same letters, so they only count next to several German words.
  const german = new Set((sample.match(COMMON.de) ?? []).map((word) => word.toLowerCase()));
  const de = count('de') + (german.size >= 3 ? (sample.match(/[äöü]/giu)?.length ?? 0) : 0);
  const slavic = Math.max(cs, sk);
  // French, Italian, Portuguese and Dutch share many short words with the languages we know.
  const best = Math.max(slavic, en, de, es);
  if ((sample.match(RELATED)?.length ?? 0) >= Math.max(3, best)) return 'other';
  if (Math.max(de, es) > Math.max(slavic, en)) return de > es ? 'de' : 'es';
  if (en > slavic) return 'en';
  // Too short for common words: the accents decide. Treating it as Czech costs an extra tag at worst.
  if (cs + sk === 0) return en === 0 && /[áčďéíňóšťúýž]/iu.test(sample) ? 'cs' : 'other';
  return sk > cs ? 'sk' : 'cs';
}

/** Whether names change their endings, and we know how. */
export const declines = (language: TextLanguage) => language === 'cs' || language === 'sk';
