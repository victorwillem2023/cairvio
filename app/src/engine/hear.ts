import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Speech becomes words on this computer. The model is fetched once, from the makers of the program that runs it, and has to be this very file. */
const FROM = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models';
const PARTS = [
  { file: 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2', size: 488_140_948, sha: '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d' },
  { file: 'silero_vad.onnx', size: 643_854, sha: '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6' },
] as const;
const MODEL = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';
export const RATE = 16_000;

export const modelIn = (folder: string) => join(folder, MODEL);
export const pausesIn = (folder: string) => join(folder, PARTS[1].file);
export const hasModel = (folder: string) => ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt', 'bpe.vocab'].every((f) => existsSync(join(modelIn(folder), f))) && existsSync(pausesIn(folder));

const shaOf = async (file: string) => { const h = createHash('sha256'); await pipeline(createReadStream(file), h); return h.digest('hex'); };

/** Fetches the model into `folder`. It stands there whole or not at all. */
export async function fetchModel(folder: string, tell: (part: number) => void, from = FROM, parts: readonly { file: string; size: number; sha: string }[] = PARTS): Promise<void> {
  await mkdir(folder, { recursive: true });
  const work = await mkdtemp(join(folder, 'coming-'));
  const all = parts.reduce((n, p) => n + p.size, 0);
  let got = 0;
  try {
    for (const p of parts) {
      const answer = await fetch(`${from}/${p.file}`);
      if (!answer.ok || !answer.body) throw Error('The speech model can’t be fetched right now. Are you online?');
      const count = new Transform({ transform(chunk: Buffer, _e, done) { got += chunk.length; tell(Math.min(0.99, got / all)); done(null, chunk); } });
      const file = join(work, p.file);
      await pipeline(Readable.fromWeb(answer.body as never), count, createWriteStream(file));
      if (await shaOf(file) !== p.sha) throw Error('What came in isn’t the speech model Cairvio knows, so it was thrown away.');
      if (p.file.endsWith('.tar.bz2')) {
        tell(1);
        // Windows has its own tar; one from Git in the path takes C: for the name of a computer
        const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
        await new Promise<void>((done, fail) => { execFile(tar, ['-xf', p.file], { cwd: work, windowsHide: true }, (e) => (e ? fail(Error('The speech model couldn’t be unpacked.')) : done())); });
        await rm(file);
      }
    }
    for (const p of parts) {
      const name = p.file.replace(/\.tar\.bz2$/, '');
      await rm(join(folder, name), { recursive: true, force: true });
      await rename(join(work, name), join(folder, name));
    }
  } finally { await rm(work, { recursive: true, force: true }); }
}

/** Names a model can't know, as it wants them: it listens a little harder for these. Only letters, digits and spaces, so nothing in a name is read as an instruction. */
export function hints(names: string[], most = 24): string {
  const clean = names.map((n) => n.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()).filter((n) => n.length > 3 && n.length < 40);
  return [...new Set(['Cairvio', 'Codex', 'GitHub', ...clean])].slice(0, most).map((n) => `${n} :2.5`).join('/');
}

/** The stillest spot of a long stretch, so that a cut falls between two words. */
export function stillest(sound: Float32Array, from: number, to: number, size = RATE * 0.3): number {
  let best = from, least = Infinity;
  for (let i = from; i + size <= to; i += size / 4) {
    let sum = 0;
    for (let j = i; j < i + size; j += 4) sum += sound[j]! ** 2;
    if (sum < least) { least = sum; best = i + size / 2; }
  }
  return Math.floor(best);
}
/** What people say to Cairvio itself, so the first word isn't heard as another one. */
export const ORDERS = ['Circle the', 'Connect the', 'Undo that', 'Underline the', 'Cross out', 'Zoom out', 'Zoom in', 'Delete the', 'Draw a', 'Put a note on', 'Add a note', 'Make a card', 'Add a card', 'New idea', 'Move the', 'Show everything', 'Stop listening', 'Keep the', 'Ask the', 'Go to'];
