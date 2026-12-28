import { analyse } from '../anonymize';
import { isKey } from '../core/key';
import { loadModel, type ModelPool } from '../detect/model-client';
import { openFiles } from '../formats/open';
import { OpenError, type Reading, type SourceDocument } from '../formats/source';
import { openText } from '../formats/text';
import { LANGUAGES, type Language, type Texts } from '../i18n';
import { loadSample } from '../samples';
import { offlinePanel } from './offline-panel';
import { button, failure, fill, h, LANGUAGE_NAMES, pageList, start } from './dom';
import { RestoreState, restoreScreen } from './restore-screen';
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
/** The answer to the opened document, while the user is on that screen. */
let restoring: RestoreState | null = null;
/** The invented contract is open. Nobody loses anything when it goes. */
let sample = false;
let demoTurned = false;
/** The files dropped or chosen, handled by the page that is on screen. */
let onFiles: (files: File[]) => void = () => {};

for (const type of ['dragover', 'dragleave', 'drop'] as const) {
  document.addEventListener(type, (event) => {
    event.preventDefault();
    document.querySelector('.hand-in')?.classList.toggle('over', type === 'dragover');
    const files = type === 'drop' ? [...(event.dataTransfer?.files ?? [])] : [];
    if (!files.length) return;
    if (restoring) void restoring.take(files);
    else if (!opened) onFiles(files);
  });
}
// Without the key nobody can put the names back, so do not let the page go silently.
addEventListener('beforeunload', (event) => {
  if (opened && !sample && (!opened.keySaved || opened.outdated)) event.preventDefault();
});

start((root, texts, language) => (restoring ? showRestore(root, texts, language) : opened ? showReview(root, texts, language) : showStart(root, texts, language)));

function showReview(root: HTMLElement, texts: Texts, language: Language) {
  root.replaceChildren(reviewScreen(opened!, texts, () => {
    opened = null;
    showStart(root, texts, language);
  }, (saved) => {
    restoring = new RestoreState(saved);
    showRestore(root, texts, language);
    scrollTo(0, 0);
  }, () => {
    showReview(root, texts, language);
    document.querySelector<HTMLElement>('#document-language')!.focus();
  }));
}

function showRestore(root: HTMLElement, texts: Texts, language: Language) {
  root.replaceChildren(restoreScreen(restoring!, texts, language, () => {
    restoring = null;
    showReview(root, texts, language);
  }));
}

function showStart(root: HTMLElement, texts: Texts, language: Language) {
  const { ui, inspect } = texts;
  const status = h('p', { role: 'status', className: 'status' });
  const question = h('div', { id: 'question', className: 'question', hidden: true });
  const input: HTMLTextAreaElement = h('textarea', { id: 'input', value: text, placeholder: ui.paste, ariaLabel: ui.paste, oninput: () => {
    text = input.value;
    run.disabled = !text.trim();
  } });
  const run = button('run', ui.find, () => void work(async () => openText(text)), { className: 'primary', disabled: !text.trim() });
  const cancel = button('cancel', ui.cancel, () => {}, { hidden: true });
  const picker: HTMLInputElement = h('input', { id: 'file', type: 'file', accept: '.docx,.pdf,.txt,.md,.markdown,image/*', multiple: true, hidden: true, onchange: () => {
    if (picker.files?.length) onFiles([...picker.files]);
    picker.value = '';
  } });
  const choose = button('choose', ui.chooseFile, () => picker.click());
  const trySample = button('sample', ui.trySample, () => void work(async () => openText(await loadSample(language)), true), { className: 'quiet' });

  /** Asks for the language of pages that are only pictures. The reader knows the letters of one language at a time. */
  const ask = (pages: number[], optional: boolean) =>
    new Promise<Language | null>((resolve) => {
      const answer = (value: Language | null) => {
        question.hidden = true;
        resolve(value);
      };
      const select = h('select', { id: 'scan-language' }, ...LANGUAGES.map((l) => h('option', { value: l, selected: l === language }, LANGUAGE_NAMES[l])));
      status.textContent = '';
      question.replaceChildren(
        h('p', {}, fill(ui.scanQuestion, { pages: pageList(pages) })),
        h('label', {}, ui.scanLanguage, select),
        h('div', { className: 'actions' },
          button('read-pages', ui.scanRead, () => answer(select.value as Language), { className: 'primary' }),
          optional && button('skip-pages', ui.scanSkip, () => answer(null))),
        h('p', { className: 'soft' }, ui.scanLoad));
      question.hidden = false;
      select.focus();
    });

  async function work(open: (reading: Reading) => Promise<SourceDocument>, invented = false) {
    const abort = new AbortController();
    // The workers finish the piece they are on, which can take seconds. The user does not wait for that.
    const aborted = new Promise<never>((_, reject) => abort.signal.addEventListener('abort', () => reject(abort.signal.reason)));
    aborted.catch(() => {});
    cancel.onclick = () => abort.abort();
    for (const control of [run, choose, trySample, input]) control.disabled = true;
    cancel.hidden = false;
    status.className = 'status';
    try {
      const source = await Promise.race([
        open({
          ask,
          onProgress: (done, total) => {
            if (!abort.signal.aborted) status.textContent = done ? fill(ui.scanReading, { done, total }) : ui.scanStart;
          },
          signal: abort.signal,
        }),
        aborted,
      ]);
      if (isKey(source.text)) throw new Error('key', { cause: 'key' });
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
      sample = invented;
      showReview(root, texts, language);
      scrollTo(0, 0);
      return;
    } catch (error) {
      const { message, cause } = error as Error;
      if (cause === 'key') status.replaceChildren(`${ui.keyAsDocument} `, h('a', { href: 'restore/', id: 'key-to-restore' }, ui.toRestore));
      else status.textContent = abort.signal.aborted ? ui.cancelled
        : error instanceof OpenError ? ui.openProblems[error.problem]
        : cause === 'told' ? message
        : failure(ui, error);
      if (!abort.signal.aborted) status.className = 'status problem';
    }
    onLoading = () => {};
    cancel.hidden = question.hidden = true;
    choose.disabled = trySample.disabled = input.disabled = false;
    run.disabled = !text.trim();
  }
  onFiles = (files) => void (choose.disabled || work((reading) => openFiles(files, reading)));

  root.replaceChildren(
    h('div', { className: 'start' },
      h('div', {},
        h('h1', {}, ...ui.headline.map((line) => h('span', {}, line))),
        h('p', { className: 'lead' }, ui.lead),
        h('ol', { className: 'steps' }, ...ui.steps.map((s) => h('li', {}, s))),
        demo(ui.demo)),
      h('div', {},
        h('div', { className: 'hand-in' }, input, h('div', { className: 'actions' }, run, choose, trySample, cancel, picker)),
        h('p', { className: 'soft', id: 'reads' }, `${ui.reads} `, h('a', { href: 'help/#languages' }, ui.readsMore)),
        question,
        status,
        h('p', { className: 'promise' }, ui.promise),
        h('p', { className: 'other-way' }, `${ui.haveAnswer} `, h('a', { href: 'restore/' }, ui.toRestore)),
        h('p', {}, h('a', { href: 'check/', id: 'to-check' }, inspect.link)),
        h('p', {}, h('a', { href: 'help/', id: 'to-help' }, ui.toHelp)),
        h('p', {}, h('a', { href: 'support/', id: 'to-support' }, ui.toSupport))),
      offlinePanel(texts)),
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
