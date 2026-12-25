export type TextLanguage = 'cs' | 'sk' | 'en' | 'other';

const COMMON: Record<'cs' | 'sk' | 'en', RegExp> = {
  cs: /[ěřů]|(?<!\p{L})(?:je|se|že|podle|dne|který|která|nebo|byl|jsem|prosím|také|při)(?!\p{L})/giu,
  sk: /[ľĺŕôä]|(?<!\p{L})(?:je|sa|že|podľa|dňa|ktorý|ktorá|alebo|bol|som|prosím|aj|pri|zo)(?!\p{L})/giu,
  en: /(?<!\p{L})(?:the|and|of|to|is|for|with|on|by|shall|will|was|has|this)(?!\p{L})/giu,
};

/** Decides whether names in the text are declined, and how. For any other language there are no rules, only the model. */
export function guessLanguage(text: string): TextLanguage {
  const sample = text.slice(0, 20_000);
  const count = (l: keyof typeof COMMON) => sample.match(COMMON[l])?.length ?? 0;
  const [cs, sk, en] = [count('cs'), count('sk'), count('en')];
  if (en > Math.max(cs, sk)) return 'en';
  // Too short for common words: the accents decide. Treating it as Czech costs an extra tag at worst.
  if (cs + sk === 0) return en === 0 && /[áčďéíňóšťúýž]/iu.test(sample) ? 'cs' : 'other';
  return sk > cs ? 'sk' : 'cs';
}

/** Whether names change their endings, and we know how. */
export const declines = (language: TextLanguage) => language === 'cs' || language === 'sk';
