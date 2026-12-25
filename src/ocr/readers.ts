import type { Picture } from './prepare';
import { readPage, readPiece, type Reader } from './read';

/** Several readers side by side, each on its own page. */
export class Readers {
  private readonly idle: Reader[];
  private readonly waiting: ((reader: Reader | null) => void)[] = [];
  private stopped = false;
  /** Never fulfilled. Work that a stopped worker leaves unfinished ends with it. */
  private readonly end = Promise.withResolvers<never>();

  private constructor(private readonly all: Reader[]) {
    this.idle = [...all];
    this.end.promise.catch(() => {});
  }

  static async start(count: number, startOne: () => Promise<Reader>): Promise<Readers> {
    // The first one alone, so that the others find its large files in the cache of the browser.
    const first = await startOne();
    const started = await Promise.allSettled(Array.from({ length: count - 1 }, startOne));
    const failed = started.find((s) => s.status === 'rejected');
    const readers = [first, ...started.flatMap((s) => (s.status === 'fulfilled' ? [s.value] : []))];
    if (!failed) return new Readers(readers);
    await Promise.all(readers.map((r) => r.stop()));
    throw failed.reason;
  }

  get count() {
    return this.all.length;
  }

  page = (picture: Picture, dpi: number) => this.withReader((r) => readPage(r, picture, dpi));
  piece = (picture: Picture, dpi: number) => this.withReader((r) => readPiece(r, picture, dpi));

  private async withReader<T>(work: (reader: Reader) => Promise<T>): Promise<T> {
    const reader = this.stopped ? null : (this.idle.pop() ?? (await new Promise<Reader | null>((resolve) => this.waiting.push(resolve))));
    if (!reader) throw new Error('The readers were stopped');
    try {
      return await Promise.race([work(reader), this.end.promise]);
    } finally {
      const next = this.waiting.shift();
      if (next) next(reader);
      else this.idle.push(reader);
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.end.reject(new Error('The readers were stopped'));
    for (const wake of this.waiting.splice(0)) wake(null);
    await Promise.all(this.all.map((r) => r.stop()));
  }
}
