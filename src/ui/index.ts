import { anonymize, type Anonymized } from '../anonymize';
import { keyFileName, writeKey } from '../core/key';
import { loadModel, type ModelPool } from '../detect/model-client';
import { download, fill, h, start } from './dom';
import './plain.css';

const app = document.querySelector<HTMLElement>('#app')!;
app.dataset.state = 'loading';
let onLoading: (percent: number) => void = () => {};
const pool: Promise<ModelPool> = loadModel(({ loaded, total }) => onLoading(Math.floor((100 * loaded) / total)));
pool.then(() => (app.dataset.state = 'ready'), () => (app.dataset.state = 'failed'));

let text = '';
let result: Anonymized | null = null;

start((root, { ui, key }) => {
  const status = h('p', { role: 'status' });
  const output = h('section', { id: 'output' });
  const input = h('textarea', { id: 'input', value: text, oninput: () => (text = input.value) });
  const run = h('button', { id: 'run', type: 'button', disabled: true }, ui.run);
  const cancel = h('button', { id: 'cancel', type: 'button', hidden: true }, ui.cancel);

  onLoading = (percent) => (status.textContent = fill(ui.loadingModel, { percent }));
  pool.then(
    () => {
      onLoading = () => {};
      status.textContent = '';
      run.disabled = false;
    },
    (error: Error) => (status.textContent = fill(ui.modelFailed, { reason: error.message })),
  );

  function show(done: Anonymized) {
    const { detection, session, entries, leaks, tagLike } = done;
    const uncertain = detection.occurrences.filter((o) => o.uncertain).length;
    const parts: (Node | string)[] = [];
    let at = 0;
    session.tags.forEach(({ start: from, end }, i) => {
      const unsure = detection.occurrences[i]!.uncertain;
      parts.push(session.anonymized.slice(at, from), h('mark', { className: unsure ? 'uncertain' : '' }, session.anonymized.slice(from, end) + (unsure ? '?' : '')));
      at = end;
    });
    parts.push(session.anonymized.slice(at));

    output.replaceChildren(
      h('h2', {}, ui.result),
      h('p', { id: 'counts' }, detection.occurrences.length ? fill(ui.counts, { hidden: detection.occurrences.length, uncertain }) : ui.nothing),
      ...(tagLike.length ? [h('p', { className: 'problem' }, fill(ui.tagLike, { tags: tagLike.map((t) => session.original.slice(t.start, t.end)).join(', ') }))] : []),
      h('div', { className: 'result' }, ...parts),
      leaks.length
        ? h('div', { className: 'problem', id: 'leaks' }, h('p', {}, ui.leaks), h('ul', {}, ...leaks.map((l) => h('li', {}, session.anonymized.slice(Math.max(0, l.start - 30), l.end + 30)))))
        : h('div', {},
            h('p', {},
              h('button', { id: 'download-text', type: 'button', onclick: () => download('outis-document.txt', session.anonymized, 'text/plain') }, ui.downloadText), ' ',
              h('button', { id: 'download-key', type: 'button', onclick: () => {
                const created = new Date();
                download(keyFileName(created), writeKey(entries, { created, documents: 1, siteUrl: __SITE_URL__, texts: key }), 'text/markdown');
              } }, ui.downloadKey)),
            h('p', {}, ui.keyAdvice)),
    );
  }

  run.onclick = async () => {
    const abort = new AbortController();
    cancel.onclick = () => abort.abort();
    run.disabled = true;
    cancel.hidden = false;
    output.replaceChildren();
    try {
      const { detect } = await pool;
      const onProgress = (done: number) => (status.textContent = fill(ui.working, { percent: Math.floor(100 * done) }));
      onProgress(0);
      result = await anonymize(text, { model: (t) => detect(t, { signal: abort.signal, onProgress }) });
      status.textContent = '';
      show(result);
    } catch (error) {
      status.textContent = abort.signal.aborted ? ui.cancelled : fill(ui.failed, { reason: (error as Error).message });
    }
    run.disabled = false;
    cancel.hidden = true;
  };

  root.append(
    h('h1', {}, 'Outis'),
    h('p', {}, ui.test),
    h('label', { htmlFor: 'input' }, ui.input),
    input,
    h('p', {}, run, ' ', cancel),
    status,
    output,
    h('p', {}, h('a', { href: 'restore/' }, ui.toRestore)),
  );
  if (result) show(result);
});
