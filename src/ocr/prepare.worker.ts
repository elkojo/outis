import { prepare, type Picture, type Way } from './prepare';

addEventListener('message', ({ data }: MessageEvent<{ picture: Picture; way: Way }>) => {
  const prepared = prepare(data.picture, data.way);
  postMessage(prepared, { transfer: prepared.map((p) => p.file.buffer) });
});
