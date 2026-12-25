import { OpenError } from './source';

const PHOTO = /\.(?:jpe?g|png|webp|heic|heif|avif|bmp|gif|tiff?)$/i;
/** A camera may hand over a photo without an ending, but always with a type. */
export const isPhoto = (file: File) => PHOTO.test(file.name) || file.type.startsWith('image/');

/** A4 upright. A long screenshot may be up to four times as high as wide before it is made smaller. */
const [WIDTH, LONGEST] = [595, 2380];
/** More than this the reader does not use: 300 dots per inch. */
const MOST_PIXELS_PER_POINT = 300 / 72;

/**
 * Makes one PDF of photos of pages, so that from here on they are a scan like any other. Only what can be seen is kept.
 * The place, the time and the camera stored in a photo stay behind.
 */
export async function photosToPdf(files: File[]): Promise<File> {
  const { PDFDocument } = await import('@cantoo/pdf-lib');
  const doc = await PDFDocument.create({ updateMetadata: false });
  for (const file of [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
    // The browser turns the photo the way it was held.
    const photo = await createImageBitmap(file).catch(() => {
      throw new OpenError('photo');
    });
    const points = Math.min(WIDTH / Math.min(photo.width, photo.height), LONGEST / Math.max(photo.width, photo.height));
    const [width, height] = [photo.width * points, photo.height * points];
    const scale = Math.min(1, points * MOST_PIXELS_PER_POINT);
    const canvas = new OffscreenCanvas(Math.round(photo.width * scale), Math.round(photo.height * scale));
    const context = canvas.getContext('2d')!;
    // Transparent places of a PNG would turn black.
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(photo, 0, 0, canvas.width, canvas.height);
    photo.close();
    const image = await doc.embedJpg(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer());
    doc.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
  }
  return new File([(await doc.save()) as Uint8Array<ArrayBuffer>], 'photos.pdf', { type: 'application/pdf' });
}
