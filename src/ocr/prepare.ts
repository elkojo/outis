/** A picture in shades of gray, one byte per pixel, row by row. */
export interface Gray {
  width: number;
  height: number;
  data: Uint8Array;
}

/** As a canvas gives it, four bytes per pixel. */
export interface Picture {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** A picture ready to be read. */
export interface Prepared {
  file: Uint8Array;
  /** Clockwise, so that the page stands upright. */
  turned: Quarter;
  /** By how many degrees the lines then still leaned, positive if they ran downwards to the right. */
  leaned: number;
}

/** What to do with a picture: a piece of a page as it is, a whole page upright, or a page that made no sense upright. */
export type Way = 'piece' | 'page' | 'upside-down';

/** Evens out the light, turns the page and straightens its lines. If it lies on its side, both ways round are returned. */
export function prepare(picture: Picture, way: Way): Prepared[] {
  const even = evenLight(toGray(picture));
  if (way === 'piece') return [{ file: toPgm(even), turned: 0, leaned: 0 }];
  const side = turn(even, 90);
  const [lean, sideLean] = [leanOf(even), leanOf(side)];
  const onItsSide = sideLean.clear > lean.clear;
  const turns: Quarter[] = onItsSide ? [90, 270] : [way === 'page' ? 0 : 180];
  const leaned = (onItsSide ? sideLean : lean).degrees;
  return turns.map((turned) => ({ file: toPgm(straighten(turn(even, turned), leaned)), turned, leaned }));
}

function toGray({ width, height, data: rgba }: Picture): Gray {
  const data = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) data[i] = (rgba[p]! * 77 + rgba[p + 1]! * 151 + rgba[p + 2]! * 28) >> 8;
  return { width, height, data };
}

/** The text recognition reads this simple format directly, so nothing has to be compressed on the way. */
function toPgm({ width, height, data }: Gray): Uint8Array {
  const head = new TextEncoder().encode(`P5\n${width} ${height}\n255\n`);
  const out = new Uint8Array(head.length + data.length);
  out.set(head);
  out.set(data, head.length);
  return out;
}

/** Brightness below which `share` of the counted pixels lie. */
function level(counts: Uint32Array, total: number, share: number): number {
  let sum = 0;
  for (let v = 0; v < 256; v++) if ((sum += counts[v]!) >= share * total) return v;
  return 255;
}

/**
 * Makes the paper white and the print dark, everywhere on the page. A phone photo has shadows, and one threshold for the
 * whole page would lose the text in them.
 */
export function evenLight({ width, height, data }: Gray): Gray {
  // Paper is what is bright within a tile larger than a letter.
  const size = Math.max(16, Math.round(Math.max(width, height) / 60));
  const [columns, rows] = [Math.ceil(width / size), Math.ceil(height / size)];
  const paper = new Float32Array(columns * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const counts = new Uint32Array(256);
    let total = 0;
    for (let y = r * size; y < Math.min(height, (r + 1) * size); y += 2) for (let x = c * size; x < Math.min(width, (c + 1) * size); x += 2, total++) counts[data[y * width + x]!]!++;
    paper[r * columns + c] = level(counts, total, 0.85);
  }
  const at = (r: number, c: number) => paper[Math.max(0, Math.min(rows - 1, r)) * columns + Math.max(0, Math.min(columns - 1, c))]!;
  // A tile full of thick print is darker than its neighbours. The paper does not change that fast.
  const smooth = Float32Array.from(paper, (_, i) => {
    const [r, c] = [Math.floor(i / columns), i % columns];
    const around = [-1, 0, 1].flatMap((dr) => [-1, 0, 1].map((dc) => at(r + dr, c + dc))).sort((a, b) => a - b);
    return Math.max(8, around[5]!);
  });
  const out = new Uint8Array(data.length);
  const counts = new Uint32Array(256);
  const within = (value: number, last: number) => Math.max(0, Math.min(last, value));
  const line = new Float32Array(columns);
  for (let y = 0; y < height; y++) {
    const above = Math.floor(y / size - 0.5);
    const share = y / size - 0.5 - above;
    const [r0, r1] = [within(above, rows - 1) * columns, within(above + 1, rows - 1) * columns];
    for (let c = 0; c < columns; c++) line[c] = smooth[r0 + c]! * (1 - share) + smooth[r1 + c]! * share;
    for (let x = 0; x < width; x++) {
      const left = Math.floor(x / size - 0.5);
      const part = x / size - 0.5 - left;
      const local = line[within(left, columns - 1)]! * (1 - part) + line[within(left + 1, columns - 1)]! * part;
      const value = Math.min(255, (255 * data[y * width + x]!) / local);
      out[y * width + x] = value;
      counts[value | 0]!++;
    }
  }
  // Pale print: the darkest half percent becomes black, but noise on an empty page stays noise.
  const ink = Math.min(170, level(counts, out.length, 0.005));
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, (255 * (out[i]! - ink)) / (255 - ink));
  return { width, height, data: out };
}

