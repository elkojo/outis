import { offlineState, removeOffline, saveForOffline } from '../offline/offline';
import type { Texts } from '../i18n';
import { button, fill, h } from './dom';

/** Chrome and Edge offer the installation with this event. Other browsers have it in a menu. */
interface InstallEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let install: InstallEvent | null = null;
let onChange = () => {};
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  install = event as InstallEvent;
  onChange();
});
for (const type of ['online', 'offline', 'appinstalled']) {
  addEventListener(type, () => {
    if (type === 'appinstalled') install = null;
    onChange();
  });
}

/** Save, disconnect, work. The same panel on the start page and on the help page. */
export function offlinePanel({ offline }: Texts, heading: 'h2' | null = 'h2'): HTMLElement {
  const saving = h('div', { className: 'slot', id: 'offline-control' });
  const connection = h('p', { role: 'status', className: 'done', id: 'offline-now' });
  const installing = h('div', { className: 'actions' });
  const say = (text: string, ...more: HTMLElement[]) => saving.replaceChildren(h('span', { role: 'status' }, text), ...more);

  const draw = async (problem = '') => {
    const state = await offlineState();
    if (state === 'unsupported') say(offline.unsupported);
    else if (state === 'saved') say(offline.saved, button('offline-remove', offline.remove, () => void removeOffline().then(() => draw()), { className: 'quiet' }));
    else say(problem || offline.off, button('offline-save', offline.save, () => void save(), { className: 'primary' }));
  };
  const save = async () => {
    say(fill(offline.saving, { percent: 0 }));
    try {
      await saveForOffline((share) => (saving.firstElementChild!.textContent = fill(offline.saving, { percent: Math.floor(100 * share) })));
      await draw();
    } catch (error) {
      await draw(fill(offline.failed, { reason: (error as Error).message }));
    }
  };
  onChange = () => {
    // Browsers are sure only when there is no connection at all. "Online" may be wrong, so the page never claims it.
    connection.textContent = navigator.onLine ? '' : offline.now;
    installing.replaceChildren(...(install ? [button('install', offline.install, () => void add())] : []));
  };
  const add = async () => {
    const event = install!;
    // The browser lets us ask only once per event.
    install = null;
    onChange();
    // An app that does not open without a connection would disappoint, so it is saved as well.
    if ((await event.prompt()).outcome === 'accepted' && (await offlineState()) === 'off') await save();
  };
  onChange();
  void draw();
  return h('div', { className: 'offline' },
    heading && h(heading, {}, offline.title),
    h('p', {}, offline.lead),
    h('ol', { className: 'steps' }, h('li', {}, offline.steps[0]!, saving), h('li', {}, offline.steps[1]!, connection), h('li', {}, offline.steps[2]!)),
    installing);
}
