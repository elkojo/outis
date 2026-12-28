import { h, start } from './dom';
import { offlinePanel } from './offline-panel';

start((root, texts) => {
  const { help, ui } = texts;
  document.title = `${help.title} | Outis`;
  root.append(h('div', { className: 'help' },
    h('h1', {}, help.title),
    h('nav', { ariaLabel: help.title }, h('ul', {}, ...help.sections.map(({ id, title }) => h('li', {}, h('a', { href: `#${id}` }, title))))),
    ...help.sections.map(({ id, title, text, list, after }) => h('section', { id },
      h('h2', {}, title),
      ...text.map((t) => h('p', {}, t)),
      list.length > 0 && h('ul', { className: 'points' }, ...list.map((t) => h('li', {}, t))),
      ...after.map((t) => h('p', {}, t)),
      id === 'languages' && h('div', { className: 'table' }, h('table', {},
        h('thead', {}, h('tr', {}, ...help.languages.columns.map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, ...help.languages.rows.map(([name, ...cells]) => h('tr', {}, h('th', { scope: 'row' }, name), ...cells.map((c) => h('td', {}, c))))))),
      id === 'offline' && offlinePanel(texts, null))),
    h('p', { className: 'actions' }, h('a', { href: '../' }, help.toStart), h('a', { href: '../restore/' }, help.toRestore), h('a', { href: '../support/', id: 'to-support' }, ui.toSupport))));
  // The sections were not there yet when the browser looked for the one in the address.
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
});
