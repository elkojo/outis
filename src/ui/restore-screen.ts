import { isKey, KeyError, parseKey } from '../core/key';
import { restore, type Restored, type Session, type Value } from '../core/restore';
import type { KeyEntry } from '../core/types';
import { guessLanguage, type TextLanguage } from '../detect/language';
import { caseForms } from '../detect/names/case-forms';
import { editsOf, openAnswer, textAnswer, type Answer } from '../formats/answer';
import { decodeText } from '../formats/open';
import { OpenError } from '../formats/source';
import type { Language, Texts } from '../i18n';
import { button, download, failure, fill, h } from './dom';

type Problem = (ui: Texts['ui']) => string;

/** Everything about one answer. Lives outside the page, so that switching the language loses nothing. */
export class RestoreState {
  text = '';
  answer: { name: string; content: Answer } | null = null;
  key: { name: string; entries: KeyEntry[] } | null = null;
  problem: Problem | null = null;
  result: { answer: Answer; restored: Restored } | null = null;
  /** The restored document was downloaded or copied. */
  taken = false;
  /** Tags that stayed in the finished file. */
  left: string[] = [];
  /** Set by the screen that shows this state. */
  redraw: () => void = () => {};

  constructor(
    /** The key and the exact forms, if the document was made on this very page. */
    readonly here: { entries: KeyEntry[]; session: Session } | null = null,
  ) {}

  get entries() {
    return this.key?.entries ?? this.here?.entries ?? null;
  }

  /** Takes the files in any order. The key is known by its content, because people rename files and mix up fields. */
  async take(files: File[], asKey = false) {
    this.problem = null;
    this.result = null;
    let answers = 0;
    let keys = 0;
    try {
      for (const file of files) {
        const small = /\.(md|markdown|txt)$/i.test(file.name) && file.size < 20_000_000;
        const text = small ? decodeText(new Uint8Array(await file.arrayBuffer())) : '';
        if (isKey(text)) {
          if (keys++) throw new Told((ui) => ui.tooManyFiles);
          this.key = null;
          this.key = { name: file.name, entries: parseKey(text) };
        } else if (asKey) throw new KeyError('not-a-key');
        else {
          if (answers++) throw new Told((ui) => ui.tooManyFiles);
          this.answer = null;
          this.answer = { name: file.name, content: await openAnswer(file) };
        }
      }
    } catch (error) {
      this.problem = explain(error);
    }
    this.redraw();
  }

  run() {
    this.problem = null;
    this.taken = false;
    this.left = [];
    if (!this.answer && isKey(this.text)) this.problem = (ui) => ui.keyAsAnswer;
    else if (this.entries) {
      const answer = this.answer?.content ?? textAnswer(this.text);
      // The remembered forms belong to the key of this page, not to one that was loaded.
      const restored = restore(answer.text, this.entries, this.key ? undefined : this.here?.session);
      if (restored.wrongKey) this.problem = (ui) => ui.wrongKey;
      // A link or a file property may still hold a tag, so a Word file goes on.
      else if (restored.noTags && answer.kind !== 'docx') this.problem = (ui) => ui.noTags;
      else this.result = { answer, restored };
    }
    this.redraw();
  }
}

class Told extends Error {
  constructor(readonly problem: Problem) {
    super('told');
  }
}
function explain(error: unknown): Problem {
  if (error instanceof Told) return error.problem;
  if (error instanceof KeyError) return (ui) => fill(ui.keyProblems[error.problem], { line: error.line ?? '' });
  if (error instanceof OpenError) return (ui) => (error.problem === 'pdf-scan' ? ui.answerPictures : ui.openProblems[error.problem]);
  return (ui) => failure(ui, error);
}

