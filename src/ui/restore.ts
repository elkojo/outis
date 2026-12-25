import { KeyError, parseKey } from '../core/key';
import { restore } from '../core/restore';
import { download, fill, h, start, textBlob } from './dom';

let answer = '';
let keyFile: File | null = null;

start((root, { ui }) => {
  const output = h('section', { id: 'output' });
  const input = h('textarea', { id: 'answer', value: answer, oninput: () => (answer = input.value) });
  const file = h('input', { id: 'key', type: 'file', accept: '.md,.txt,text/markdown,text/plain', onchange: () => (keyFile = file.files?.[0] ?? null) });
  const problem = (text: string) => output.replaceChildren(h('p', { className: 'problem', role: 'alert' }, text));

  const list = (title: string, id: string, items: string[]) =>
    items.length ? [h('h3', {}, title), h('ul', { id }, ...[...new Set(items)].map((i) => h('li', {}, i)))] : [];

  const run = async () => {
    if (!keyFile) return problem(ui.keyProblems['not-a-key']);
    let entries;
    try {
      entries = parseKey(await keyFile.text());
    } catch (error) {
      if (!(error instanceof KeyError)) throw error;
      return problem(fill(ui.keyProblems[error.problem], { line: error.line ?? '' }));
    }
    const { text, segments, missing, wrongKey } = restore(answer, entries);
    if (wrongKey) return problem(ui.wrongKey);
    const values = segments.filter((s) => s.kind === 'value');
    output.replaceChildren(
      h('h2', {}, ui.result),
      h('div', { className: 'result', id: 'restored' }, ...segments.map((s) => (s.kind === 'text' ? s.text : h('mark', { className: s.kind === 'unknown' || s.check ? 'uncertain' : '' }, s.text)))),
      h('p', {}, h('button', { id: 'download', type: 'button', onclick: () => download({ name: 'outis-restored.txt', data: textBlob(text, 'text/plain') }) }, ui.downloadTxt)),
      ...list(ui.altered, 'altered', values.filter((v) => v.altered).map((v) => `${v.found} → ${v.text}`)),
      ...list(ui.check, 'check', values.filter((v) => v.check).map((v) => `${v.found} → ${v.text}`)),
      ...list(ui.unknown, 'unknown', segments.filter((s) => s.kind === 'unknown').map((s) => s.text)),
      ...list(ui.missing, 'missing', missing.map((e) => e.value)),
      h('p', {}, ui.limits),
    );
  };

  root.append(h('div', { className: 'simple' },
    h('h1', {}, ui.toRestore),
    h('label', { htmlFor: 'answer' }, ui.answer),
    input,
    h('p', {}, h('label', { htmlFor: 'key' }, `${ui.key} `), file),
    h('p', {}, h('button', { id: 'restore', type: 'button', className: 'primary', onclick: run }, ui.restore)),
    output,
    h('p', {}, h('a', { href: '../' }, ui.toAnonymize)),
  ));
});
