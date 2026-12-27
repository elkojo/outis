import { offlineState, removeOffline, saveForOffline } from '../offline/offline';
import type { Texts } from '../i18n';
import { button, fill, h, start } from './dom';

start((root, { help, ui }) => {
  document.title = `${help.title} | Outis`;
  root.append(h('div', { className: 'help' },
    h('h1', {}, help.title),
    h('nav', { ariaLabel: help.title }, h('ul', {}, ...help.sections.map(({ id, title }) => h('li', {}, h('a', { href: `#${id}` }, title))))),
    ...help.sections.map(({ id, title, text, list, after }) => h('section', { id },
      h('h2', {}, title),
      ...text.map((t) => h('p', {}, t)),
      list.length > 0 && h('ul', { className: 'points' }, ...list.map((t) => h('li', {}, t))),
      ...after.map((t) => h('p', {}, t)),
      id === 'offline' && offlineControl(help.offline))),
    h('p', { className: 'actions' }, h('a', { href: '../' }, help.toStart), h('a', { href: '../restore/' }, help.toRestore), h('a', { href: 'https://github.com/elkojo/outis', rel: 'noreferrer' }, help.source), h('a', { href: '../support/', id: 'to-support' }, ui.toSupport))));
  // The sections were not there yet when the browser looked for the one in the address.
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
});

function offlineControl(texts: Texts['help']['offline']): HTMLElement {
  const box = h('div', { className: 'slot', id: 'offline-control' });
  const say = (text: string, ...more: HTMLElement[]) => box.replaceChildren(h('span', { role: 'status' }, text), ...more);
  const draw = async (problem = '') => {
    const state = await offlineState();
    if (state === 'unsupported') say(texts.unsupported);
    else if (state === 'saved') say(texts.saved, button('offline-remove', texts.remove, () => void removeOffline().then(() => draw())));
    else say(problem || texts.off, button('offline-save', texts.save, () => void save(), { className: 'primary' }));
  };
  const save = async () => {
    say(fill(texts.saving, { percent: 0 }));
    try {
      await saveForOffline((share) => (box.firstElementChild!.textContent = fill(texts.saving, { percent: Math.floor(100 * share) })));
      await draw();
    } catch (error) {
      await draw(fill(texts.failed, { reason: (error as Error).message }));
    }
  };
  void draw();
  return box;
}
