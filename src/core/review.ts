import { CATEGORIES, type Category } from './categories';
import { excuseVisible, findLeaks, render, type Leak } from './document';
import { normalise } from './normalise';
import type { Session } from './restore';
import { createNumbers, formatTag } from './tags';
import type { Entity, KeyEntry, Occurrence } from './types';

export interface Place {
  id: number;
  start: number;
  end: number;
  entity: number;
  hidden: boolean;
  /** Wants a look from the user. Any decision about the place clears it. */
  uncertain: boolean;
}

export interface Subject {
  id: number;
  /** Stays the same during the whole review, so tags do not jump around. */
  number: number;
  category: Category;
  value: string;
}

/** A rectangle on a page, in points from the bottom left corner. */
export interface Area {
  page: number;
  rect: { x0: number; y0: number; x1: number; y1: number };
}

/** What the user takes out of a file with pages: whole pages, and areas such as a signature. */
export interface Cut {
  pages: readonly number[];
  areas: readonly Area[];
  /** The text that goes with them, sorted. */
  gone: readonly { start: number; end: number }[];
}

/** A word the user wants to stay visible, and the places that were hidden because of it before. */
interface Never {
  word: string;
  places: readonly number[];
}

interface State {
  never: readonly Never[];
  cut: Cut;
  places: readonly Place[];
  subjects: ReadonlyMap<number, Subject>;
}

export interface Outcome {
  session: Session;
  entries: KeyEntry[];
  cut: Cut;
  /** Hidden places in order, as offsets and tags for a file writer. */
  replacements: { start: number; end: number; replacement: string }[];
  leaks: Leak[];
  /** Texts the user left visible on purpose. */
  visible: string[];
}

/** Finds the base form and all places of a value. Comes from the detection, so that this file needs no language rules. */
export type FindEverywhere = (text: string, value: string, category: Category) => { value: string; places: { start: number; end: number }[] };

/** What follows the name of a company: ", s.r.o.", " GmbH & Co. KG", " Ltd". Any other word makes it another company: "Alfa Brno s.r.o.". */
const LEGAL_FORM = /^,? ?(?:s\. ?r\. ?o\.|spol\. s ?r\. ?o\.|a\. ?s\.|k\. ?s\.|v\. ?o\. ?s\.|z\. ?s\.|o\. ?z\.|n\. ?o\.|j\. ?s\. ?a\.|(?:ltd|inc|corp|co)\.?|limited|llc|llp|plc|gmbh(?: & co\.? kg)?|ag|kg|ohg|og|ug|gbr|se|e\. ?[vku]\.|s\. ?[al]\.(?: ?u\.)?|s\. ?r\. ?l\.|s\. ?a\. de c\. ?v\.|sl|slu|sa|sau|sas|srl|spa|ltda\.?)$/u;

/** What is hidden in one document, and every decision the user makes about it. */
export class Review {
  private state: State;
  private readonly history: State[] = [];
  private readonly nextNumber: () => number;
  private nextId = 0;

  constructor(
    readonly text: string,
    detection: { entities: Entity[]; occurrences: Occurrence[] },
    private readonly findEverywhere: FindEverywhere,
    categories: ReadonlySet<Category> = new Set((Object.keys(CATEGORIES) as Category[]).filter((c) => CATEGORIES[c].on)),
  ) {
    this.nextNumber = createNumbers([text]);
    const subjects = new Map(detection.entities.map((e, id) => [id, { id, number: this.nextNumber(), category: e.category, value: e.value }]));
    this.nextId = detection.entities.length;
    this.state = {
      never: [],
      cut: { pages: [], areas: [], gone: [] },
      subjects,
      places: detection.occurrences.map((o) => {
        const hidden = categories.has(detection.entities[o.entity]!.category);
        return { id: this.nextId++, start: o.start, end: o.end, entity: o.entity, hidden, uncertain: o.uncertain && hidden };
      }),
    };
  }

  /** Places that are still in the document, in order. */
  get places(): readonly Place[] {
    const { places, cut } = this.state;
    return cut.gone.length ? places.filter((p) => !this.isGone(p)) : places;
  }
  subject(id: number): Subject {
    return this.state.subjects.get(id)!;
  }
  textOf(place: { start: number; end: number }): string {
    return this.text.slice(place.start, place.end);
  }
  tagOf(place: Place): string {
    const { category, number } = this.subject(place.entity);
    return formatTag(category, number);
  }
  /** Subjects that occur in the document, each with its places. */
  subjects(): { subject: Subject; places: Place[] }[] {
    const groups = new Map<number, Place[]>();
    for (const place of this.places) groups.get(place.entity)?.push(place) ?? groups.set(place.entity, [place]);
    return [...groups].map(([id, places]) => ({ subject: this.subject(id), places }));
  }

