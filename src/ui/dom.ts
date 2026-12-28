import { LANGUAGES, TEXTS, type Language, type Texts } from '../i18n';
import { footer } from './footer';
import '@fontsource-variable/anybody/standard.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import './style.css';

type Child = Node | string | null | undefined | false;
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'dataset'>>;

/** Builds an element. Text always goes in as text, never as HTML, because it comes from documents. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false && c !== ''));
  return element;
}

export const button = (id: string, label: string, onclick: () => void, props: Props<'button'> = {}) =>
  h('button', { id, type: 'button', onclick, ...props }, label);

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

/** What to tell the user when something unexpected happens. A part of the site that did not arrive is the usual case. */
export const failure = (ui: Texts['ui'], error: unknown) => {
  const { message } = error as Error;
  return /dynamically imported module|importing a module script|Failed to fetch|NetworkError|Load failed/i.test(message) ? ui.noConnection : fill(ui.failed, { reason: message });
};

/** Pages counted from 0, as a reader would say it: "1-3, 5". */
export function pageList(pages: number[]): string {
  const runs: [number, number][] = [];
  for (const page of pages) {
    const run = runs.at(-1);
    if (run && run[1] === page - 1) run[1] = page;
    else runs.push([page, page]);
  }
  return runs.map(([from, to]) => (from === to ? `${from + 1}` : `${from + 1}-${to + 1}`)).join(', ');
}

export function download({ name, data }: { name: string; data: Blob }) {
  const url = URL.createObjectURL(data);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const textBlob = (content: string, type: string) => new Blob([content], { type: `${type};charset=utf-8` });

export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', cs: 'Čeština', sk: 'Slovenčina', de: 'Deutsch', es: 'Español' };

/** The only thing kept between visits. Browsers may forbid storage, then the language of the browser counts again. */
const CHOICE = 'outis-language';
function chosen(): string | null {
  try {
    return localStorage.getItem(CHOICE);
  } catch {
    return null;
  }
}
function remember(language: Language) {
  try {
    localStorage.setItem(CHOICE, language);
  } catch {
    // Not kept, nothing else is lost.
  }
}

/** Draws the page in the language of the browser, with a switch. */
export function start(draw: (app: HTMLElement, texts: Texts, language: Language) => void) {
  const app = document.querySelector<HTMLElement>('#app')!;
  const header = h('header', { className: 'top' });
  const bottom = h('footer', { className: 'bottom' });
  app.before(header);
  app.after(bottom);
  const show = (language: Language) => {
    document.documentElement.lang = language;
    const select = h('select', { id: 'language', ariaLabel: TEXTS[language].ui.language, onchange: () => {
      remember(select.value as Language);
      show(select.value as Language);
      document.querySelector<HTMLElement>('#language')!.focus();
    } }, ...LANGUAGES.map((l) => h('option', { value: l, selected: l === language }, LANGUAGE_NAMES[l])));
    header.replaceChildren(h('a', { className: 'wordmark', href: import.meta.env.BASE_URL }, 'Outis'), select);
    bottom.replaceChildren(...footer(TEXTS[language]));
    app.replaceChildren();
    draw(app, TEXTS[language], language);
  };
  const preferred = [chosen() ?? '', ...navigator.languages].map((l) => l.slice(0, 2)).find((l): l is Language => (LANGUAGES as readonly string[]).includes(l));
  show(preferred ?? 'en');
}
