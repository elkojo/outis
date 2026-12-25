import { isPhoto, photosToPdf } from './photo';
import { OpenError, type Reading, type SourceDocument } from './source';
import { openText } from './text';

const MAX_BYTES = 50 * 1024 * 1024;

/** Opens a file by its name and content, or several photos as one document. The engines are loaded only for their files. */
export async function openFiles(files: File[], reading: Reading): Promise<SourceDocument> {
  const [file] = files;
  if (!file || (files.length > 1 && !files.every(isPhoto))) throw new OpenError('several-files');
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_BYTES * (isPhoto(file) ? 4 : 1)) throw new OpenError('too-large');
  if (isPhoto(file)) return (await import('./pdf')).openPdf(await photosToPdf(files), reading);
  const extension = /\.([^.]+)$/.exec(file.name.toLowerCase())?.[1];
  if (extension === 'docx') return (await import('./docx')).openDocx(file);
  if (extension === 'pdf') return (await import('./pdf')).openPdf(file, reading);
  if (extension === 'doc' || extension === 'rtf' || extension === 'odt') throw new OpenError('old-word');
  if (extension !== 'txt' && extension !== 'md' && extension !== 'markdown') throw new OpenError('unknown-type');
  const text = decodeText(new Uint8Array(await file.arrayBuffer()));
  if (!text.trim()) throw new OpenError('empty');
  return openText(text, extension === 'txt' ? 'text' : 'markdown');
}

/** UTF-8 or UTF-16, otherwise the old Central European Windows code page. */
export function decodeText(bytes: Uint8Array): string {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return new TextDecoder(bytes[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1250').decode(bytes);
  }
}
