import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { anonymize } from '../src/anonymize';
import { openPdf } from '../src/formats/pdf';
import type { Language } from '../src/i18n';
import { loadModelFromDisk } from './fixtures';
import { LOOKS, printed, scan, scanPdf } from './scan-file';
import { compare, nodeHost, pageText, reading } from './scan-host';

/** Reads the four scans of a language like the site does. One file per language, so that they run at the same time. */
export function measureScans(language: Language) {
  test(`${language}: the character error rate did not rise`, { timeout: 60_000 }, async () => {
    const { text, values } = printed(language);
    const [model, source] = await Promise.all([
      loadModelFromDisk(),
      openPdf(new File([(await scanPdf(...LOOKS.map((look) => ({ picture: scan(language, look) })))) as BlobPart], 'scan.pdf'), reading(language), nodeHost),
    ]);
    const results = Object.fromEntries(await Promise.all(LOOKS.map(async (look, page) => {
      const read = pageText(source, page);
      const { session } = await anonymize(read, { model, hardBreaks: true });
      const readRight = values.filter((v) => read.includes(v));
      return [look, { ...compare(text, read), values: values.length, valuesMisread: values.length - readRight.length, stillVisible: readRight.filter((v) => session.anonymized.includes(v)).length }] as const;
    })));
    const path = join(import.meta.dirname, 'ocr-baseline', `${language}.json`);
    if (process.env.RECORD_OCR) writeFileSync(path, `${JSON.stringify(results, null, 2)}\n`);
    const recorded = JSON.parse(readFileSync(path, 'utf8')) as typeof results;
    for (const look of LOOKS) {
      // Processors round differently, which can turn a letter or two.
      expect(results[look]!.wrong, look).toBeLessThanOrEqual(recorded[look]!.wrong + 2);
      expect(results[look]!.stillVisible, look).toBeLessThanOrEqual(recorded[look]!.stillVisible);
    }
    expect(source.doubts).toEqual([]);
  });
}
