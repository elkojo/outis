import type { Area, Cut, Review } from '../core/review';
import type { Box, DrawnPage, Pages } from '../formats/source';
import type { Texts } from '../i18n';
import { button, failure, fill, h } from './dom';

/** Smaller than this share of the page is a slip of the hand, not an area. */
const SMALLEST = 0.006;
const STEP = 0.01;

interface Sheet {
  section: HTMLElement;
  sheet: HTMLElement;
  canvas: HTMLCanvasElement;
  marks: HTMLElement;
  addArea: HTMLButtonElement;
  outButton: HTMLButtonElement;
  drawn: DrawnPage | null;
  wanted: boolean;
}

/** The pages as pictures. Here the user takes out what no text search can find: signatures, stamps, faces, whole pages. */
export function pageView(pages: Pages, review: Review, ui: Texts['ui'], signal: AbortSignal, onCut: (cut: Cut) => void, onWord: (word: { start: number; end: number }) => void) {
  const last = pages.shapes.length - 1;
  const sheets = pages.shapes.map((shape, page): Sheet => {
    const canvas = h('canvas', { ariaLabel: fill(ui.page, { number: page + 1 }), role: 'img' });
    const marks = h('div', { className: 'marks' });
    const sheet = h('div', { className: 'sheet' }, canvas, marks);
    sheet.style.aspectRatio = String(shape);
    sheet.addEventListener('pointerdown', (event) => startArea(page, event));
    sheet.addEventListener('click', (event) => clickWord(page, event));
    const addArea = button(`add-area-${page}`, ui.blackOut, () => {
      // In the middle of what the user sees of the page, not of the page.
      const seen = sheets[page]!.sheet.getBoundingClientRect();
      const middle = (Math.max(seen.top, 0) + Math.min(seen.bottom, innerHeight)) / 2;
      const top = Math.max(0, Math.min(0.95, (middle - seen.top) / seen.height - 0.025));
      const rect = sheets[page]!.drawn!.toRect({ left: 0.35, top, width: 0.3, height: 0.05 });
      const at = review.cut.areas.length;
      setAreas([...review.cut.areas, { page, rect }]);
      document.getElementById(`area-${at}`)?.focus();
    }, { disabled: true });
    const outButton = button(`page-out-${page}`, '', () => {
      const out = new Set(review.cut.pages);
      if (!out.delete(page)) out.add(page);
      onCut(pages.cut([...out].sort((a, b) => a - b), review.cut.areas));
    });
    const section = h('section', { className: 'page' }, h('div', { className: 'page-head' }, h('h2', {}, fill(ui.page, { number: page + 1 })), addArea, outButton), sheet);
    return { section, sheet, canvas, marks, addArea, outButton, drawn: null, wanted: false };
  });
  const element = h('div', { className: 'pages', id: 'pages' }, h('p', { className: 'soft' }, ui.pagesHint), ...sheets.map((s) => s.section));

  let current: { page: number; start: number; end: number; reached: boolean } | null = null;
  const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  /** Brings a place into view and marks it. If its page has not been drawn yet, it first has to come near the screen. */
  function show(page: number, range: { start: number; end: number } | null) {
    current = range && { page, start: range.start, end: range.end, reached: false };
    if (range && !sheets[page]!.drawn) sheets[page]!.section.scrollIntoView();
    sheets.forEach((_, i) => drawMarks(i));
  }

  // Only pages near the screen are kept as pictures. A long document would fill the memory otherwise.
  let queue = Promise.resolve();
  const near = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const page = sheets.findIndex((s) => s.sheet === target);
      const s = sheets[page]!;
      s.wanted = isIntersecting;
      if (isIntersecting && !s.drawn) queue = queue.then(() => picture(page));
      else if (!isIntersecting && s.drawn) {
        s.drawn = null;
        s.canvas.width = s.canvas.height = 0;
        drawMarks(page);
      }
    }
  }, { rootMargin: '900px' });
  for (const s of sheets) near.observe(s.sheet);
  signal.addEventListener('abort', () => near.disconnect());

  async function picture(page: number) {
    const s = sheets[page]!;
    if (!s.wanted || s.drawn || signal.aborted) return;
    try {
      s.drawn = await pages.draw(page, s.canvas, Math.round(s.sheet.clientWidth * Math.min(devicePixelRatio, 2)));
    } catch (error) {
      s.marks.replaceChildren(h('p', { className: 'problem' }, failure(ui, error)));
      return;
    }
    drawMarks(page);
  }

  const setAreas = (areas: readonly Area[]) => onCut(pages.cut(review.cut.pages, areas));
  const put = (target: HTMLElement, { left, top, width, height }: Box) =>
    Object.assign(target.style, { left: `${100 * left}%`, top: `${100 * top}%`, width: `${100 * width}%`, height: `${100 * height}%` });

  function drawMarks(page: number) {
    const { drawn, marks, addArea } = sheets[page]!;
    const out = review.cut.pages.includes(page);
    addArea.disabled = !drawn || out;
    if (!drawn || out) return marks.replaceChildren(...(out ? [h('p', { className: 'problem' }, ui.pageOut)] : []));
    const boxed = (className: string, box: Box) => {
      const mark = h('div', { className });
      put(mark, box);
      return mark;
    };
    const here = current?.page === page ? drawn.boxesOf(current).map((box) => boxed('here', box)) : [];
    marks.replaceChildren(
      ...drawn.read.map((box) => boxed('read', box)),
      ...review.places.filter((p) => p.hidden).flatMap((place) => drawn.boxesOf(place).map((box) => boxed(`cover${place.uncertain ? ' uncertain' : ''}`, box))),
      // A word an area only touches goes away as a whole, so it is shown.
      ...review.cut.gone.flatMap((range) => drawn.boxesOf(range).map((box) => boxed('lost', box))),
      ...here,
      ...review.cut.areas.flatMap((area, i) => (area.page === page ? [drawArea(area, i, drawn)] : [])),
    );
    if (current?.page !== page || current.reached || !here[0]) return;
    current.reached = true;
    here[0].scrollIntoView({ block: 'center', behavior: smooth });
  }

  function drawArea(area: Area, index: number, drawn: DrawnPage): HTMLElement {
    let box = drawn.toBox(area.rect);
    let moved = false;
    const remove = () => setAreas(review.cut.areas.filter((_, i) => i !== index));
    const save = () => {
      if (!moved) return;
      moved = false;
      setAreas(review.cut.areas.map((a, i) => (i === index ? { ...a, rect: drawn.toRect(box) } : a)));
    };
    const change = (start: Box, x: number, y: number, size: boolean) => {
      const within = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
      box = size
        ? { ...start, width: within(start.width + x, 2 * SMALLEST, 1 - start.left), height: within(start.height + y, 2 * SMALLEST, 1 - start.top) }
        : { ...start, left: within(start.left + x, 0, 1 - start.width), top: within(start.top + y, 0, 1 - start.height) };
      moved = true;
      put(element, box);
    };
    const element = h('div', { id: `area-${index}`, className: 'area', tabIndex: 0, role: 'group', ariaLabel: ui.area, title: ui.area },
      button(`area-remove-${index}`, ui.remove, remove), h('span', { className: 'corner' }));
    put(element, box);
    element.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      if ((event.target as Element).closest('button') || event.button !== 0) return;
      const size = (event.target as Element).className === 'corner';
      const start = box;
      drag(event, element, (x, y) => change(start, x, y, size), save);
    });
    element.addEventListener('keydown', (event) => {
      if (event.target !== element) return;
      const [x, y] = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[event.key] ?? [0, 0];
      if (event.key === 'Delete' || event.key === 'Backspace') remove();
      else if (x || y) change(box, x!, y!, event.shiftKey);
      else return;
      event.preventDefault();
    });
    // One step back takes back the whole movement, not each repeat of the key.
    element.addEventListener('keyup', save);
    return element;
  }

  /** Reports how far the pointer has moved, in shares of the page. */
  function drag(event: PointerEvent, target: HTMLElement, onMove: (x: number, y: number) => void, onEnd: () => void) {
    const paper = target.closest('.sheet')!.getBoundingClientRect();
    const stop = new AbortController();
    target.setPointerCapture(event.pointerId);
    target.addEventListener('pointermove', (e) => onMove((e.clientX - event.clientX) / paper.width, (e.clientY - event.clientY) / paper.height), { signal: stop.signal });
    for (const end of ['pointerup', 'pointercancel']) target.addEventListener(end, () => {
      stop.abort();
      onEnd();
    }, { signal: stop.signal });
  }

  let drew = false;
  function clickWord(page: number, event: MouseEvent) {
    const { sheet, drawn } = sheets[page]!;
    // The click that ends a rectangle is not meant for the word below it.
    if (!drawn || drew || review.cut.pages.includes(page) || (event.target as Element).closest('.area')) return;
    const paper = sheet.getBoundingClientRect();
    const word = drawn.wordAt((event.clientX - paper.left) / paper.width, (event.clientY - paper.top) / paper.height);
    if (word) onWord(word);
  }

  /** Drawing with the mouse or a pen. A finger scrolls the page, so there the button adds an area to move. */
  function startArea(page: number, event: PointerEvent) {
    const { sheet, drawn, marks } = sheets[page]!;
    drew = false;
    if (!drawn || event.pointerType === 'touch' || event.button !== 0 || review.cut.pages.includes(page)) return;
    event.preventDefault();
    const paper = sheet.getBoundingClientRect();
    const [x0, y0] = [(event.clientX - paper.left) / paper.width, (event.clientY - paper.top) / paper.height];
    let box: Box = { left: x0, top: y0, width: 0, height: 0 };
    const draft = h('div', { className: 'area draft' });
    marks.append(draft);
    drag(event, sheet, (x, y) => {
      const [x1, y1] = [x0 + x, y0 + y].map((v) => Math.max(0, Math.min(1, v))) as [number, number];
      box = { left: Math.min(x0, x1), top: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
      put(draft, box);
    }, () => {
      draft.remove();
      drew = box.width > SMALLEST && box.height > SMALLEST;
      if (drew) setAreas([...review.cut.areas, { page, rect: drawn.toRect(box) }]);
    });
  }

  function draw() {
    const { pages: out } = review.cut;
    sheets.forEach((s, page) => {
      const isOut = out.includes(page);
      s.section.classList.toggle('out', isOut);
      s.outButton.textContent = isOut ? ui.pageBack : ui.leavePageOut;
      // Something has to remain.
      s.outButton.disabled = !isOut && out.length === last;
      drawMarks(page);
    });
  }
  return { element, draw, show };
}
