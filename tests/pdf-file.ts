import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import fontkit from '@cantoo/fontkit';
import { degrees, PDFDocument, PDFName, PDFString, rgb } from '@cantoo/pdf-lib';

export const FONTS = join(import.meta.dirname, '../node_modules/pdfjs-dist/standard_fonts/');

export const samplePdf = (name: string) => new Uint8Array(readFileSync(join(import.meta.dirname, 'fixtures/pdf', `${name}.pdf`)));

/** Invented values by the place they hide in. */
export const HIDDEN_IN_PDF = {
  body: ['Jiřina Dvořáková', '805305/9410', '19-2000145399/0800'],
  sideways: ['Marek Blažek'],
  note: ['Karel Svoboda'],
  field: ['Alena Králová'],
  attachment: ['Tereza Hájková'],
  properties: ['Olga Vávrová', 'Ivan Hruška'],
};
/** Where the signature stands on page 3, in points from the bottom left. */
export const SIGNATURE = { x0: 100, y0: 300, x1: 300, y1: 380 };

/** A gray picture with dark strokes, like a signature or a scan. */
export function picture(width: number, height: number): Uint8Array {
  const rows = Buffer.alloc((width + 1) * height, 255);
  for (let y = 0; y < height; y++) {
    rows[y * (width + 1)] = 0;
    for (let x = 0; x < width; x++) if (Math.abs(((x * 3 + 40 * Math.sin(x / 9)) % height) - y) < 3) rows[y * (width + 1) + 1 + x] = 60;
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 0, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
function crc(data: Buffer): number {
  let c = ~0;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

/** A PDF with values in every corner. Page 1: text, note, form. 2: stored sideways. 3: text and a signature. 4: a scan. */
export async function buildPdf({ scan = false } = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(readFileSync(`${FONTS}LiberationSans-Regular.ttf`), { subset: true });
  const image = await doc.embedPng(picture(400, 160));
  doc.setTitle('Smlouva Olga Vávrová');
  doc.setAuthor('Ivan Hruška');
  await doc.attach(new TextEncoder().encode('Svědek: Tereza Hájková'), 'seznam.txt', { mimeType: 'text/plain', description: 'Tereza Hájková' });

  const first = doc.addPage([595, 842]);
  const write = (text: string, x: number, y: number, size = 12) => first.drawText(text, { x, y, size, font });
  write('Kupní smlouva', 60, 780, 20);
  // The name in two pieces, as programs write it when part of it is set in italics.
  write('Prodávající: Jiřina Dvo', 60, 740);
  write('řáková', 60 + font.widthOfTextAtSize('Prodávající: Jiřina Dvo', 12), 740);
  write('Rodné číslo: 805305/9410', 60, 715);
  write('Cenu kupující zaplatí na účet 19-2000145399/0800.', 60, 690);
  first.node.addAnnot(doc.context.register(doc.context.obj({
    Type: 'Annot', Subtype: 'Text', Rect: [400, 700, 420, 720], Contents: PDFString.of('Overit u pana Karel Svoboda'), T: PDFString.of('Karel Svoboda'),
  })));
  const field = doc.getForm().createTextField('zastupce');
  field.addToPage(first, { x: 60, y: 600, width: 200, height: 24, font, textColor: rgb(0, 0, 0) });
  field.setText('Alena Králová');
  field.updateAppearances(font);

  const second = doc.addPage([842, 595]);
  second.setRotation(degrees(90));
  second.drawText('Svědek: Marek Blažek byl přítomen podpisu.', { x: 500, y: 60, size: 12, font, rotate: degrees(90) });

  const third = doc.addPage([595, 842]);
  third.drawText('Podpis prodávající strany:', { x: 60, y: 420, size: 12, font });
  third.drawImage(image, { x: SIGNATURE.x0, y: SIGNATURE.y0, width: SIGNATURE.x1 - SIGNATURE.x0, height: SIGNATURE.y1 - SIGNATURE.y0 });

  if (scan) doc.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseNone'));
  return doc.save();
}
