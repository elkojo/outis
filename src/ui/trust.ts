import { REPOSITORY, version } from './footer';
import { h, start } from './dom';

start((root, { trust, help }) => {
  document.title = `${trust.title} | Outis`;
  const { commit } = version();
  /** Where a reader can check what the section says. */
  const proofs: Record<string, HTMLAnchorElement[]> = {
    code: [h('a', { href: `${REPOSITORY}/tree/${commit || 'main'}`, rel: 'noreferrer' }, trust.links.code), h('a', { href: `${REPOSITORY}/blob/${commit || 'main'}/THIRD_PARTY.md`, rel: 'noreferrer' }, trust.links.licenses)],
    sent: [h('a', { href: '../help/#verify' }, trust.links.verify)],
    tests: [h('a', { href: `${REPOSITORY}/actions`, rel: 'noreferrer' }, trust.links.runs), h('a', { href: `${REPOSITORY}/tree/${commit || 'main'}/tests`, rel: 'noreferrer' }, trust.links.tests)],
    limits: [h('a', { href: '../help/#limits' }, trust.links.limits)],
    report: [h('a', { href: `${REPOSITORY}/issues`, rel: 'noreferrer' }, trust.links.issues)],
  };
  root.append(h('div', { className: 'help' },
    h('h1', {}, trust.title),
    h('p', {}, trust.lead),
    ...trust.sections.map(({ id, title, text, list }) => h('section', { id },
      h('h2', {}, title),
      ...text.map((t) => h('p', {}, t)),
      list.length > 0 && h('ul', { className: 'points' }, ...list.map((t) => h('li', {}, t))),
      proofs[id] && h('p', { className: 'actions' }, ...proofs[id]))),
    h('p', { className: 'actions' }, h('a', { href: '../' }, help.toStart), h('a', { href: '../help/' }, help.title))));
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
});
