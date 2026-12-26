/** Runs apart from the window: listening takes a second of thinking now and then, and close to a gigabyte while it is on. */
import sherpa from 'sherpa-onnx-node';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { modelIn, pausesIn, RATE, stillest } from '../engine/hear';

export type ToHearing = { do: 'load'; folder: string; hints: string } | { do: 'begin' } | { do: 'more'; sound: Float32Array } | { do: 'end' } | { do: 'open' | 'names'; hints: string } | { do: 'close' };
export type FromHearing = { is: 'words'; text: string } | { is: 'done'; text: string } | { is: 'sentence'; text: string } | { is: 'trouble'; why: string };

const port = process.parentPort;
const tell = (m: FromHearing) => port.postMessage(m);
let ears: InstanceType<typeof sherpa.OfflineRecognizer>, names = '', pauses = '';

function load(folder: string, hints: string) {
  const dir = modelIn(folder);
  names = hints; pauses = pausesIn(folder);
  ears = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: RATE, featureDim: 80 }, decodingMethod: 'modified_beam_search', maxActivePaths: 4,
    modelConfig: {
      transducer: { encoder: join(dir, 'encoder.int8.onnx'), decoder: join(dir, 'decoder.int8.onnx'), joiner: join(dir, 'joiner.int8.onnx') },
      tokens: join(dir, 'tokens.txt'), modelType: 'nemo_transducer', modelingUnit: 'bpe', bpeVocab: join(dir, 'bpe.vocab'), numThreads: Math.max(2, Math.min(4, Math.floor(availableParallelism() / 2))), provider: 'cpu', debug: 0,
    },
  });
}
function hear(samples: Float32Array): string {
  if (samples.length < RATE * 0.3) return '';
  const s = ears.createStream(names);
  s.acceptWaveform({ samples, sampleRate: RATE });
  ears.decode(s);
  return ears.getResult(s).text.trim();
}

/** What was said so far. Only the last stretch is heard again as it grows; what lies before a still spot stands. */
let sound = new Float32Array(RATE * 60), size = 0, said = '', fresh = false, asked = false;
/** The last look: what it heard, and up to where. */
let seen = { at: 0, text: '' };
const LONG = 15 * RATE;
const join2 = (a: string, b: string) => [a, b].filter(Boolean).join(' ');
function add(more: Float32Array) {
  if (size + more.length > sound.length) { const wider = new Float32Array((size + more.length) * 2); wider.set(sound.subarray(0, size)); sound = wider; }
  sound.set(more, size); size += more.length; fresh = true;
}
function settle() {
  while (size > LONG) {
    const cut = stillest(sound, 5 * RATE, Math.min(size, LONG) - RATE);
    said = join2(said, hear(sound.slice(0, cut)));
    sound.copyWithin(0, cut, size); size -= cut; seen = { at: 0, text: '' };
  }
}
const loud = (from: number, to: number) => { let sum = 0; for (let i = from; i < to; i++) sum += sound[i]! ** 2; return to > from ? Math.sqrt(sum / (to - from)) : 0; };
const quiet = () => Math.max(0.004, loud(0, size) * 0.12);
/** Hears the last stretch, unless nothing but silence came since the last look. */
function look(): string {
  settle();
  const still = seen.at > RATE && loud(seen.at - RATE * 0.3, size) < quiet();
  if (!still) seen = { at: size, text: hear(sound.slice(0, size)) };
  // after a real pause this stretch is done, so the next look has less to hear
  if (size > 6 * RATE && loud(size - RATE * 1.2, size) < quiet()) { said = join2(said, seen.text); size = 0; seen = { at: 0, text: '' }; return said; }
  return join2(said, seen.text);
}
const empty = () => { size = 0; said = ''; fresh = false; seen = { at: 0, text: '' }; };
/** After the messages that wait, so a slow computer skips a look instead of falling behind. */
function soon() {
  if (asked) return;
  asked = true;
  setTimeout(() => {
    asked = false;
    if (!fresh) return;
    fresh = false;
    try { tell({ is: 'words', text: look() }); } catch (e) { trouble(e); }
  }, 350);
}
const trouble = (e: unknown) => tell({ is: 'trouble', why: e instanceof Error ? e.message : String(e) });

/** Sentence by sentence: one is over after a short silence. Silence itself is never read, so it costs nothing and nothing is made up in it. */
let vad: InstanceType<typeof sherpa.Vad> | null = null, rest = new Float32Array(0), saying: Float32Array[] = [], long = 0, next = 0;
function open() {
  vad = new sherpa.Vad({ sileroVad: { model: pauses, threshold: 0.5, minSpeechDuration: 0.15, minSilenceDuration: 0.65, windowSize: 512, maxSpeechDuration: 25 }, sampleRate: RATE, numThreads: 1, provider: 'cpu', debug: 0 }, 60);
  rest = new Float32Array(0); saying = []; long = 0; next = 0;
}
function follow(more: Float32Array) {
  const v = vad!, all = new Float32Array(rest.length + more.length);
  all.set(rest); all.set(more, rest.length);
  let i = 0;
  for (; i + 512 <= all.length; i += 512) v.acceptWaveform(all.slice(i, i + 512));
  rest = all.slice(i);
  // what came just before counts too, or the first sound of a word is lost
  saying.push(more); long += more.length;
  while (!v.isEmpty()) {
    v.front(false); v.pop();
    const text = hear(whole());
    saying = []; long = 0; next = 0;
    if (text) tell({ is: 'sentence', text });
  }
  // only after that: a sentence that just ended is still needed whole
  if (!v.isDetected()) while (saying.length > 1 && long - saying[0]!.length > RATE * 0.5) long -= saying.shift()!.length;
  // the words can be read along while they are spoken
  if (v.isDetected() && long < 12 * RATE && long > next) { next = long + RATE * 0.6; const text = hear(whole()); if (text) tell({ is: 'words', text }); }
}
const whole = () => { const s = new Float32Array(long); let at = 0; for (const p of saying) { s.set(p, at); at += p.length; } return s; };

port.on('message', ({ data }: { data: ToHearing }) => {
  try {
    if (data.do === 'load') load(data.folder, data.hints);
    else if (data.do === 'begin') { vad = null; empty(); }
    else if (data.do === 'open') { names = data.hints; open(); }
    else if (data.do === 'names') names = data.hints;
    else if (data.do === 'close') vad = null;
    else if (data.do === 'more') { if (vad) follow(data.sound); else { add(data.sound); soon(); } }
    else if (data.do === 'end') { tell({ is: 'done', text: look() }); empty(); }
  } catch (e) { trouble(e); }
});
