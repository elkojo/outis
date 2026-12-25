import { analyse } from '../anonymize';
import { loadModel, type ModelPool } from '../detect/model-client';
import { openFile } from '../formats/open';
import { OpenError, type SourceDocument } from '../formats/source';
import { openText } from '../formats/text';
import type { Texts } from '../i18n';
import { button, fill, h, start } from './dom';
import { OpenDocument, reviewScreen } from './review-screen';

const app = document.querySelector<HTMLElement>('#app')!;
app.dataset.state = 'loading';
let loaded = 0;
let onLoading: () => void = () => {};
const pool: Promise<ModelPool> = loadModel((p) => {
  loaded = Math.floor((100 * p.loaded) / p.total);
  onLoading();
});
pool.then(() => (app.dataset.state = 'ready'), () => (app.dataset.state = 'failed'));

let text = '';
let opened: OpenDocument | null = null;
let demoTurned = false;
/** The file dropped or chosen, handled by the page that is on screen. */
let onFile: (file: File) => void = () => {};

for (const type of ['dragover', 'dragleave', 'drop'] as const) {
  document.addEventListener(type, (event) => {
    event.preventDefault();
    document.querySelector('.hand-in')?.classList.toggle('over', type === 'dragover');
    const file = type === 'drop' ? event.dataTransfer?.files[0] : undefined;
    if (file && !opened) onFile(file);
  });
}
// Without the key nobody can put the names back, so do not let the page go silently.
addEventListener('beforeunload', (event) => {
  if (opened && (!opened.keySaved || opened.outdated)) event.preventDefault();
});

start((root, texts) => (opened ? showReview(root, texts) : showStart(root, texts)));

function showReview(root: HTMLElement, texts: Texts) {
  root.replaceChildren(reviewScreen(opened!, texts, () => {
    opened = null;
    showStart(root, texts);
  }));
}

function showStart(root: HTMLElement, texts: Texts) {
  const { ui } = texts;
  const status = h('p', { role: 'status', className: 'status' });
  const input: HTMLTextAreaElement = h('textarea', { id: 'input', value: text, placeholder: ui.paste, ariaLabel: ui.paste, oninput: () => {
    text = input.value;
    run.disabled = !text.trim();
  } });
  const run = button('run', ui.find, () => void work(async () => openText(text)), { className: 'primary', disabled: !text.trim() });
  const cancel = button('cancel', ui.cancel, () => {}, { hidden: true });
  const picker: HTMLInputElement = h('input', { id: 'file', type: 'file', accept: '.docx,.pdf,.txt,.md,.markdown', hidden: true, onchange: () => {
    if (picker.files?.[0]) onFile(picker.files[0]);
    picker.value = '';
  } });
  const choose = button('choose', ui.chooseFile, () => picker.click());

  async function work(open: () => Promise<SourceDocument>) {
    const abort = new AbortController();
    // The workers finish the piece they are on, which can take seconds. The user does not wait for that.
    const aborted = new Promise<never>((_, reject) => abort.signal.addEventListener('abort', () => reject(abort.signal.reason)));
    aborted.catch(() => {});
    cancel.onclick = () => abort.abort();
    for (const control of [run, choose, input]) control.disabled = true;
    cancel.hidden = false;
    status.className = 'status';
    try {
      const source = await open();
      onLoading = () => (status.textContent = fill(ui.loadingModel, { percent: loaded }));
      if (app.dataset.state === 'loading') onLoading();
      const { detect } = await Promise.race([
        pool.catch((error: Error) => Promise.reject(new Error(fill(ui.modelFailed, { reason: error.message }), { cause: 'told' }))),
        aborted,
      ]);
      onLoading = () => {};
      const onProgress = (done: number) => {
        if (!abort.signal.aborted) status.textContent = fill(ui.working, { percent: Math.floor(100 * done) });
      };
      onProgress(0);
      const analysis = await Promise.race([analyse(source.text, { hardBreaks: source.hardBreaks, model: (t) => detect(t, { signal: abort.signal, onProgress }) }), aborted]);
      opened = new OpenDocument(source, analysis);
      showReview(root, texts);
      scrollTo(0, 0);
      return;
    } catch (error) {
      const { message, cause } = error as Error;
      status.textContent = abort.signal.aborted ? ui.cancelled
        : error instanceof OpenError ? ui.openProblems[error.problem]
        : cause === 'told' ? message
        : fill(ui.failed, { reason: message });
      if (!abort.signal.aborted) status.className = 'status problem';
    }
    onLoading = () => {};
    cancel.hidden = true;
    choose.disabled = input.disabled = false;
    run.disabled = !text.trim();
  }
  onFile = (file) => void (choose.disabled || work(() => openFile(file)));

  root.replaceChildren(
    h('div', { className: 'start' },
      h('div', {},
        h('h1', {}, ...ui.headline.map((line) => h('span', {}, line))),
        h('p', { className: 'lead' }, ui.lead),
        demo(ui.demo)),
      h('div', {},
        h('div', { className: 'hand-in' }, input, h('div', { className: 'actions' }, run, choose, cancel, picker)),
        status,
        h('p', { className: 'promise' }, ui.promise),
        h('p', { className: 'other-way' }, `${ui.haveAnswer} `, h('a', { href: 'restore/' }, ui.toRestore)))),
  );
}

/** One sentence whose names turn into tags, once by itself and then on every click. */
function demo(words: string[]): HTMLElement {
  const [before, name, between, account, after] = words as [string, string, string, string, string];
  const line = button('demo', '', () => {
    demoTurned = !demoTurned;
    draw();
  }, { className: 'demo' });
  const draw = () => {
    line.classList.toggle('turned', demoTurned);
    line.replaceChildren(before, h('span', { className: demoTurned ? 'tag' : 'name' }, demoTurned ? '[PERSON_4829]' : name), between, h('span', { className: demoTurned ? 'tag' : 'name' }, demoTurned ? '[ACCOUNT_3306]' : account), after);
  };
  draw();
  if (!demoTurned) setTimeout(() => {
    if (demoTurned || !line.isConnected) return;
    demoTurned = true;
    draw();
  }, 1400);
  return line;
}
