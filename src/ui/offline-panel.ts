import { latestVersion, offlineState, removeOffline, saveForOffline, updateOffline } from '../offline/offline';
import type { Texts } from '../i18n';
import { button, fill, h } from './dom';
import { version } from './footer';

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
  const age = h('div', { className: 'slot', id: 'offline-version', hidden: true });
  const installing = h('div', { className: 'actions' });
  const say = (text: string, ...more: HTMLElement[]) => saving.replaceChildren(h('span', { role: 'status' }, text), ...more);

  const tell = (text: string, ...more: HTMLElement[]) => {
    age.hidden = !text;
    age.replaceChildren(h('span', { role: 'status' }, text), ...more);
  };
  const named = ({ number, commit }: { number: string; commit: string }) => (commit ? `${number} (${commit.slice(0, 7)})` : number);
  let updating = false;
  /** Is the saved copy the latest version? Asked only for a saved copy, a page from the site is always new. */
  let checking: Promise<void> | null = null;
  const check = () => (checking ??= compare().finally(() => (checking = null)));
  const compare = async () => {
    if (updating) return;
    const own = version();
    const latest = await latestVersion();
    if (updating || (await offlineState()) !== 'saved') return;
    if (!latest) tell(fill(offline.unknown, { number: named(own) }));
    else if (latest.number === own.number && latest.commit === own.commit) tell(fill(offline.latest, { number: named(own) }));
    else tell(fill(offline.newer, { number: named(latest), own: named(own) }), button('offline-update', offline.update, () => void update(), { className: 'primary' }));
  };
  const update = async () => {
    updating = true;
    tell(fill(offline.updating, { percent: 0 }));
    try {
      // Loading the page again would lose a text that is already typed in.
      const empty = () => !document.querySelector<HTMLTextAreaElement>('#input')?.value;
      const done = await updateOffline((share) => tell(fill(offline.updating, { percent: Math.floor(100 * share) })), empty);
      if (done) location.reload();
      else tell(offline.ready);
    } catch (error) {
      updating = false;
      tell(fill(offline.failed, { reason: (error as Error).message }), button('offline-update', offline.update, () => void update(), { className: 'primary' }));
    }
  };

  const draw = async (problem = '') => {
    const state = await offlineState();
    if (state === 'saved') void check();
    else tell('');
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
    void offlineState().then((state) => { if (state === 'saved') void check(); });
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
    h('ol', { className: 'steps' }, h('li', {}, offline.steps[0]!, saving, age), h('li', {}, offline.steps[1]!, connection), h('li', {}, offline.steps[2]!)),
    installing);
}
