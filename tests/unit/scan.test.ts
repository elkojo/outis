import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { analyse, type Analysis } from '../../src/anonymize';
import { findLeaks } from '../../src/core/document';
import { openPdf } from '../../src/formats/pdf';
import { checkPictures } from '../../src/formats/pdf-check';
import type { SourceDocument } from '../../src/formats/source';
import { loadModelFromDisk } from '../fixtures';
import { printed, scan, scanPdf } from '../scan-file';
import { compare, nodeHost, pageText, reading } from '../scan-host';

const file = (data: Uint8Array) => new File([data as BlobPart], 'scan.pdf');
const dir = mkdtempSync(join(tmpdir(), 'outis-scan-'));
afterAll(() => rmSync(dir, { recursive: true }));

describe('a scan with pages lying on their side and upside down', () => {
  const { text, values } = printed('cs');
  let source: SourceDocument;
  let analysis: Analysis;
  let finished: Uint8Array;
  let steps: string[];

  beforeAll(async () => {
    const pages = await scanPdf({ picture: scan('cs', 'skewed') }, { picture: scan('cs', 'photo'), lying: 90 }, { picture: scan('cs', 'clean'), lying: 180 });
    const model = loadModelFromDisk();
    source = await openPdf(file(pages), reading('cs'), nodeHost);
    analysis = await analyse(source.text, { model: await model, hardBreaks: true });
    steps = [];
    const { data } = await source.write(analysis.review.outcome(), { onCheck: (done, total) => steps.push(`${done}/${total}`) });
    finished = new Uint8Array(await data.arrayBuffer());
  }, 60_000);

  test('is read as if every page had been upright and level', () => {
    expect(source.scanned).toEqual([0, 1, 2]);
    expect(source.unreadable).toEqual([]);
    for (const page of [0, 1, 2]) expect(compare(text, pageText(source, page)).wrong, `page ${page + 1}`).toBeLessThan(20);
  });

  test('the finished pages were read once more', () => expect(steps).toEqual(['0/3', '1/3', '2/3', '3/3']));

  test('no picture in the finished file shows a hidden value, also not under a tag', async () => {
    const path = join(dir, 'finished.pdf');
    writeFileSync(path, finished);
    const { entries } = analysis.review.outcome();
    const run = (command: string, ...args: string[]) => execFileSync(command, args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    expect(findLeaks(run('pdftotext', '-layout', path, '-'), entries)).toEqual([]);

    // The pictures as they are stored, whatever is drawn over them.
    run('pdfimages', '-png', path, join(dir, 'stored'));
    const stored = readdirSync(dir).filter((f) => f.startsWith('stored'));
    expect(stored).toHaveLength(3);
    for (const name of stored) run('convert', join(dir, name), '-quality', '90', join(dir, name.replace('.png', '.jpg')));
    const pictures = readdirSync(dir).filter((f) => f.endsWith('.jpg')).map((name) => ({ picture: new Uint8Array(readFileSync(join(dir, name))) }));
    expect(pictures).toHaveLength(3);
    const again = await openPdf(file(await scanPdf(...pictures)), reading('cs'), nodeHost);
    const hidden = values.filter((v) => /\p{L}{3}|\d{4}/u.test(v) && [0, 1, 2].every((p) => !pageText(again, p).includes(v)));
    expect(hidden.length).toBeGreaterThanOrEqual(values.length - 3);
    expect(checkPictures(new Map([0, 1, 2].map((p) => [p, pageText(again, p)])), entries, [])).toEqual([]);
  }, 60_000);

  test('a value that was not painted over is found', () => {
    const { entries } = analysis.review.outcome();
    const [first, second] = [pageText(source, 0), analysis.review.outcome().session.anonymized];
    expect(checkPictures(new Map([[0, second], [1, first]]), entries, []).length).toBeGreaterThan(5);
    expect(checkPictures(new Map([[0, second], [1, first]]), entries, []).every((p) => p.where === '2')).toBe(true);
  });
});
