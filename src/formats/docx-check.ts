import JSZip from 'jszip';
import { excuseVisible, findLeaks } from '../core/document';
import type { KeyEntry } from '../core/types';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex?: string, dec?: string, name?: string) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITIES[name!] ?? whole),
  );
const unescapeUrl = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** Every part of a Word file as raw XML, as readable text, and what is written inside its tags. */
export async function wordParts(bytes: ArrayBuffer): Promise<{ name: string; xml: string; text: string; attributes: string[] }[]> {
  const zip = await JSZip.loadAsync(bytes);
  const parts = [];
  for (const [name, file] of Object.entries(zip.files)) {
    if (file.dir || !/\.(xml|rels|vml|txt|html?)$/i.test(name)) continue;
    const xml = await file.async('string');
    // Text as a reader sees it: runs joined, paragraphs apart. Then everything written inside the tags.
    const text = decode(xml.replace(/<\/(?:w:p|a:p|w:tc|dc:\w+|cp:\w+|vt:\w+|[A-Z]\w+)>|<w:(?:br|cr|tab)\b[^>]*>/g, '\n').replace(/<[^>]*>/g, ''));
    const attributes = [...xml.matchAll(/\s([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
      .filter(([, attribute]) => !/^xmlns|^w:rsid/.test(attribute!))
      .map(([, , a, b]) => unescapeUrl(decode(a ?? b ?? '')));
    parts.push({ name, xml, text, attributes });
  }
  return parts;
}

/**
 * Opens the finished file like a stranger would and searches every part of it. Works on the raw XML with its own few
 * lines of code, so that a mistake in the engine that wrote the file cannot hide itself.
 */
export async function checkDocx(bytes: ArrayBuffer, entries: KeyEntry[], visible: string[]): Promise<{ where: string; text: string }[]> {
  const problems: { where: string; text: string }[] = [];
  const unexcused = excuseVisible(visible);

  for (const { name, xml, text, attributes } of await wordParts(bytes)) {
    if (/<w:(del|delText|moveFrom)[ >]/.test(xml)) problems.push({ where: name, text: 'tracked deletion' });
    const inText = unexcused(findLeaks(text, entries));
    // Sizes and positions are numbers too, so in attributes a short number alone proves nothing.
    const worded = entries.map((e) => ({ ...e, value: tellsInAttribute(e.value), forms: e.forms.map(tellsInAttribute).filter(Boolean) }));
    const inAttributes = unexcused(findLeaks(attributes.join('\n'), worded));
    for (const leak of [...inText, ...inAttributes]) problems.push({ where: name, text: leak.text });
  }
  return problems;
}

const tellsInAttribute = (value: string) => (/\p{L}{2}/u.test(value) || value.replace(/\D/g, '').length >= 8 ? value : '');
