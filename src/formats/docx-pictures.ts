import JSZip from 'jszip';
import type { Picture } from './source';

/** One gray dot. Word stretches it to the size of the picture that was there, so the page keeps its layout. */
const GRAY = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGO4AAAA0gDR29kOtwAAAABJRU5ErkJggg==';
const PLACEHOLDER = 'word/media/outis-removed.png';

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
const typeOf = (file: string) => TYPES[file.split('.').at(-1)!.toLowerCase()] ?? 'application/octet-stream';
/** Everything Word stores as media, wherever it is used: page, header, footnote, chart. */
const isMedia = (file: string) => /(?:^|\/)media\/[^/]+$/i.test(file);

/** The part a file of relations belongs to, and where its relative targets lead. */
function targets(relsPath: string, xml: string): Map<string, string> {
  const folder = relsPath.replace(/_rels\/[^/]*$/, '');
  const found = new Map<string, string>();
  for (const [tag] of xml.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) {
    const value = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1];
    const [id, target] = [value('Id'), value('Target')];
    if (id && target && value('TargetMode') !== 'External') found.set(id, resolve(folder, target));
  }
  return found;
}
function resolve(folder: string, target: string): string {
  let path = target;
  try {
    path = decodeURIComponent(target);
  } catch {
    // Not encoded.
  }
  if (path.startsWith('/')) return path.slice(1);
  const parts = folder.split('/').filter(Boolean);
  for (const part of path.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

/** The pictures of a Word file, each with all its versions. */
export async function picturesOf(zip: JSZip): Promise<Picture[]> {
  const media = Object.keys(zip.files).filter((f) => !zip.files[f]!.dir && isMedia(f));
  if (!media.length) return [];
  const groups = new Map(media.map((f) => [f, new Set([f])]));
  for (const rels of Object.keys(zip.files).filter((f) => /_rels\/[^/]+\.rels$/.test(f))) {
    const part = zip.file(rels.replace(/_rels\/([^/]+)\.rels$/, '$1'));
    if (!part || !/\.xml$/i.test(part.name)) continue;
    const ids = targets(rels, await zip.file(rels)!.async('string'));
    if (![...ids.values()].some((t) => groups.has(t))) continue;
    for (const [blip] of (await part.async('string')).matchAll(/<a:blip\b(?:[^>]*\/>|[\s\S]*?<\/a:blip>)/g)) {
      const files = [...blip.matchAll(/\br:(?:embed|link)="([^"]+)"/g)].flatMap(([, id]) => (groups.has(ids.get(id!) ?? '') ? [ids.get(id!)!] : []));
      const joined = new Set(files.flatMap((f) => [...groups.get(f)!]));
      for (const f of joined) groups.set(f, joined);
    }
  }
  return Promise.all([...new Set(groups.values())].map(async (files) => {
    // The version a browser can show goes first.
    const sorted = [...files].sort((a, b) => Number(typeOf(b).startsWith('image/')) - Number(typeOf(a).startsWith('image/')));
    return { files: sorted, data: new Blob([await zip.file(sorted[0]!)!.async('arraybuffer')], { type: typeOf(sorted[0]!) }) };
  }));
}

/** Takes the pictures out of the file itself. A gray area stays in their place. */
export async function removePictures(written: Blob, files: string[]): Promise<Blob> {
  if (!files.length) return written;
  const zip = await JSZip.loadAsync(await written.arrayBuffer());
  const gone = new Set(files);
  for (const file of gone) zip.remove(file);
  zip.file(PLACEHOLDER, GRAY, { base64: true });
  for (const rels of Object.keys(zip.files).filter((f) => /_rels\/[^/]+\.rels$/.test(f))) {
    const folder = rels.replace(/_rels\/[^/]*$/, '');
    const xml = await zip.file(rels)!.async('string');
    zip.file(rels, xml.replace(/(\sTarget\s*=\s*)(["'])([^"']*)\2/g, (whole, name: string, quote: string, target: string) => (gone.has(resolve(folder, target)) ? `${name}${quote}/${PLACEHOLDER}${quote}` : whole)));
  }
  const types = await zip.file('[Content_Types].xml')!.async('string');
  const listed = types.replace(/<Override\b[^>]*PartName="\/([^"]+)"[^>]*\/>/g, (whole, part: string) => (gone.has(part) ? '' : whole));
  zip.file('[Content_Types].xml', /Extension="png"/i.test(listed) ? listed : listed.replace(/(<Types\b[^>]*>)/, '$1<Default Extension="png" ContentType="image/png"/>'));
  const result = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: written.type });
  // Read again, like every other check: nothing of the pictures may be left.
  const again = await JSZip.loadAsync(await result.arrayBuffer());
  const left = Object.keys(again.files).filter((f) => gone.has(f));
  if (left.length) throw new Error(left.join(', '));
  return result;
}
