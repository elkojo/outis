import type { Analysis } from '../anonymize';
import { blindSpots, suggest, type Reason, type Suggestion } from '../check/suggest';
import { CATEGORIES, type Category, type Group } from '../core/categories';
import { findLeaks } from '../core/document';
import { cleanLabel, createCode, documentFileName, keyFileName, writeKey } from '../core/key';
import type { Place } from '../core/review';
import type { Session } from '../core/restore';
import type { KeyEntry } from '../core/types';
import { LeakError, type Block, type PartName, type Picture, type SourceDocument } from '../formats/source';
import { LANGUAGES, type Texts } from '../i18n';
import { button, download, failure, fill, h, LANGUAGE_NAMES, pageList, textBlob } from './dom';
import { pageView } from './page-view';

const FIRST_SUGGESTIONS = 10;
/** From this many on, suggestions of one kind can be decided together. */
const MANY = 5;
/** Order on the screen, as on a page. In the file the header comes last. */
const PARTS: PartName[] = ['header', 'body', 'footnotes', 'footer', 'comments', 'other'];
const ALL_CATEGORIES = Object.keys(CATEGORIES) as Category[];

/** Everything about one opened document. Lives outside the page, so that switching the language loses nothing. */
export class OpenDocument {
  view: 'names' | 'tags' | 'pages' = 'names';
  uncertainAt = 0;
  allSuggestions = false;
  confirmed = false;
  includeUnreadable = false;
  /** What the user decided about each picture. A picture without a decision keeps the Word file from being saved. */
  readonly pictures = new Map<Picture, 'remove' | 'keep'>();
  /** Kinds of suggestions the user wants to see one by one. */
  readonly openReasons = new Set<Reason>();
  /** In the names of document and key, so that everybody sees which belong together. */
  readonly code = createCode();
  label = '';
  /** Text range shown to the user right now. */
  current: { start: number; end: number } | null = null;
  readonly openCategories = new Set<Category>();
  overviewOpen = false;
  documentSaved = false;
  savedFormat: 'own' | 'markdown' = 'own';
  keySaved = false;
  /** Something changed after the document was saved, so document and key no longer fit together. */
  outdated = false;
  /** What the last saved key belongs to. Later changes on the page do not touch it. */
  saved: { entries: KeyEntry[]; session: Session } | null = null;
  problem: { places: { where: string; text: string }[] } | { reason: unknown } | null = null;
  listeners = new AbortController();

  constructor(
    readonly source: SourceDocument,
    public analysis: Analysis,
  ) {
    // What was not read can only be seen in the picture.
    if (source.scanned?.length) this.view = 'pages';
  }

  /** Searches the text again with the rules of another language. Decisions about the text start anew, those about pictures stay. */
  async setLanguage(language: Analysis['language']) {
    this.analysis = await this.analysis.again(language);
    this.uncertainAt = 0;
    this.current = null;
    this.confirmed = this.allSuggestions = false;
    this.openReasons.clear();
    this.problem = null;
    if (this.documentSaved) this.outdated = true;
  }
}