  get cut(): Cut {
    return this.state.cut;
  }
  setCut(cut: Cut): void {
    this.history.push(this.state);
    this.state = { ...this.state, cut };
  }
  /** The text without what is taken out. Blanks stand in for it, so that every position stays valid. */
  get remaining(): string {
    let text = this.text;
    for (const { start, end } of this.cut.gone) text = text.slice(0, start) + this.text.slice(start, end).replace(/[^\n]/g, ' ') + text.slice(end);
    return text;
  }
  private isGone(place: { start: number; end: number }): boolean {
    return this.cut.gone.some((g) => g.start <= place.start && g.end >= place.end);
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }
  undo(): void {
    this.state = this.history.pop() ?? this.state;
  }
  private change(places: readonly Place[], subjects = this.state.subjects): void {
    this.history.push(this.state);
    this.state = { ...this.state, places: [...places].sort((a, b) => a.start - b.start), subjects };
  }
  private update(test: (place: Place) => boolean, change: Partial<Place>): void {
    this.change(this.state.places.map((p) => (test(p) ? { ...p, ...change } : p)));
  }

  /** Hides or shows one place, all places of a value, or a category. */
  setPlace(id: number, hidden: boolean): void {
    this.setPlaces([id], hidden);
  }
  setPlaces(ids: readonly number[], hidden: boolean): void {
    this.update((p) => ids.includes(p.id), { hidden, uncertain: false });
  }
  setSubject(id: number, hidden: boolean): void {
    this.update((p) => p.entity === id, { hidden, uncertain: false });
  }
  setCategory(category: Category, hidden: boolean): void {
    this.update((p) => this.subject(p.entity).category === category, hidden ? { hidden } : { hidden, uncertain: false });
  }

  /** Hides a selection and every other copy of it. Returns how many places were newly hidden. */
  hide(start: number, end: number, category: Category): number {
    const raw = this.text.slice(start, end);
    start += raw.length - raw.trimStart().length;
    end -= raw.length - raw.trimEnd().length;
    if (start >= end) return 0;
    return this.hideAll(this.text.slice(start, end), category, { start, end });
  }
  /** Hides a word typed by the user wherever it occurs, in all its forms. */
  hideWord(word: string, category: Category): number {
    return word.trim() ? this.hideAll(word.trim(), category) : 0;
  }

  /** Words that stay visible in this document. Not stored anywhere else. */
  get never(): readonly string[] {
    return this.state.never.map((n) => n.word);
  }
  /**
   * Leaves a word visible wherever it is hidden. The full name of a person or company stands for all its forms, a part of
   * a longer value only for itself. Returns how many places were uncovered.
   */
  neverHide(word: string): number {
    const plain = (value: string) => normalise(value).text.replace(/\s+/g, ' ').trim().toLowerCase();
    const wanted = plain(word);
    if (!wanted) return 0;
    const names = ({ category, value }: Subject) => plain(value) === wanted || (category === 'COMPANY' && plain(value).startsWith(wanted) && LEGAL_FORM.test(plain(value).slice(wanted.length)));
    const places = this.places.filter((p) => p.hidden && (names(this.subject(p.entity)) || plain(this.textOf(p)) === wanted)).map((p) => p.id);
    if (!places.length) return 0;
    this.together(() => {
      this.setPlaces(places, false);
      this.state = { ...this.state, never: [...this.state.never.filter((n) => plain(n.word) !== wanted), { word: word.trim(), places }] };
    });
    return places.length;
  }
  /** Takes the word off the list and hides its places again. */
  hideAgain(word: string): void {
    const entry = this.state.never.find((n) => n.word === word);
    if (!entry) return;
    this.together(() => {
      this.setPlaces(entry.places, true);
      this.state = { ...this.state, never: this.state.never.filter((n) => n !== entry) };
    });
  }

  /** Remembers places the user looked at and wants to keep, so that nothing asks about them again. */
  leaveVisible(places: { start: number; end: number }[], category: Category): void {
    this.decide(places, category, false);
  }
  /** Hides exactly these places. For numbers and codes, which have no other forms to look for. */
  hidePlaces(places: { start: number; end: number }[], category: Category): void {
    this.decide(places, category, true);
  }
  /** Many changes, one decision: one step back undoes all of it. */
  together(changes: () => void): void {
    const before = this.state;
    const steps = this.history.length;
    changes();
    if (this.history.length === steps) return;
    this.history.length = steps;
    this.history.push(before);
  }
  private decide(places: { start: number; end: number }[], category: Category, hidden: boolean): void {
    const [first] = places;
    if (!first) return;
    const value = this.flat(first);
    const subject = this.sameSubject(value, value, category) ?? { id: this.nextId++, number: this.nextNumber(), category, value };
    const added = places.map(({ start, end }) => ({ id: this.nextId++, start, end, entity: subject.id, hidden, uncertain: false }));
    // A smaller place inside, already visible, becomes part of the larger one.
    const kept = this.state.places.filter((p) => p.hidden || !places.some((q) => p.start < q.end && p.end > q.start));
    this.change([...kept, ...added], new Map(this.state.subjects).set(subject.id, subject));
  }

