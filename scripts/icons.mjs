// Draws the PNG icons of the installed app from public/icon.svg.   node scripts/icons.mjs
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync('public/icon.svg', 'utf8');
/** Phones cut maskable icons to a circle or a drop, so the tag keeps away from the edge. */
for (const [name, size, share] of [['icon-180', 180, 0.72], ['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-mask', 512, 0.58]]) {
  const inner = Math.round(size * share);
  const image = await loadImage(Buffer.from(svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)));
  const canvas = createCanvas(size, size);
  const context = canvas.getContext('2d');
  if (share < 1) {
    context.fillStyle = '#eef0f4';
    context.fillRect(0, 0, size, size);
  }
  context.drawImage(image, (size - inner) / 2, (size - inner) / 2, inner, inner);
  writeFileSync(`public/${name}.png`, canvas.toBuffer('image/png'));
}