export type Quarter = 0 | 90 | 180 | 270;

/** Turns the picture clockwise. */
export function turn({ width, height, data }: Gray, by: Quarter): Gray {
  if (!by) return { width, height, data };
  const out = new Uint8Array(data.length);
  const [w, h] = by === 180 ? [width, height] : [height, width];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [tx, ty] = by === 90 ? [height - 1 - y, x] : by === 180 ? [width - 1 - x, height - 1 - y] : [y, width - 1 - x];
    out[ty * w + tx] = data[y * width + x]!;
  }
  return { width: w, height: h, data: out };
}

export interface Lean {
  /** By how many degrees the lines of text lean, positive if they run downwards to the right. */
  degrees: number;
  /** How clearly print and empty rows alternate at this angle, compared with print spread evenly over the page. */
  clear: number;
}

/** Finds the angle at which rows are either full of print or empty. Expects an even picture. */
export function leanOf({ width, height, data }: Gray): Lean {
  const step = Math.max(1, Math.round(Math.max(width, height) / 1200));
  const points: number[] = [];
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) if (data[y * width + x]! < 110) points.push(x, y);
  const count = points.length / 2;
  if (count < 200) return { degrees: 0, clear: 0 };
  const clearness = (degrees: number) => {
    const slope = Math.tan((degrees * Math.PI) / 180);
    const shift = Math.ceil(Math.abs(slope) * width);
    const rows = new Float64Array(Math.ceil((height + 2 * shift) / step) + 2);
    for (let i = 0; i < points.length; i += 2) rows[Math.round((points[i + 1]! - slope * points[i]! + shift) / step)]!++;
    let sum = 0;
    for (let i = 1; i < rows.length; i++) sum += (rows[i]! - rows[i - 1]!) ** 2;
    return (sum * (height / step)) / count ** 2;
  };
  const best = (from: number, to: number, by: number): Lean => {
    let top = { degrees: 0, clear: -1 };
    for (let degrees = from; degrees <= to + 1e-9; degrees += by) {
      const clear = clearness(degrees);
      if (clear > top.clear) top = { degrees, clear };
    }
    return top;
  };
  const coarse = best(-12, 12, 0.5);
  const level = clearness(0);
  return coarse.clear < 1.15 * level ? { degrees: 0, clear: level } : best(coarse.degrees - 0.5, coarse.degrees + 0.5, 0.1);
}

/** Turns the picture about its middle until lines leaning by `degrees` are level. It grows, so that no corner is lost. */
export function straighten({ width, height, data }: Gray, degrees: number): Gray {
  if (!degrees) return { width, height, data };
  const [sin, cos] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  const [w, h] = grown(width, height, degrees).map(Math.ceil) as [number, number];
  const out = new Uint8Array(w * h).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [dx, dy] = [x - w / 2, y - h / 2];
    const [sx, sy] = [width / 2 + dx * cos - dy * sin, height / 2 + dx * sin + dy * cos];
    const [x0, y0] = [Math.floor(sx), Math.floor(sy)];
    if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) continue;
    const [fx, fy, i] = [sx - x0, sy - y0, y0 * width + x0];
    out[y * w + x] = (data[i]! * (1 - fx) + data[i + 1]! * fx) * (1 - fy) + (data[i + width]! * (1 - fx) + data[i + width + 1]! * fx) * fy;
  }
  return { width: w, height: h, data: out };
}

/** Size of the box around a page turned by a few degrees. */
export function grown(width: number, height: number, degrees: number): [width: number, height: number] {
  const [sin, cos] = [Math.abs(Math.sin((degrees * Math.PI) / 180)), Math.cos((degrees * Math.PI) / 180)];
  return [width * cos + height * sin, width * sin + height * cos];
}