  private hideAll(value: string, category: Category, selection?: { start: number; end: number }): number {
    const found = this.findEverywhere(this.text, value, category);
    const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && a.end > b.start;
    // The selection wins over what it touches. A copy elsewhere never cuts into something already hidden.
    const touched = selection ? this.state.places.filter((p) => overlaps(p, selection)) : [];
    if (selection) {
      selection.start = Math.min(selection.start, ...touched.map((p) => p.start));
      selection.end = Math.max(selection.end, ...touched.map((p) => p.end));
    }
    const wanted = [...(selection ? [selection] : []), ...found.places.filter((p) => !selection || !overlaps(p, selection))];
    if (!wanted.length) return 0;
    let kept = this.state.places.filter((p) => !touched.includes(p));
    const subject = this.sameSubject(found.value, value, category) ?? { id: this.nextId++, number: this.nextNumber(), category, value: found.value };
    // The same words under another label, all of them found again now: they join, so that one thing has one tag.
    const same = (p: Place) => wanted.some((w) => w.start === p.start && w.end === p.end);
    const joining = new Set(kept.filter((p) => p.entity !== subject.id && same(p)).map((p) => p.entity));
    for (const p of kept) if (!same(p)) joining.delete(p.entity);
    kept = kept.map((p) => (p.hidden && joining.has(p.entity) ? { ...p, entity: subject.id, uncertain: false } : p));

    const added: Place[] = [];
    for (const { start, end } of wanted) {
      const there = kept.filter((p) => overlaps(p, { start, end }));
      if (there.some((p) => p.hidden)) continue;
      kept = kept.filter((p) => !there.includes(p));
      added.push({ id: this.nextId++, start, end, entity: subject.id, hidden: true, uncertain: false });
    }
    if (added.length || joining.size) this.change([...kept, ...added], new Map(this.state.subjects).set(subject.id, subject));
    return added.length;
  }

  private sameSubject(base: string, form: string, category: Category): Subject | undefined {
    const fits = this.subjects().filter(({ subject, places }) => subject.category === category && (subject.value === base || places.some((p) => this.flat(p) === form)));
    return fits.length === 1 ? fits[0]!.subject : undefined;
  }

  /** Both are the same person or thing: the places of `other` get the tag of `id`. */
  merge(id: number, other: number): void {
    if (id !== other) this.update((p) => p.entity === other, { entity: id, uncertain: false });
  }
  /** This place is somebody else: it gets a tag of its own. */
  split(placeId: number): void {
    const place = this.state.places.find((p) => p.id === placeId)!;
    const { category } = this.subject(place.entity);
    const subject = { id: this.nextId++, number: this.nextNumber(), category, value: this.findEverywhere(this.text, this.flat(place), category).value };
    const places = this.state.places.map((p) => (p.id === placeId ? { ...p, entity: subject.id, hidden: true, uncertain: false } : p));
    this.change(places, new Map(this.state.subjects).set(subject.id, subject));
  }
  /** Changes the word in the tag. An AI reads it, so a town should not be called a person. */
  recategorize(id: number, category: Category): void {
    this.change(this.state.places, new Map(this.state.subjects).set(id, { ...this.subject(id), category }));
  }
  /** Corrects the base form written to the key. */
  rename(id: number, value: string): void {
    const clean = value.replace(/\s+/g, ' ').trim();
    if (clean) this.change(this.state.places, new Map(this.state.subjects).set(id, { ...this.subject(id), value: clean }));
  }

  private flat(place: { start: number; end: number }): string {
    return normalise(this.textOf(place)).text.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, ' ');
  }

  outcome(): Outcome {
    const hidden = this.places.filter((p) => p.hidden);
    const used = [...new Set(hidden.map((p) => p.entity))].map((id) => this.subject(id));
    const index = new Map(used.map((s, i) => [s.id, i]));
    const entries = used.map(({ id, number, category, value }) => ({
      number,
      category,
      value,
      forms: [...new Set(hidden.filter((p) => p.entity === id).map((p) => this.flat(p)))].filter((f) => f !== value),
    }));
    const session = render(
      this.remaining,
      hidden.map((p) => ({ start: p.start, end: p.end, entity: index.get(p.entity)!, uncertain: false })),
      used.map((s) => s.number),
      used.map((s) => ({ category: s.category, value: s.value, forms: [], valueUncertain: false })),
    );
    const visible = this.places.filter((p) => !p.hidden).map((p) => this.textOf(p));
    return {
      cut: this.cut,
      session,
      entries,
      visible,
      replacements: hidden.map((p) => ({ start: p.start, end: p.end, replacement: this.tagOf(p) })),
      leaks: excuseVisible(visible)(findLeaks(session.anonymized, entries)),
    };
  }
}
