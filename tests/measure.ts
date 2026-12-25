import { anonymize } from '../src/anonymize';
import { suggest } from '../src/check/suggest';
import { Review } from '../src/core/review';
import { detect, findEverywhere } from '../src/detect';
import type { DetectWithModel } from '../src/detect/model';
import { loadFixtures, loadModelFromDisk, type Fixture } from './fixtures';

export interface Score {
  /** [found, expected] per category. A value counts as found only if every letter and digit of it is hidden. */
  byCategory: Record<string, [number, number]>;
  missed: string[];
  /** Hidden places that hold nothing we marked. */
  extra: string[];
  /** The same person with two tags. */
  split: string[];
  /** Two people or things with one tag. */
  merged: string[];
  wrongCategory: string[];
}

type Anonymized = Awaited<ReturnType<typeof anonymize>>;

export function score({ text, expected }: Fixture, { review }: Anonymized): Score {
  const occurrences = review.places.filter((p) => p.hidden);
  const entities = Object.fromEntries(review.subjects().map(({ subject }) => [subject.id, subject]));
  const result: Score = { byCategory: {}, missed: [], extra: [], split: [], merged: [], wrongCategory: [] };
  const idsOfEntity = new Map<number, Set<string>>();
  const entitiesOfId = new Map<string, Set<number>>();
  for (const e of expected) {
    const over = occurrences.filter((o) => o.start < e.end && o.end > e.start);
    const visible = [...text.slice(e.start, e.end)].filter((c, i) => /[\p{L}\d]/u.test(c) && !over.some((o) => o.start <= e.start + i && o.end > e.start + i));
    const count = (result.byCategory[e.category] ??= [0, 0]);
    count[1]++;
    const value = text.slice(e.start, e.end);
    if (visible.length) result.missed.push(`${e.category} "${value}"`);
    else {
      count[0]++;
      if (!over.some((o) => entities[o.entity]!.category === e.category)) result.wrongCategory.push(`${e.category} "${value}" as ${over.map((o) => entities[o.entity]!.category)}`);
    }
    for (const o of over) {
      if (entities[o.entity]!.category !== e.category) continue;
      (idsOfEntity.get(o.entity) ?? idsOfEntity.set(o.entity, new Set()).get(o.entity)!).add(e.id);
      (entitiesOfId.get(e.id) ?? entitiesOfId.set(e.id, new Set()).get(e.id)!).add(o.entity);
    }
  }
  for (const [id, set] of entitiesOfId) if (set.size > 1) result.split.push(`${id}: ${[...set].map((i) => entities[i]!.value).join(' / ')}`);
  for (const [i, ids] of idsOfEntity) if (ids.size > 1) result.merged.push(`${entities[i]!.value}: ${[...ids].join(' + ')}`);
  for (const o of occurrences) if (!expected.some((e) => o.start < e.end && o.end > e.start)) result.extra.push(`${entities[o.entity]!.category} "${text.slice(o.start, o.end)}"`);
  return result;
}

export async function measure(set: 'tuning' | 'heldout', model: DetectWithModel) {
  return Promise.all(loadFixtures(set).map(async (fixture) => {
    const result = await anonymize(fixture.text, { model });
    return { fixture, result, score: score(fixture, result) };
  }));
}

export function summary(runs: { score: Score }[]) {
  const byCategory: Record<string, [number, number]> = {};
  for (const { score: s } of runs) for (const [c, [found, all]] of Object.entries(s.byCategory)) {
    const sum = (byCategory[c] ??= [0, 0]);
    sum[0] += found;
    sum[1] += all;
  }
  const count = (key: 'missed' | 'extra' | 'split' | 'merged' | 'wrongCategory') => runs.reduce((n, r) => n + r.score[key].length, 0);
  const totals = Object.values(byCategory).reduce(([a, b], [f, n]) => [a + f, b + n], [0, 0]);
  return { found: totals[0]!, expected: totals[1]!, extra: count('extra'), split: count('split'), merged: count('merged'), wrongCategory: count('wrongCategory'), byCategory };
}

export async function report({ details, heldout }: { details: boolean; heldout: boolean }) {
  const model = await loadModelFromDisk();
  for (const set of heldout ? (['tuning', 'heldout'] as const) : (['tuning'] as const)) {
    const runs = await measure(set, model);
    const { byCategory, ...totals } = summary(runs);
    console.log(`\n${set}: ${totals.found} of ${totals.expected} values hidden, ${totals.extra} extra, ${totals.split} split, ${totals.merged} merged, ${totals.wrongCategory} in another category, leaks: ${runs.reduce((n, r) => n + r.result.leaks.length, 0)}`);
    console.log(Object.entries(byCategory).sort().map(([c, [f, n]]) => `${c} ${f}/${n}`).join(', '));
    if (!details || set === 'heldout') continue;
    for (const { fixture, result, score: s } of runs) {
      console.log(`\n--- ${fixture.name} (${result.language})`);
      for (const key of ['missed', 'extra', 'split', 'merged', 'wrongCategory'] as const) if (s[key].length) console.log(`${key}:\n   ${s[key].join('\n   ')}`);
      if (result.leaks.length) console.log('leaks:', result.leaks.map((l) => `${result.session.anonymized.slice(l.start - 15, l.end + 10)} <- ${result.entries[l.entry]!.value}`));
    }
  }
}

/** Takes one value at a time out of the detection, as if it had been missed, and asks whether the suggested check points to it. */
export async function pointsToMisses({ text, expected }: Fixture, detectAll: DetectWithModel) {
  const detection = await detect(text, { model: detectAll });
  const missed: string[] = [];
  let tried = 0;
  const seen = new Set<string>();
  for (const e of expected) {
    const over = detection.occurrences.filter((o) => o.start < e.end && o.end > e.start);
    const gone = new Set(over.map((o) => o.entity));
    // Two mentions of one person are one possible miss, but only if they are written the same way.
    const id = `${e.id} ${text.slice(e.start, e.end)}`;
    if (!gone.size || seen.has(id)) continue;
    seen.add(id);
    const review = new Review(text, { ...detection, occurrences: detection.occurrences.filter((o) => !gone.has(o.entity)) }, findEverywhere);
    tried++;
    if (!suggest(review).some((s) => s.places.some((p) => p.start < e.end && p.end > e.start))) missed.push(`${e.category} "${text.slice(e.start, e.end)}"`);
  }
  const noise = suggest(new Review(text, detection, findEverywhere)).map((s) => `${s.reason} "${s.text}"`);
  return { tried, missed, noise };
}

export async function reportCheck() {
  const model = await loadModelFromDisk();
  for (const set of ['tuning', 'heldout'] as const) {
    const runs = await Promise.all(loadFixtures(set).map(async (f) => ({ name: f.name, ...(await pointsToMisses(f, model)) })));
    const sum = (f: (r: (typeof runs)[number]) => number) => runs.reduce((n, r) => n + f(r), 0);
    console.log(`\n${set}: the check points to ${sum((r) => r.tried - r.missed.length)} of ${sum((r) => r.tried)} revealed values, ${sum((r) => r.noise.length)} suggestions in ${runs.length} fully hidden texts`);
    if (set === 'tuning') for (const r of runs) console.log(`${r.name}\n   not pointed to: ${r.missed.join(', ')}\n   suggestions: ${r.noise.join(', ')}`);
  }
}
