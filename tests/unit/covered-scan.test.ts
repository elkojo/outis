import { PDFDocument, rgb } from '@cantoo/pdf-lib';
import { expect, test } from 'vitest';
import { anonymize } from '../../src/anonymize';
import { openPdf } from '../../src/formats/pdf';
import { inspectPdf } from '../../src/formats/pdf-covered';
import { samplePdf } from '../pdf-file';
import { scan, scanPdf } from '../scan-file';
import { nodeHost, reading } from '../scan-host';

const inspect = (bytes: Uint8Array) => inspectPdf(new File([bytes as BlobPart], 'redacted.pdf'), {}, nodeHost);

test('a picture that goes on below the box', async () => {
  const covered = async (box?: [number, number, number]) => {
    const doc = await PDFDocument.load(await scanPdf({ picture: scan('cs', 'clean') }));
    if (box) doc.getPage(0).drawRectangle({ x: 60, y: 600, width: 200, height: 40, color: rgb(...box) });
    return inspect(await doc.save());
  };
  expect(await covered([0, 0, 0])).toMatchObject({ pictures: [0], unread: [0], hidden: [] });
  expect(await covered([0.9, 0, 0])).toMatchObject({ pictures: [0] });
  expect(await covered()).toMatchObject({ pictures: [], unread: [0], hidden: [] });
}, 30_000);

test.each(['from text', 'from a scan'])('our own result, %s, has nothing hidden', async (kind) => {
  const own = async (bytes: Uint8Array) => {
    const source = await openPdf(new File([bytes as BlobPart], 'x.pdf'), reading('cs'), nodeHost);
    const { review } = await anonymize(source.text, { model: async () => [], hardBreaks: true });
    const outcome = review.outcome();
    expect(outcome.replacements.length).toBeGreaterThan(0);
    return inspect(new Uint8Array(await (await source.write(outcome)).data.arrayBuffer()));
  };
  const bytes = kind === 'from text' ? samplePdf('contract-chrome') : await scanPdf({ picture: scan('cs', 'clean') });
  expect(await own(bytes)).toMatchObject({ hidden: [], pictures: [], beside: [], older: [] });
}, 60_000);
