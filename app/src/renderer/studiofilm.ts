import type { Film } from '../shared/types';

const KINDS = [['mp4', 'video/mp4;codecs=avc1.640028'], ['mp4', 'video/mp4;codecs=avc1.42E01F'], ['webm', 'video/webm;codecs=vp9'], ['webm', 'video/webm']] as const;

/** The first one stops at about two million pixels; a tall sheet of the person's own needs more. */
const LARGE = ['mp4', 'video/mp4;codecs=avc1.640033'] as const, MOST = 8192 * 256;
/** Films only take even sides. */
const even = (n: number) => n + (n % 2);

/** Makes one film out of the pictures, at the speed they were meant for. */
export async function filmOf(f: Film): Promise<{ bytes: Uint8Array; kind: 'mp4' | 'webm' }> {
  const [kind, type] = [...(even(f.width) * even(f.height) > MOST ? [LARGE] : []), ...KINDS].find(([, t]) => MediaRecorder.isTypeSupported(t))!;
  const canvas = document.createElement('canvas');
  canvas.width = even(f.width); canvas.height = even(f.height);
  const pen = canvas.getContext('2d')!;
  const pictures = await Promise.all(f.pictures.map((p) => createImageBitmap(new Blob([new Uint8Array(p)], { type: 'image/jpeg' }))));
  pen.drawImage(pictures[0]!, 0, 0, canvas.width, canvas.height);
  const stream = canvas.captureStream(f.perSecond);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12_000_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const ended = new Promise<void>((done, stop) => { recorder.onstop = () => done(); recorder.onerror = () => stop(Error('The film could not be made here.')); });
  recorder.start();
  // the clock decides which picture is on, so the film never runs slow
  const from = performance.now();
  await new Promise<void>((done) => {
    const next = () => {
      const i = Math.floor(((performance.now() - from) * f.perSecond) / 1000);
      if (i >= pictures.length) { done(); return; }
      pen.drawImage(pictures[i]!, 0, 0, canvas.width, canvas.height);
      setTimeout(next, 8);
    };
    next();
  });
  recorder.stop();
  await ended;
  for (const t of stream.getTracks()) t.stop();
  for (const p of pictures) p.close();
  return { bytes: new Uint8Array(await new Blob(parts).arrayBuffer()), kind };
}
