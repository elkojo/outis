import type { Texts } from '../i18n';
import { fill, h } from './dom';

export const REPOSITORY = 'https://github.com/elkojo/outis';

/** Written into every page by the build, as "1.1.0 <commit>". */
export function version(): { number: string; commit: string } {
  const [number = '', commit = ''] = document.querySelector<HTMLMetaElement>('meta[name=outis-version]')?.content.split(' ') ?? [];
  return { number, commit };
}

export function footer({ footer: texts }: Texts): HTMLElement[] {
  const { number, commit } = version();
  const link = (id: string, href: string, text: string) => h('a', { id, href, rel: 'noreferrer', onclick: ({ currentTarget }) => {
    // An open document would be lost.
    (currentTarget as HTMLAnchorElement).target = document.querySelector('.review, .restored') ? '_blank' : '';
  } }, text);
  return [
    h('p', {}, h('strong', {}, texts.openSource), ' ', link('to-source', REPOSITORY, texts.source)),
    h('p', {}, link('to-trust', `${import.meta.env.BASE_URL}trust/`, texts.trust)),
    h('p', {}, link('version', `${REPOSITORY}/tree/${commit || 'main'}`, fill(texts.version, { number, commit: commit.slice(0, 7) }))),
  ];
}