export function restoreScreen(state: RestoreState, { ui }: Texts, language: Language, back?: () => void): HTMLElement {
  const root = h('div', { id: 'restore-screen' });
  let bubbleOf: HTMLElement | null = null;
  state.redraw = () => {
    if (state.result) drawResult(state.result);
    else drawStart();
  };

  function drawStart() {
    const file = (id: string, accept: string, asKey: boolean) => {
      const picker: HTMLInputElement = h('input', { id, type: 'file', accept, hidden: true, onchange: () => void (picker.files?.length && state.take([...picker.files], asKey)) });
      return picker;
    };
    const answerPicker = file('answer-file', '.docx,.md,.markdown,.txt,.pdf', false);
    const keyPicker = file('key', '.md,.markdown,.txt', true);
    const ready = () => Boolean(state.entries && (state.answer || state.text.trim()));
    const go = button('restore', ui.toRestore, () => state.run(), { className: 'primary', disabled: !ready() });
    const input: HTMLTextAreaElement = h('textarea', { id: 'answer', value: state.text, placeholder: ui.answerPaste, ariaLabel: ui.answer, oninput: () => {
      state.text = input.value;
      go.disabled = !ready();
    } });
    const drop = (what: 'answer' | 'key') => () => {
      state[what] = null;
      state.problem = null;
      drawStart();
    };
    root.replaceChildren(h('div', { className: 'restore-start' },
      h('h1', {}, ui.toRestore),
      h('p', {}, state.here ? ui.restoreLeadHere : ui.restoreLead),
      h('div', { className: 'hand-in' },
        state.answer
          ? h('div', { className: 'slot' }, h('span', { id: 'answer-name' }, fill(ui.answerFile, { name: state.answer.name })), button('remove-answer', ui.removeFile, drop('answer'), { className: 'quiet' }))
          : input,
        !state.answer && h('div', { className: 'actions' }, button('choose-answer', ui.chooseFile, () => answerPicker.click())),
        answerPicker),
      h('div', { className: 'slot', id: 'key-slot' },
        state.key ? h('span', { id: 'key-name' }, fill(ui.keyFile, { name: state.key.name }))
          : h('span', {}, state.here ? ui.keyHere : ui.keyHint),
        state.key ? button('remove-key', ui.removeFile, drop('key'), { className: 'quiet' }) : button('choose-key', ui.chooseKey, () => keyPicker.click()),
        keyPicker),
      state.problem && h('p', { className: 'problem', role: 'alert' }, state.problem(ui)),
      h('div', { className: 'actions' }, go, back && button('back', ui.backToReview, back)),
      !back && h('p', {}, h('a', { href: '../' }, ui.toAnonymize))));
  }

  function drawResult({ answer, restored }: NonNullable<RestoreState['result']>) {
    const { segments, missing } = restored;
    const values = segments.filter((s) => s.kind === 'value');
    const guessed = guessLanguage(answer.text);
    const wording: TextLanguage = guessed === 'other' ? language : guessed;
    const places = new Map<object, HTMLElement>();
    const bubble = h('div', { className: 'bubble', id: 'forms', hidden: true });
    const closeBubble = (focus = false) => {
      if (focus) bubbleOf?.focus();
      bubbleOf = null;
      bubble.hidden = true;
      bubble.replaceChildren();
    };

    const elements = segments.map((segment) => {
      if (segment.kind === 'text' || segment.kind === 'bracket') return segment.text;
      if (segment.kind === 'unknown') {
        const element = h('mark', { className: 'unknown', tabIndex: -1 }, segment.text);
        places.set(segment, element);
        return element;
      }
      const element: HTMLElement = h('span', { className: `value${segment.check ? ' uncertain' : ''}`, tabIndex: 0, role: 'button', title: segment.found, onclick: () => openBubble(segment, element), onkeydown: (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        openBubble(segment, element);
      } }, segment.text);
      places.set(segment, element);
      return element;
    });
    const paper = h('div', { className: 'paper restored', id: 'restored' }, ...elements);
    const frame = h('div', { className: 'document' }, paper);
    paper.append(bubble);

    function openBubble(segment: Value, element: HTMLElement) {
      const same = bubbleOf === element;
      closeBubble();
      if (same) return;
      bubbleOf = element;
      const use = (text: string) => {
        segment.text = text;
        segment.check = false;
        element.textContent = text;
        element.className = 'value';
        state.left = [];
        closeBubble(true);
        drawPanel();
      };
      // An ending the AI attached tells which form it meant, so forms ending like that come first.
      const forms = [...new Set([...caseForms(segment.entry, wording), segment.text])];
      const meant = (form: string) => (segment.ending && form.endsWith(segment.ending) ? 0 : 1);
      const own = h('input', { id: 'own-form', className: 'field', value: segment.text });
      bubble.replaceChildren(
        h('b', {}, ui.chooseForm),
        h('div', { className: 'forms' }, ...[...forms].sort((a, b) => meant(a) - meant(b)).map((form) =>
          h('button', { type: 'button', ariaPressed: String(form === segment.text), onclick: () => use(form) }, form))),
        h('form', { onsubmit: (event: SubmitEvent) => {
          event.preventDefault();
          if (own.value.trim()) use(own.value);
        } }, h('label', {}, ui.ownForm, own), h('button', { type: 'submit' }, ui.useForm)),
        button('close-forms', ui.close, () => closeBubble(true), { className: 'quiet' }));
      bubble.hidden = false;
      const [box, at] = [paper.getBoundingClientRect(), element.getBoundingClientRect()];
      bubble.style.left = `${Math.max(8, Math.min(at.left - box.left, box.width - bubble.offsetWidth - 8))}px`;
      bubble.style.top = `${at.bottom - box.top + 8}px`;
      bubble.querySelector('button')!.focus({ preventScroll: true });
      bubble.scrollIntoView({ block: 'nearest' });
    }
    root.onkeydown = (event) => {
      if (event.key === 'Escape' && bubbleOf) closeBubble(true);
    };

    const panel = h('aside', { className: 'panel', id: 'panel' });
    const copied = h('span', { role: 'status', className: 'done' });
    const failed = h('div', {});
    /** One entry per different text. A click leads to its first place. */
    const list = (title: string, id: string, items: { label: string; segment?: object }[], hint?: string) => {
      const different = [...new Map([...items].reverse().map((i) => [i.label, i])).values()].reverse();
      return different.length > 0 && h('section', {}, h('h2', {}, title), hint && h('p', { className: 'soft' }, hint), h('ul', { id, className: 'places' }, ...different.map(({ label, segment }) =>
        h('li', {}, segment ? h('button', { type: 'button', className: 'quiet', onclick: () => {
          const element = places.get(segment)!;
          closeBubble();
          element.scrollIntoView({ block: 'center' });
          element.focus({ preventScroll: true });
        } }, label) : label))));
    };
    const save = async () => {
      failed.replaceChildren();
      try {
        const again = (text: string) => restore(text, state.entries!).segments.map((s) => s.text).join('');
        const { file, parts } = await answer.write(editsOf(segments), again);
        const left = parts.flatMap((part) => restore(part, state.entries!).segments).filter((s) => s.kind === 'value').map((s) => s.found);
        state.left = [...new Set(left)];
        download(file);
        state.taken = true;
        drawPanel();
      } catch (error) {
        failed.replaceChildren(h('p', { className: 'problem', role: 'alert' }, explain(error)(ui)));
      }
    };
    function drawPanel() {
      const changed = values.filter((v) => v.altered);
      const endings = values.filter((v) => v.check);
      const unknown = segments.filter((s) => s.kind === 'unknown');
      const arrow = (v: Value) => `${v.found} → ${v.text}`;
      panel.replaceChildren(...[
        h('section', { id: 'take' },
          h('h2', { id: 'restored-count' }, fill(ui.restoredCount, { count: values.length })),
          values.length > 0 && h('p', {}, ui.restoredHint),
          answer.kind === 'pdf' && h('p', {}, ui.answerPdf),
          h('div', { className: 'actions' },
            button('download', ui.downloadResult, () => void save(), { className: 'primary' }),
            answer.kind !== 'docx' && answer.kind !== 'pdf' && button('copy-result', ui.copy, () => void navigator.clipboard.writeText(segments.map((s) => s.text).join('')).then(() => {
              state.taken = true;
              copied.textContent = ui.copied;
              drawPanel();
            })),
            copied),
          failed,
          state.left.length > 0 && h('div', { className: 'problem', id: 'left', role: 'alert' }, h('p', {}, ui.left), h('ul', {}, ...state.left.map((t) => h('li', {}, t)))),
          !changed.length && !endings.length && !unknown.length && values.length > 0 && h('p', { className: 'done' }, ui.nothingToCheck),
          h('p', { className: 'problem', id: 'limits' }, ui.limits),
          // A new tab, so that the restored text here is not lost.
          state.taken && h('p', { className: 'soft', id: 'helped' }, `${ui.helped} `, h('a', { href: `${import.meta.env.BASE_URL}support/`, target: '_blank', rel: 'noopener' }, ui.toSupport))),
        list(ui.check, 'check', endings.map((v) => ({ label: arrow(v), segment: v })), ui.checkHint),
        list(ui.unknown, 'unknown', unknown.map((s) => ({ label: s.text, segment: s }))),
        list(ui.altered, 'altered', changed.map((v) => ({ label: arrow(v), segment: v }))),
        list(ui.missing, 'missing', missing.map((e) => ({ label: e.value })), ui.missingHint),
      ].filter((n): n is HTMLElement => n instanceof HTMLElement));
    }
    drawPanel();
    root.replaceChildren(h('div', { className: 'review' },
      h('div', { className: 'toolbar' },
        h('span', { className: 'count' }),
        button('another-answer', ui.backToAnswer, () => {
          state.result = null;
          drawStart();
        }),
        back && button('back', ui.backToReview, back)),
      frame, panel));
    scrollTo(0, 0);
  }

  state.redraw();
  return root;
}