export function reviewScreen(state: OpenDocument, { ui, key }: Texts, close: () => void, onAnswer: (saved: NonNullable<OpenDocument['saved']>) => void, onLanguage: () => void): HTMLElement {
  const { source, analysis } = state;
  const { review } = analysis;
  state.listeners.abort();
  state.listeners = new AbortController();
  const { signal } = state.listeners;

  let suggestions: Suggestion[] = [];

  // ---------------------------------------------------------------- the document

  const blocks = source.blocks.map((block) => {
    const element = h(block.kind === 'heading' ? 'h2' : 'div', { className: `block ${block.kind}` });
    if (block.kind === 'attribute') element.dataset.note = ui.attribute;
    return { block, element, drawn: '' };
  });
  const bubble = h('div', { className: 'bubble', hidden: true });
  const paper = h('div', { className: `paper ${source.kind}`, id: 'document' }, ...arrange([...blocks].sort((a, b) => PARTS.indexOf(a.block.part) - PARTS.indexOf(b.block.part))), bubble);

  function arrange(items: { block: Block; element: HTMLElement }[]): HTMLElement[] {
    const out: HTMLElement[] = [];
    let part: PartName = 'body';
    let row: { number: number; element: HTMLElement } | undefined;
    let page = -1;
    for (const { block, element } of items) {
      if (block.page !== undefined && block.page !== page && source.pages!.shapes.length > 1) {
        out.push(h('h2', { className: 'part' }, fill(ui.page, { number: block.page + 1 })));
        row = undefined;
      }
      page = block.page ?? page;
      if (block.part !== part) out.push(h('h2', { className: 'part' }, block.part === 'body' ? '' : ui.parts[block.part]));
      part = block.part;
      if (block.row === undefined) row = undefined;
      else if (row?.number === block.row) {
        row.element.append(element);
        continue;
      } else {
        row = { number: block.row, element: h('div', { className: 'row' }, element) };
        out.push(row.element);
        continue;
      }
      out.push(element);
    }
    return out;
  }

  const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && a.end > b.start;

  function drawDocument() {
    const marks: { start: number; end: number; place?: Place; gone?: boolean }[] = [
      ...review.cut.gone.map((g) => ({ ...g, gone: true })),
      ...review.places.map((place) => ({ start: place.start, end: place.end, place })),
      ...suggestions.flatMap((s) => s.places),
    ].sort((a, b) => a.start - b.start);
    let next = 0;
    for (const entry of blocks) {
      const { block, element } = entry;
      while (next < marks.length && marks[next]!.end <= block.start) next++;
      const inside: typeof marks = [];
      for (let i = next; i < marks.length && marks[i]!.start < block.end; i++) inside.push(marks[i]!);
      const isCurrent = (m: { start: number; end: number }) => state.current !== null && overlaps(m, state.current);
      const signature = `${state.view}|${inside
        .map((m) => `${m.start}-${m.end}${m.gone ? 'g' : m.place ? `${m.place.hidden}${m.place.uncertain}${review.tagOf(m.place)}` : 's'}${isCurrent(m)}`)
        .join()}`;
      if (signature === entry.drawn) continue;
      entry.drawn = signature;

      const parts: HTMLElement[] = [];
      const plain = (start: number, end: number, className = '') => {
        if (end <= start) return;
        const span = h('span', { className }, review.text.slice(start, end));
        span.dataset.at = String(start);
        parts.push(span);
      };
      let at = block.start;
      for (const m of inside) {
        const [start, end] = [Math.max(m.start, at), Math.min(m.end, block.end)];
        if (start >= end) continue;
        plain(at, start);
        at = end;
        const current = isCurrent(m) ? ' current' : '';
        if (m.gone) {
          if (state.view !== 'tags') parts.push(h('del', { title: ui.gone }, review.text.slice(start, end)));
        } else if (m.place) parts.push(drawPlace(m.place, start, end, current));
        else plain(start, end, `suspect${current}`);
      }
      plain(at, block.end);
      element.replaceChildren(...parts);
    }
  }

  function drawPlace(place: Place, start: number, end: number, current: string): HTMLElement {
    const asTag = place.hidden && state.view === 'tags';
    // A value that runs over two paragraphs is one tag, written where it starts.
    const isFirst = start === place.start || review.cut.gone.some((g) => g.start <= place.start && g.end === start);
    const text = asTag ? (isFirst ? review.tagOf(place) : '') : review.text.slice(start, end);
    const label = key.categories[review.subject(place.entity).category];
    const look = place.hidden ? `tag${place.uncertain ? ' uncertain' : ''}` : 'shown';
    const element = h('span', { className: `place ${look}${current}`, tabIndex: 0, role: 'button', ariaPressed: String(place.hidden), title: label }, text);
    Object.assign(element.dataset, { at: start, end, place: place.id });
    if (asTag) element.dataset.whole = '';
    return element;
  }

  const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  function goTo(range: { start: number; end: number }) {
    state.current = { start: range.start, end: range.end };
    const page = source.blocks.find((b) => range.start >= b.start && range.start < b.end)?.page;
    if (state.view === 'pages' && page !== undefined) return pagesView!.show(page, range);
    drawDocument();
    paper.querySelector('.current')?.scrollIntoView({ block: 'center', behavior: smooth });
  }

  // ---------------------------------------------------------------- the bubble next to a place or a selection

  function openBubble(anchor: DOMRect, ...content: HTMLElement[]) {
    bubble.replaceChildren(...content);
    bubble.hidden = false;
    const box = paper.getBoundingClientRect();
    bubble.style.left = `${Math.max(8, Math.min(anchor.left - box.left, box.width - bubble.offsetWidth - 8))}px`;
    bubble.style.top = `${anchor.bottom - box.top + 8}px`;
  }
  function closeBubble() {
    bubble.hidden = true;
    bubble.replaceChildren();
  }

  const categorySelect = (selected: Category, onchange: (category: Category) => void) => {
    const select: HTMLSelectElement = h(
      'select',
      { id: 'category', onchange: () => onchange(select.value as Category) },
      ...ALL_CATEGORIES.map((c) => h('option', { value: c, selected: c === selected }, key.categories[c])),
    );
    return select;
  };

  function showPlace(id: number) {
    const place = review.places.find((p) => p.id === id);
    const element = paper.querySelector(`[data-place="${id}"]`);
    if (!place || !element) return closeBubble();
    const subject = review.subject(place.entity);
    const siblings = review.places.filter((p) => p.entity === place.entity);
    const others = review.subjects().filter((s) => s.subject.id !== subject.id && s.subject.category === subject.category && s.places.some((p) => p.hidden));
    const act = (change: () => void) => () => {
      const pressed = document.activeElement?.id;
      change();
      changed();
      showPlace(id);
      if (pressed) (document.getElementById(pressed) ?? document.getElementById('toggle'))?.focus({ preventScroll: true });
    };

    const content: (HTMLElement | false)[] = [
      h('b', {}, review.textOf(place)),
      h('div', { className: 'actions' },
        // Hidden, but only just in case: the user can also say that this is right.
        place.hidden && place.uncertain && button('keep', ui.keepHidden, act(() => review.setPlace(id, true)), { className: 'primary' }),
        button('toggle', place.hidden ? ui.leave : ui.hide, act(() => review.setPlace(id, !place.hidden))),
        siblings.length > 1 && siblings.some((p) => p.hidden) && button('leave-all', fill(ui.leaveAll, { count: siblings.length }), act(() => review.setSubject(subject.id, false))),
        siblings.length > 1 && siblings.some((p) => !p.hidden) && button('hide-all', fill(ui.hideAll, { count: siblings.length }), act(() => review.setSubject(subject.id, true)))),
    ];
    if (place.hidden) {
      content.push(h('label', {}, ui.category, categorySelect(subject.category, (c) => act(() => review.recategorize(subject.id, c))())));
      if (subject.category === 'PERSON') {
        const name: HTMLInputElement = h('input', { id: 'base-form', className: 'field', value: subject.value, onchange: act(() => review.rename(subject.id, name.value)) });
        content.push(h('label', {}, ui.baseForm, name));
      }
      if (others.length) {
        const same: HTMLSelectElement = h('select', { id: 'same-as', onchange: act(() => review.merge(Number(same.value), subject.id)) },
          h('option', { value: '' }, ui.sameAsPick), ...others.map((o) => h('option', { value: String(o.subject.id) }, o.subject.value)));
        content.push(h('label', {}, ui.sameAs, same));
      }
      if (siblings.length > 1) content.push(button('split', ui.someoneElse, act(() => review.split(id))));
    }
    content.push(button('close-bubble', ui.close, () => {
      closeBubble();
      paper.querySelector<HTMLElement>(`[data-place="${id}"]`)?.focus();
    }, { className: 'quiet' }));
    openBubble(element.getBoundingClientRect(), ...content.filter((c) => c !== false));
  }

  /** A click only asks. One that uncovers a value right away could do so unnoticed. */
  function openPlace(element: HTMLElement) {
    const id = Number(element.dataset.place);
    state.current = null;
    drawDocument();
    showPlace(id);
    document.getElementById('toggle')?.focus({ preventScroll: true });
  }

  const placeAt = (event: Event) => (event.target as Element).closest<HTMLElement>('[data-place]');
  paper.addEventListener('click', (event) => {
    const element = placeAt(event);
    if (element && getSelection()?.isCollapsed !== false) openPlace(element);
    // The path, because a button in the box is replaced as soon as it was pressed.
    else if (!event.composedPath().includes(bubble) && getSelection()?.isCollapsed !== false) closeBubble();
  });
  paper.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !bubble.hidden) document.getElementById('close-bubble')?.click();
    const element = placeAt(event);
    if (!element || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    openPlace(element);
  });

  /** The selected part of the document as offsets. A tag is always taken whole. */
  function selectedRange(): { start: number; end: number; box: DOMRect } | null {
    const selection = getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!paper.contains(range.commonAncestorContainer) || bubble.contains(range.commonAncestorContainer)) return null;
    const pieces = [...paper.querySelectorAll<HTMLElement>('[data-at]')].filter((p) => p.firstChild && range.intersectsNode(p.firstChild));
    const offsets = pieces.map((piece) => {
      const at = Number(piece.dataset.at);
      if (piece.dataset.whole !== undefined) return { start: at, end: Number(piece.dataset.end) };
      const text = piece.firstChild!;
      return {
        start: at + (range.startContainer === text ? range.startOffset : 0),
        end: at + (range.endContainer === text ? range.endOffset : text.textContent!.length),
      };
    }).filter((o) => o.end > o.start);
    const partAt = (at: number) => source.blocks.find((b) => at >= b.start && at < b.end)?.part;
    // The parts are shown in another order than they have in the file, so a selection cannot run from one into the next.
    if (!offsets.length || partAt(offsets[0]!.start) !== partAt(offsets.at(-1)!.start)) return null;
    return { start: offsets[0]!.start, end: offsets.at(-1)!.end, box: range.getBoundingClientRect() };
  }

  const guessCategory = (text: string): Category => (/\d/.test(text) || !/\p{Lu}/u.test(text) || /^\p{Lu}{1,4}$/u.test(text) ? 'CUSTOM' : 'PERSON');

  function offerSelection() {
    const range = selectedRange();
    if (!range || !review.text.slice(range.start, range.end).trim()) return;
    const text = review.text.slice(range.start, range.end).trim();
    let category = guessCategory(text);
    openBubble(
      range.box,
      h('label', {}, fill(ui.hideSelection, { text: text.length > 60 ? `${text.slice(0, 57)}...` : text }), categorySelect(category, (c) => (category = c))),
      h('div', { className: 'actions' },
        button('hide-selection', ui.hide, () => {
          review.hide(range.start, range.end, category);
          getSelection()?.removeAllRanges();
          closeBubble();
          changed();
        }, { className: 'primary' }),
        button('close-bubble', ui.close, closeBubble, { className: 'quiet' })),
    );
  }
  let pointerDown = false;
  let timer = 0;
  const later = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => !pointerDown && offerSelection(), 200);
  };
  document.addEventListener('pointerdown', () => (pointerDown = true), { signal });
  for (const event of ['pointerup', 'pointercancel']) document.addEventListener(event, () => { pointerDown = false; later(); }, { signal });
  document.addEventListener('selectionchange', later, { signal });

  // ---------------------------------------------------------------- the panel

  const step = (number: number, title: string) => h('h2', {}, h('span', { className: 'number tag' }, String(number)), title);
  const context = (range: { start: number; end: number }, id: string) => {
    const { text } = review;
    const lineEnd = text.indexOf('\n', range.end);
    // Whole words only, so nothing is cut in half.
    const before = text.slice(text.lastIndexOf('\n', range.start - 1) + 1, range.start).replace(/^.*?(\S*.{0,45})$/su, '$1');
    const after = text.slice(range.end, lineEnd < 0 ? undefined : lineEnd).replace(/^(.{0,45}\S*).*$/su, '$1');
    return h('button', { id, type: 'button', className: 'context', onclick: () => goTo(range) },
      before, h('b', {}, text.slice(range.start, range.end)), after);
  };

  /** Uncertain places, the same text of the same person or thing only once. */
  function uncertainGroups(): Place[][] {
    const groups = new Map<string, Place[]>();
    for (const place of review.places) {
      if (!place.uncertain) continue;
      const id = `${place.entity} ${review.textOf(place)}`;
      groups.get(id)?.push(place) ?? groups.set(id, [place]);
    }
    return [...groups.values()];
  }

  const uncertainStep = h('section', { id: 'uncertain' });
  function drawUncertain() {
    const groups = uncertainGroups();
    uncertainStep.classList.toggle('finished', !groups.length);
    if (!groups.length) return uncertainStep.replaceChildren(step(1, ui.step1), h('p', { className: 'done' }, ui.step1Done));
    state.uncertainAt = Math.min(state.uncertainAt, groups.length - 1);
    const group = groups[state.uncertainAt]!;
    const move = (by: number) => {
      state.uncertainAt = (state.uncertainAt + by + groups.length) % groups.length;
      drawUncertain();
      goTo(groups[state.uncertainAt]![0]!);
    };
    const decide = (hidden: boolean) => () => {
      review.setPlaces(group.map((p) => p.id), hidden);
      state.current = null;
      changed();
      const [next] = uncertainGroups().slice(state.uncertainAt);
      if (next) goTo(next[0]!);
    };
    uncertainStep.replaceChildren(
      step(1, ui.step1),
      context(group[0]!, 'uncertain-context'),
      h('p', { className: 'soft' }, key.categories[review.subject(group[0]!.entity).category], group.length > 1 && `, ${fill(ui.times, { count: group.length })}`),
      h('div', { className: 'actions' }, button('keep-hidden', ui.keepHidden, decide(true), { className: 'primary' }), button('leave-visible', ui.leave, decide(false))),
      h('div', { className: 'actions' },
        button('previous', ui.previous, () => move(-1), { disabled: groups.length < 2 }),
        h('span', { id: 'uncertain-count' }, fill(ui.uncertainLeft, { index: state.uncertainAt + 1, count: groups.length })),
        button('next', ui.next, () => move(1), { disabled: groups.length < 2 })),
    );
  }

  /** What the tool cannot read, apart from pages that are left out anyway. */
  const unreadable = () => source.unreadable.filter((u) => u.page === undefined || !review.cut.pages.includes(u.page));

  const doubts = () => (source.doubts ?? []).filter((d) => !review.cut.pages.includes(d.page));

  const suggestionStep = h('section', { id: 'suggestions' });
  function drawSuggestions() {
    // Never marked as done: an empty list does not mean that nothing was missed.
    const kinds = Map.groupBy(suggestions, (s) => s.reason);
    const together = [...kinds].filter(([reason, all]) => all.length >= MANY && !state.openReasons.has(reason));
    const single = suggestions.map((s, i) => ({ s, i })).filter(({ s }) => !together.some(([reason]) => reason === s.reason));
    const shown = state.allSuggestions ? single : single.slice(0, FIRST_SUGGESTIONS);
    const rest = single.length - shown.length;
    const spots = blindSpots(review.remaining, source);
    suggestionStep.replaceChildren(
      step(2, ui.step2),
      h('p', {}, suggestions.length ? ui.step2Intro : ui.step2None),
      ...doubts().map((d) => h('p', { className: 'problem doubt' }, fill(ui.doubts[d.kind], { page: d.page + 1 }))),
      ...together.map(([reason, all]) => drawKind(reason, all)),
      ...(shown.length ? [h('ul', { className: 'suggestions' }, ...shown.map(({ s, i }) =>
        h('li', {},
          context(s.places[0]!, `suggestion-${i}`),
          h('p', { className: 'soft' }, ui.reasons[s.reason], s.places.length > 1 && `, ${fill(ui.times, { count: s.places.length })}`),
          h('div', { className: 'actions' },
            button(`suggestion-hide-${i}`, ui.hide, () => {
              review.hide(s.places[0]!.start, s.places[0]!.end, s.category);
              changed();
            }),
            button(`suggestion-stay-${i}`, ui.canStay, () => {
              review.leaveVisible(s.places, s.category);
              changed();
            })))))] : []),
      ...(rest > 0 ? [button('more', fill(ui.more, { count: rest }), () => {
        state.allSuggestions = true;
        drawSuggestions();
      }, { className: 'quiet' })] : []),
      ...unreadable().map((u) => h('p', { className: 'problem' }, fill(ui.unreadable, { label: `${ui.unreadableKinds[u.kind]} (${u.page === undefined ? u.part.split('/').at(-1) : fill(ui.page, { number: u.page + 1 })})` }))),
      h('p', {}, ui.blindTitle),
      h('ul', { className: 'blind' }, ...spots.map((s) => h('li', {}, ui.blind[s], s === 'pages' && button('to-pages', ui.viewPages, () => {
        setView('pages');
        pagesView!.element.scrollIntoView({ behavior: smooth });
      }, { className: 'quiet' })))),
    );
  }

  /** Hundreds of parcel numbers are one question, not hundreds. */
  function drawKind(reason: Reason, all: Suggestion[]): HTMLElement {
    const decide = (change: (s: Suggestion) => void) => () => {
      review.together(() => all.forEach(change));
      changed();
    };
    return h('div', { className: 'kind', id: `kind-${reason}` },
      h('b', {}, fill(ui.groupCount, { reason: ui.reasons[reason], count: all.length })),
      h('p', { className: 'soft' }, fill(ui.groupExamples, { examples: all.slice(0, 3).map((s) => s.text).join(', ') })),
      h('div', { className: 'actions' },
        // Names have other forms to look for, a number has not.
        button(`kind-hide-${reason}`, ui.hideGroup, decide((s) => (/\d/.test(s.text) ? review.hidePlaces(s.places, s.category) : void review.hide(s.places[0]!.start, s.places[0]!.end, s.category)))),
        button(`kind-stay-${reason}`, ui.stayGroup, decide((s) => review.leaveVisible(s.places, s.category))),
        button(`kind-open-${reason}`, ui.oneByOne, () => {
          state.openReasons.add(reason);
          drawSuggestions();
        }, { className: 'quiet' })));
  }

  // ---------------------------------------------------------------- pictures in a Word file

  const pictures = source.pictureList ?? [];
  const undecided = () => pictures.filter((p) => !state.pictures.has(p)).length;
  const kept = () => pictures.some((p) => state.pictures.get(p) !== 'remove');
  const pictureStep = h('section', { id: 'pictures' });
  const previews = pictures.map((picture, i) => {
    const name = fill(ui.pictures.picture, { number: i + 1 });
    const missing = () => h('p', { className: 'soft' }, ui.pictures.noPreview);
    if (!picture.data.type.startsWith('image/')) return missing();
    const url = URL.createObjectURL(picture.data);
    signal.addEventListener('abort', () => URL.revokeObjectURL(url));
    const image: HTMLImageElement = h('img', { src: url, alt: name, onerror: () => image.replaceWith((previews[i] = missing())) });
    return image as HTMLElement;
  });
  const decidePictures = (which: Picture[], what: 'remove' | 'keep') => () => {
    for (const p of which) state.pictures.set(p, what);
    changed();
  };
  function drawPictures() {
    pictureStep.hidden = !pictures.length;
    if (!pictures.length) return;
    const choice = (id: string, label: string, which: Picture[], what: 'remove' | 'keep') =>
      button(id, label, decidePictures(which, what), which.length === 1 ? { ariaPressed: String(state.pictures.get(which[0]!) === what) } : {});
    pictureStep.replaceChildren(
      h('h3', {}, ui.pictures.title),
      h('p', {}, ui.pictures.intro),
      ...(pictures.length > 1 ? [h('div', { className: 'actions' },
        choice('pictures-remove', ui.pictures.removeAll, pictures, 'remove'), choice('pictures-keep', ui.pictures.keepAll, pictures, 'keep'))] : []),
      h('ul', { className: 'pictures' }, ...pictures.map((p, i) => {
        const decision = state.pictures.get(p);
        return h('li', { className: decision ?? '' },
          h('div', { className: 'preview' }, previews[i]!),
          h('p', { className: 'soft' }, fill(ui.pictures.picture, { number: i + 1 }), decision && `. ${decision === 'remove' ? ui.pictures.removed : ui.pictures.kept}`),
          h('div', { className: 'actions' }, choice(`picture-remove-${i}`, ui.pictures.remove, [p], 'remove'), choice(`picture-keep-${i}`, ui.pictures.keep, [p], 'keep')));
      })),
    );
  }

  // The word field stays the same element, so that typing survives a redraw.
  const word: HTMLInputElement = h('input', { id: 'word', className: 'field', autocomplete: 'off', onkeydown: (e) => {
    // No short form here: a handler that returns false swallows the key.
    if (e.key === 'Enter') hideWord();
  } });
  const wordStatus = h('p', { className: 'soft', role: 'status' });
  const hideWord = () => {
    const value = word.value.trim();
    if (!value) return;
    const count = review.hideWord(value, guessCategory(value));
    wordStatus.textContent = count ? fill(ui.hideWordDone, { count }) : fill(ui.hideWordNone, { word: value });
    if (count) {
      word.value = '';
      changed();
    }
  };
  const wordStep = h('section', {},
    h('label', { htmlFor: 'word' }, h('b', {}, ui.hideWord)),
    h('div', { className: 'word' }, word, button('hide-word', ui.hide, hideWord)),
    wordStatus,
    h('p', { className: 'soft' }, ui.hideWordHint));

  const never: HTMLInputElement = h('input', { id: 'never', className: 'field', autocomplete: 'off', onkeydown: (e) => {
    if (e.key === 'Enter') neverHide();
  } });
  const neverStatus = h('p', { className: 'soft', role: 'status' });
  const neverList = h('ul', { className: 'never' });
  const neverHide = () => {
    const value = never.value.trim();
    if (!value) return;
    const count = review.neverHide(value);
    neverStatus.textContent = count ? '' : fill(ui.neverHideNone, { word: value });
    if (count) {
      never.value = '';
      changed();
    }
  };
  function drawNever() {
    neverList.replaceChildren(...review.never.map((entry, i) => h('li', {}, h('span', {}, entry), button(`never-undo-${i}`, ui.neverHideUndo, () => {
      review.hideAgain(entry);
      changed();
      never.focus();
    }, { className: 'quiet' }))));
  }
  const neverStep = h('section', {},
    h('label', { htmlFor: 'never' }, h('b', {}, ui.neverHide)),
    h('div', { className: 'word' }, never, button('never-hide', ui.neverHideAdd, neverHide)),
    neverStatus,
    neverList,
    h('p', { className: 'soft' }, ui.neverHideHint));

  const groupsBox = h('div', { className: 'groups' });
  const overview: HTMLDetailsElement = h('details', { id: 'overview', open: state.overviewOpen, ontoggle: () => (state.overviewOpen = overview.open) }, h('summary', {}, ui.whatIsHidden), groupsBox);
  function drawOverview() {
    drawNever();
    const byCategory = Map.groupBy(review.subjects(), (s) => s.subject.category);
    const groups = Object.keys(ui.groups) as Group[];
    groupsBox.replaceChildren(...groups.flatMap((group) => {
      const present = ALL_CATEGORIES.filter((c) => CATEGORIES[c].group === group && byCategory.has(c));
      if (!present.length) return [];
      return [h('div', {}, h('h3', {}, ui.groups[group]), ...present.map((category) => drawCategory(category, byCategory.get(category)!)))];
    }));
  }
  function drawCategory(category: Category, subjects: ReturnType<typeof review.subjects>) {
    const places = subjects.flatMap((s) => s.places);
    const hidden = places.filter((p) => p.hidden).length;
    const id = `category-${category}`;
    const box: HTMLInputElement = h('input', { id, type: 'checkbox', checked: hidden > 0, indeterminate: hidden > 0 && hidden < places.length, onchange: () => {
      review.setCategory(category, box.checked);
      changed();
    } });
    const open = state.openCategories.has(category);
    return h('div', { className: 'category' },
      box,
      h('label', { htmlFor: id }, key.categories[category]),
      button(`${id}-open`, `${hidden}/${places.length}`, () => {
        if (!state.openCategories.delete(category)) state.openCategories.add(category);
        redraw();
      }, { className: 'quiet', ariaExpanded: String(open), ariaLabel: `${key.categories[category]}: ${hidden}/${places.length}` }),
      open && h('ul', { className: 'values' }, ...subjects.map(({ subject, places: own }) => {
        const on = own.some((p) => p.hidden);
        return h('li', {}, h('span', { className: on ? '' : 'off' }, subject.value),
          button(`subject-${subject.id}`, on ? ui.leave : ui.hide, () => {
            review.setSubject(subject.id, !on);
            changed();
          }, { className: 'quiet' }));
      })));
  }

  // ---------------------------------------------------------------- names of the files

  /** A file name is read by everybody, so it must not say what the document hides. */
  function hiddenInLabel(): boolean {
    const words = new Set(state.label.toLowerCase().match(/[\p{L}\d]{3,}/gu));
    if (!words.size) return false;
    const { entries } = review.outcome();
    return findLeaks(state.label, entries).length > 0 ||
      entries.some((e) => [e.value, ...e.forms].some((v) => v.toLowerCase().match(/[\p{L}\d]{3,}/gu)?.some((w) => words.has(w))));
  }
  const usedLabel = () => (hiddenInLabel() ? '' : state.label);
  const labelNote = h('p', { className: 'soft', id: 'label-note', role: 'status' });
  const labelField: HTMLInputElement = h('input', { id: 'label', className: 'field', autocomplete: 'off', maxLength: 40, value: state.label, oninput: () => {
    state.label = labelField.value;
    drawLabel();
  } });
  const labelStep = h('section', {}, h('label', { htmlFor: 'label' }, h('b', {}, ui.label)), labelField, labelNote);
  const EXTENSION = { docx: 'docx', pdf: 'pdf', markdown: 'md', text: 'txt' };
  function drawLabel() {
    const hidden = hiddenInLabel();
    labelNote.className = hidden ? 'problem' : 'soft';
    labelNote.textContent = hidden && cleanLabel(state.label) ? ui.labelHidden
      : fill(ui.labelHint, { code: state.code, name: documentFileName(state.code, state.label, EXTENSION[source.kind]) });
  }

  const downloadStep = h('section', { id: 'download' });
  let writing = false;
  let checking = '';
  async function save(format: 'own' | 'markdown') {
    const outcome = review.outcome();
    writing = true;
    checking = '';
    state.problem = null;
    redraw();
    try {
      const file = format === 'own' ? await source.write(outcome, { includeUnreadable: state.includeUnreadable, removePictures: pictures.filter((p) => state.pictures.get(p) === 'remove').flatMap((p) => p.files), onCheck: (done, total) => {
        checking = fill(ui.checkingPictures, { done, total });
        const line = document.getElementById('writing');
        if (line) line.textContent = checking;
      } }) : await source.writeMarkdown(outcome);
      download({ ...file, name: documentFileName(state.code, usedLabel(), file.name.split('.').at(-1)!) });
      state.savedFormat = format;
      state.documentSaved = true;
      if (state.outdated) state.keySaved = false;
      state.outdated = false;
    } catch (error) {
      state.problem = error instanceof LeakError ? { places: error.places } : { reason: error };
    }
    writing = false;
    redraw();
    if (state.documentSaved && !state.problem) document.getElementById('download-key')?.scrollIntoView({ block: 'center', behavior: smooth });
  }
  function saveKey() {
    const created = new Date();
    const { entries, session } = review.outcome();
    state.saved = { entries, session };
    const content = writeKey(entries, { created, code: state.code, documents: 1, siteUrl: __SITE_URL__, texts: key });
    download({ name: keyFileName(state.code, usedLabel()), data: textBlob(content, 'text/markdown') });
    state.keySaved = true;
    redraw();
  }

  function drawDownload() {
    const uncertain = uncertainGroups().length;
    const blocked = !state.confirmed || writing;
    const confirm: HTMLInputElement = h('input', { id: 'confirm', type: 'checkbox', checked: state.confirmed, onchange: () => {
      state.confirmed = confirm.checked;
      redraw();
    } });
    const include: HTMLInputElement = h('input', { id: 'include-unreadable', type: 'checkbox', checked: state.includeUnreadable, onchange: () => {
      state.includeUnreadable = include.checked;
      redraw();
    } });
    const own = { docx: ui.downloadDocx, pdf: ui.downloadPdf, markdown: ui.downloadMd, text: ui.downloadTxt }[source.kind];
    const unread = unreadable().length > 0;
    const needsDecision = (unread && !state.includeUnreadable) || undecided() > 0;
    const unseenPictures = state.savedFormat === 'own' && (source.pictureList ? kept() && pictures.length > 0 : source.pictures > (source.scanned?.length ?? 0));
    downloadStep.classList.toggle('stuck', !state.documentSaved);
    downloadStep.replaceChildren(
      step(3, ui.step3),
      ...(uncertain + suggestions.length ? [h('p', { id: 'open-items' }, [uncertain && fill(ui.openUncertain, { count: uncertain }), suggestions.length && fill(ui.openSuggestions, { count: suggestions.length })].filter(Boolean).join(' '))] : []),
      ...(undecided() ? [h('p', { id: 'open-pictures' }, button('to-pictures', fill(ui.openPictures, { count: undecided() }), () => pictureStep.scrollIntoView({ behavior: smooth }), { className: 'quiet' }))] : []),
      h('label', { className: 'check' }, confirm, ui.confirm),
      ...(unread ? [h('label', { className: 'check' }, include, source.kind === 'pdf' ? ui.includePages : ui.includeUnreadable)] : []),
      h('div', { className: 'actions' },
        button('download-document', own, () => void save('own'), { className: 'primary', disabled: blocked || needsDecision }),
        source.kind !== 'markdown' && button('download-markdown', ui.downloadMd, () => void save('markdown'), { disabled: blocked })),
      ...(writing ? [h('p', { id: 'writing', role: 'status' }, checking || ui.writing)] : []),
      ...drawProblem(),
      ...(state.outdated ? [h('p', { className: 'problem' }, ui.keyOutdated)] : []),
      ...(state.documentSaved && !state.outdated && !state.problem ? [h('p', { className: 'done', role: 'status' }, unread ? ui.savedPartly : unseenPictures ? ui.savedPictures : ui.saved), drawAfter()] : []),
    );
  }
  function drawProblem(): HTMLElement[] {
    if (!state.problem) return [];
    if ('reason' in state.problem) return [h('p', { className: 'problem', role: 'alert' }, failure(ui, state.problem.reason))];
    return [h('div', { className: 'problem', id: 'leaks', role: 'alert' }, h('p', {}, ui.leaks), h('ul', {}, ...state.problem.places.map((p) => h('li', {}, `${p.text} (${p.where.replace(/^(?:page )?(\d+)$/, (_, number: string) => fill(ui.page, { number }))})`))), Boolean(source.scanned?.length) && h('p', {}, ui.leaksOnPicture))];
  }
  function drawAfter(): HTMLElement {
    const copied = h('span', { role: 'status', className: 'done' });
    return h('div', { className: 'after' },
      h('h3', {}, ui.keyTitle),
      h('p', {}, ui.keyAdvice),
      h('div', { className: 'actions' }, button('download-key', ui.downloadKey, saveKey, { className: 'primary' }), state.keySaved && h('span', { className: 'done' }, ui.keySaved)),
      h('h3', {}, ui.promptTitle),
      h('blockquote', { id: 'prompt' }, ui.prompt),
      h('div', { className: 'actions' }, button('copy-prompt', ui.copy, () => void navigator.clipboard.writeText(ui.prompt).then(() => (copied.textContent = ui.copied))), copied),
      h('p', { className: 'soft' }, ui.lastTest),
      ...(state.keySaved && state.saved ? [
        h('h3', {}, ui.gotAnswer),
        h('p', {}, ui.gotAnswerHint),
        h('div', { className: 'actions' }, button('to-restore', ui.toRestore, () => {
          state.listeners.abort();
          onAnswer(state.saved!);
        })),
      ] : []));
  }

  // ---------------------------------------------------------------- toolbar and frame

  const count = h('span', { className: 'count', id: 'counts' });
  const undo = button('undo', ui.undo, () => {
    review.undo();
    closeBubble();
    changed();
  });
  const pagesView = source.pages && pageView(source.pages, review, ui, signal, (cut) => {
    review.setCut(cut);
    changed();
  }, (word) => {
    const place = review.places.find((p) => overlaps(p, word));
    if (place) review.setPlace(place.id, !place.hidden);
    else review.hide(word.start, word.end, guessCategory(review.text.slice(word.start, word.end)));
    changed();
  });
  function setView(view: OpenDocument['view']) {
    state.view = view;
    closeBubble();
    redraw();
  }
  const labels = { names: ui.viewNames, tags: ui.viewTags, ...(pagesView && { pages: ui.viewPages }) };
  const views = h('div', { className: 'views', role: 'group', ariaLabel: ui.view }, ...(Object.keys(labels) as OpenDocument['view'][]).map((view) =>
    button(`view-${view}`, labels[view]!, () => setView(view))));
  const sure: HTMLDialogElement = h('dialog', {});
  function askStartOver() {
    const leave = () => {
      state.listeners.abort();
      close();
    };
    // Whoever has the document but not the key has lost the names for good.
    const keyMissing = state.documentSaved && !state.keySaved;
    sure.replaceChildren(
      h('p', {}, keyMissing ? ui.startOverKey : ui.startOverSure),
      h('div', { className: 'actions' },
        ...(keyMissing ? [button('start-over-key', ui.downloadKey, () => {
          saveKey();
          askStartOver();
        }, { className: 'primary' })] : []),
        button('start-over-yes', keyMissing ? ui.startOverWithoutKey : ui.startOver, leave, { className: keyMissing ? '' : 'primary' }),
        button('start-over-no', ui.cancel, () => sure.close())));
    if (!sure.open) sure.showModal();
  }

  /** After any decision. The confirmation counts only for what the user has seen. */
  function changed() {
    state.confirmed = false;
    state.problem = null;
    if (state.documentSaved) state.outdated = true;
    redraw();
  }
  function redraw() {
    const focused = document.activeElement?.id;
    suggestions = suggest(review, { scanned: Boolean(source.scanned?.length), language: analysis.language });
    paper.hidden = state.view === 'pages';
    if (pagesView) pagesView.element.hidden = !paper.hidden;
    drawDocument();
    pagesView?.draw();
    drawUncertain();
    drawPictures();
    drawSuggestions();
    drawOverview();
    drawVisible();
    drawLabel();
    drawDownload();
    count.textContent = fill(ui.hiddenCount, { count: review.places.filter((p) => p.hidden).length });
    undo.disabled = !review.canUndo;
    for (const b of views.children) b.ariaPressed = String(b.id === `view-${state.view}`);
    if (focused && document.activeElement?.id !== focused) document.getElementById(focused)?.focus({ preventScroll: true });
  }

  const visibleNote = h('p', { className: 'soft', id: 'stays-visible' });
  function drawVisible() {
    const categories = [...new Set(review.places.filter((p) => !p.hidden).map((p) => review.subject(p.entity).category))].filter((c) => !CATEGORIES[c].on);
    visibleNote.hidden = !categories.length;
    visibleNote.replaceChildren(fill(ui.staysVisible, { categories: categories.map((c) => key.categories[c]).join(', ') }), ' ', button('change-visible', ui.change, () => {
      state.overviewOpen = overview.open = true;
      overview.scrollIntoView({ behavior: smooth });
    }, { className: 'quiet' }));
  }

  const language: HTMLSelectElement = h('select', { id: 'document-language', onchange: () => {
    const wanted = language.value as Analysis['language'];
    const search = () => void state.setLanguage(wanted).then(() => {
      // The user may have left the document meanwhile.
      if (!signal.aborted) onLanguage();
    });
    if (!review.canUndo) return search();
    sure.replaceChildren(
      h('p', {}, ui.languageSure),
      h('div', { className: 'actions' },
        button('language-yes', ui.languageAgain, search, { className: 'primary' }),
        button('language-no', ui.cancel, () => sure.close())));
    sure.showModal();
  } }, ...[...LANGUAGES, 'other' as const].map((l) => h('option', { value: l, selected: l === analysis.language }, l === 'other' ? ui.languageOther : LANGUAGE_NAMES[l])));
  // Also when it is closed with Escape: the menu shows what was really used.
  sure.addEventListener('close', () => (language.value = analysis.language));

  const tags = [...new Set(analysis.tagLike.map((t) => review.text.slice(t.start, t.end)))];
  const notes = [
    source.scanned?.length && h('p', { className: 'problem', id: 'scanned' }, fill(ui.scanned, { pages: pageList(source.scanned) })),
    source.deletions > 0 && h('p', { className: 'problem' }, fill(ui.deletions, { count: source.deletions })),
    source.dropped.length > 0 && h('p', { className: 'problem', id: 'dropped' }, fill(ui.dropped, { parts: source.dropped.map((d) => ui.droppedKinds[d]).join(', ') }), source.dropped.includes('form-fields') && ` ${ui.keepForm}`),
    tags.length > 0 && h('p', { className: 'problem', id: 'tag-like' }, `${fill(tags.length > 2 ? ui.tagLikeMany : ui.tagLike, { tags: tags.slice(0, 3).join(', ') })} `, tags.length > 2 && h('a', { href: 'restore/' }, ui.toRestore)),
    analysis.language === 'other' && review.text.length > 200 && h('p', { className: 'problem', id: 'other-language' }, ui.otherLanguage),
  ].filter((n): n is HTMLParagraphElement => n instanceof HTMLElement);

  redraw();
  return h('div', { className: 'review', id: 'output' },
    h('div', { className: 'toolbar' }, views, count, h('a', { className: 'to-panel', href: '#panel' }, ui.toChecks), undo, button('start-over', ui.startOver, askStartOver)),
    ...notes,
    h('p', { className: 'soft' }, h('label', { className: 'document-language' }, ui.documentLanguage, ' ', language)),
    visibleNote,
    h('div', { className: 'document' }, paper, pagesView?.element),
    h('aside', { className: 'panel', id: 'panel' }, uncertainStep, pictureStep, suggestionStep, wordStep, neverStep, overview, labelStep, downloadStep),
    sure);
}
