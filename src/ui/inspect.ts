import type { Inspection } from '../formats/pdf-covered';
import { OpenError } from '../formats/source';
import type { Texts } from '../i18n';
import { button, failure, fill, h, pageList, start } from './dom';

/** What was found, kept outside the page so that switching the language loses nothing. */
let result: { name: string; inspection: Inspection } | null = null;
let busy = false;
let onFile: (files: File[]) => void = () => {};

for (const type of ['dragover', 'dragleave', 'drop'] as const) {
  document.addEventListener(type, (event) => {
    event.preventDefault();
    document.querySelector('.hand-in')?.classList.toggle('over', type === 'dragover');
    const files = type === 'drop' ? [...(event.dataTransfer?.files ?? [])] : [];
    if (files.length) onFile(files);
  });
}

start((root, texts) => {
  const { inspect, ui, help } = texts;
  document.title = `${inspect.title} | Outis`;
  const status = h('p', { role: 'status', className: 'status' });
  const outcome = h('div', { id: 'outcome' });
  const picker: HTMLInputElement = h('input', { id: 'file', type: 'file', accept: '.pdf,application/pdf', hidden: true, onchange: () => {
    if (picker.files?.length) onFile([...picker.files]);
    picker.value = '';
  } });
  const choose = button('choose', result ? inspect.another : inspect.choose, () => picker.click(), { className: 'primary', disabled: busy });
  const show = () => {
    choose.textContent = result ? inspect.another : inspect.choose;
    outcome.replaceChildren(...(result ? report(result.name, result.inspection, texts) : []));
  };
  onFile = async ([file, ...more]) => {
    if (busy || !file) return;
    result = null;
    show();
    status.className = 'status';
    if (more.length || !/\.pdf$/i.test(file.name)) {
      status.className = 'status problem';
      status.textContent = more.length ? ui.openProblems['several-files'] : inspect.only;
      return;
    }
    busy = choose.disabled = true;
    try {
      status.textContent = fill(inspect.working, { done: 0, total: '?' });
      const { inspectPdf } = await import('../formats/pdf-covered');
      result = { name: file.name, inspection: await inspectPdf(file, { onProgress: (done, total) => (status.textContent = fill(inspect.working, { done, total })) }) };
      status.textContent = '';
    } catch (error) {
      status.className = 'status problem';
      status.textContent = error instanceof OpenError ? ui.openProblems[error.problem] : failure(ui, error);
    }
    busy = choose.disabled = false;
    // The language may have been switched meanwhile. Then this page is gone, and the new one shows the result.
    if (outcome.isConnected) show();
    else document.querySelector('#language')?.dispatchEvent(new Event('change'));
  };
  show();
  root.append(h('div', { className: 'help' },
    h('h1', {}, inspect.title),
    h('p', {}, inspect.lead),
    h('div', { className: 'hand-in inspect' }, h('p', {}, inspect.drop), h('div', { className: 'actions' }, choose, picker)),
    status,
    outcome,
    h('p', { className: 'promise' }, inspect.promise),
    h('p', { className: 'soft' }, inspect.limits),
    h('p', { className: 'actions' }, h('a', { href: '../' }, help.toStart), h('a', { href: '../help/' }, help.title))));
});

function report(name: string, found: Inspection, { inspect, ui }: Texts): HTMLElement[] {
  const serious = found.hidden.length + found.pictures.length + found.older.length > 0;
  const list = (items: string[]) => h('ul', { className: 'points' }, ...items.map((t) => h('li', {}, t)));
  const texts = (['covered', 'invisible'] as const).flatMap((look) => {
    const own = Map.groupBy(found.hidden.filter((f) => f.look === look), (f) => f.page);
    return own.size ? [h('section', { id: look }, h('h3', {}, inspect[look]),
      ...[...own].flatMap(([page, all]) => [h('p', { className: 'soft' }, fill(ui.page, { number: page + 1 })), list(all.map((f) => f.text))]))] : [];
  });
  return [h('section', { id: serious ? 'found' : 'clean', className: `verdict${serious ? ' problem' : ''}` },
    h('h2', {}, serious ? inspect.found : inspect.clean),
    h('p', { className: 'soft' }, name),
    h('p', {}, serious ? inspect.foundLead : inspect.cleanLead)),
  ...texts,
  ...(found.pictures.length ? [h('p', { id: 'below' }, fill(inspect.pictures, { pages: pageList(found.pictures) }))] : []),
  ...(found.older.length ? [h('section', { id: 'older' }, h('h3', {}, inspect.older), list(found.older))] : []),
  ...(found.beside.length ? [h('section', { id: 'beside' }, h('h3', {}, inspect.beside), list(found.beside.map((b) => `${inspect.where[b.where]}: ${b.text}`)))] : []),
  ...(found.unread.length ? [h('p', { id: 'unread' }, fill(inspect.unread, { pages: pageList(found.unread) }))] : []),
  ...(serious || found.beside.length ? [h('p', { className: 'actions' }, h('a', { href: '../', id: 'fix' }, inspect.fix))] : [])];
}
